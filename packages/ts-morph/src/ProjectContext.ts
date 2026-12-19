import {
  CompilerOptionsContainer,
  createModuleResolutionHost,
  errors,
  FileUtils,
  getNormalizedCompilerOptions,
  Memoize,
  ResolutionHost,
  ResolutionHostFactory,
  StandardizedFilePath,
  TransactionalFileSystem,
  ts,
  TsSourceFileContainer,
} from "@ts-morph/common";
import { CodeBlockWriter } from "./codeBlockWriter";
import { Diagnostic, LanguageService, QuoteKind, ResolveModuleSpecifierOptions, SourceFile, TreeOrder, TypeChecker } from "./compiler";
import { getProgramSourceFileError } from "./compiler/tools/allowJsErrors";
import { CompilerFactory, InProjectCoordinator, StructurePrinterFactory } from "./factories";
import { DirectoryCoordinator } from "./fileSystem";
import { IndentationText, ManipulationSettingsContainer } from "./options";
import { Project } from "./Project";
import { ConsoleLogger, LazyReferenceCoordinator } from "./utils";
import { createWrappedNode } from "./utils/compiler/createWrappedNode";

/** @internal */
export interface ProjectContextCreationParams {
  project: Project | undefined;
  fileSystemWrapper: TransactionalFileSystem;
  compilerOptionsContainer: CompilerOptionsContainer;
  configFileParsingDiagnostics: ts.Diagnostic[];
  projectReferences?: ReadonlyArray<ts.ProjectReference>;
  createLanguageService: boolean;
  resolutionHost?: ResolutionHostFactory;
  typeChecker?: ts.TypeChecker;
  skipLoadingLibFiles: boolean | undefined;
  libFolderPath: string | undefined;
}

/**
 * Context for a project instance.
 * @internal
 */
export class ProjectContext {
  readonly #languageService: LanguageService | undefined;
  readonly #compilerOptions: CompilerOptionsContainer;
  readonly #customTypeChecker: TypeChecker | undefined;
  readonly #project: Project | undefined;
  readonly #hasCustomResolutionHost: boolean;
  readonly #hasProjectReferences: boolean;
  #resolutionHost: ResolutionHost | undefined;
  #isDisposed = false;
  readonly #traversalOrderStack: TreeOrder[] = [];

  get project(): Project {
    if (this.#project == null)
      throw new errors.InvalidOperationError("This operation is not permitted in this context.");
    return this.#project;
  }

  readonly logger = new ConsoleLogger();
  readonly lazyReferenceCoordinator: LazyReferenceCoordinator;
  readonly directoryCoordinator: DirectoryCoordinator;
  readonly fileSystemWrapper: TransactionalFileSystem;
  readonly manipulationSettings = new ManipulationSettingsContainer();
  readonly structurePrinterFactory: StructurePrinterFactory;
  readonly compilerFactory: CompilerFactory;
  readonly inProjectCoordinator: InProjectCoordinator;

  constructor(params: ProjectContextCreationParams) {
    this.#project = params.project;
    this.#hasCustomResolutionHost = params.resolutionHost != null;
    this.#hasProjectReferences = params.projectReferences != null && params.projectReferences.length > 0;
    this.fileSystemWrapper = params.fileSystemWrapper;
    this.#compilerOptions = params.compilerOptionsContainer;
    this.compilerFactory = new CompilerFactory(this);
    this.inProjectCoordinator = new InProjectCoordinator(this.compilerFactory);
    this.structurePrinterFactory = new StructurePrinterFactory(() => this.manipulationSettings.getFormatCodeSettings());
    this.lazyReferenceCoordinator = new LazyReferenceCoordinator(this);
    this.directoryCoordinator = new DirectoryCoordinator(this.compilerFactory, params.fileSystemWrapper);
    this.#resolutionHost = params.createLanguageService && params.resolutionHost != null
      ? params.resolutionHost(this.getModuleResolutionHost(), () => getNormalizedCompilerOptions(this.compilerOptions.get(), this.fileSystemWrapper))
      : undefined;
    this.#languageService = params.createLanguageService
      ? new LanguageService({
        context: this,
        configFileParsingDiagnostics: params.configFileParsingDiagnostics,
        projectReferences: params.projectReferences,
        resolutionHost: this.#resolutionHost,
        skipLoadingLibFiles: params.skipLoadingLibFiles,
        libFolderPath: params.libFolderPath,
      })
      : undefined;

    if (params.typeChecker != null) {
      errors.throwIfTrue(params.createLanguageService, "Cannot specify a type checker and create a language service.");
      this.#customTypeChecker = new TypeChecker(this);
      this.#customTypeChecker._reset(() => params.typeChecker!);
    }
  }

  /** Gets the compiler options. */
  get compilerOptions() {
    return this.#compilerOptions;
  }

  /** Gets the language service. Throws an exception if it doesn't exist. */
  get languageService() {
    if (this.#languageService == null)
      throw this.#getToolRequiredError("language service");

    return this.#languageService;
  }

  /**
   * Gets the program.
   */
  get program() {
    if (this.#languageService == null)
      throw this.#getToolRequiredError("program");

    return this.languageService.getProgram();
  }

  /**
   * Gets the type checker.
   */
  get typeChecker() {
    if (this.#customTypeChecker != null)
      return this.#customTypeChecker;
    if (this.#languageService == null)
      throw this.#getToolRequiredError("type checker");

    return this.program.getTypeChecker();
  }

  /**
   * Gets if this object has a type checker.
   */
  hasTypeChecker() {
    return this.#customTypeChecker != null || this.#languageService != null;
  }

  /**
   * Gets if this object has a language service.
   */
  hasLanguageService() {
    return this.#languageService != null;
  }

  /**
   * Gets if a custom resolution host was provided.
   */
  hasCustomResolutionHost() {
    return this.#hasCustomResolutionHost;
  }

  /**
   * Gets if project references were provided.
   */
  hasProjectReferences() {
    return this.#hasProjectReferences;
  }

  /**
   * Gets the encoding.
   */
  getEncoding() {
    return this.compilerOptions.getEncoding();
  }

  /**
   * Helper for getting the format code settings.
   */
  getFormatCodeSettings() {
    return this.manipulationSettings.getFormatCodeSettings();
  }

  /**
   * Helper for getting the user preferences.
   */
  getUserPreferences() {
    return this.manipulationSettings.getUserPreferences();
  }

  /**
   * Resets the program.
   */
  resetProgram() {
    this.languageService._reset();
  }

  /**
   * Creates a code block writer.
   */
  createWriter() {
    const indentationText = this.manipulationSettings.getIndentationText();
    return new CodeBlockWriter({
      newLine: this.manipulationSettings.getNewLineKindAsString(),
      indentNumberOfSpaces: indentationText === IndentationText.Tab ? undefined : indentationText.length,
      useTabs: indentationText === IndentationText.Tab,
      useSingleQuote: this.manipulationSettings.getQuoteKind() === QuoteKind.Single,
    });
  }

  /**
   * Gets the pre-emit diagnostics.
   * @param sourceFile - Optional source file to filter the results by.
   * @param cancellationToken - Optional cancellation token.
   */
  getPreEmitDiagnostics(sourceFile?: SourceFile, cancellationToken?: ts.CancellationToken): Diagnostic[] {
    let compilerDiagnostics: ReadonlyArray<ts.Diagnostic>;
    try {
      compilerDiagnostics = ts.getPreEmitDiagnostics(this.program.compilerObject, sourceFile?.compilerNode, cancellationToken);
    } catch (err) {
      throw getProgramSourceFileError(this, sourceFile, err);
    }
    return compilerDiagnostics.map(d => this.compilerFactory.getDiagnostic(d));
  }

  /**
   * Gets a source file container that is used to interact with the @ts-morph/common library.
   */
  @Memoize
  getSourceFileContainer(): TsSourceFileContainer {
    return {
      addOrGetSourceFileFromFilePath: (filePath, opts) => {
        return Promise.resolve(this.compilerFactory.addOrGetSourceFileFromFilePath(filePath, opts)?.compilerNode);
      },
      addOrGetSourceFileFromFilePathSync: (filePath, opts) => {
        return this.compilerFactory.addOrGetSourceFileFromFilePath(filePath, opts)?.compilerNode;
      },
      containsDirectoryAtPath: dirPath => this.compilerFactory.containsDirectoryAtPath(dirPath),
      containsSourceFileAtPath: filePath => this.compilerFactory.containsSourceFileAtPath(filePath),
      getSourceFileFromCacheFromFilePath: filePath => {
        const sourceFile = this.compilerFactory.getSourceFileFromCacheFromFilePath(filePath);
        return sourceFile?.compilerNode;
      },
      getSourceFilePaths: () => this.compilerFactory.getSourceFilePaths(),
      getSourceFileVersion: sourceFile => this.compilerFactory.documentRegistry.getSourceFileVersion(sourceFile),
      getChildDirectoriesOfDirectory: dirPath => {
        const result: StandardizedFilePath[] = [];
        for (const dir of this.compilerFactory.getChildDirectoriesOfDirectory(dirPath))
          result.push(dir.getPath());
        return result;
      },
    };
  }

  @Memoize
  getModuleResolutionHost(): ts.ModuleResolutionHost {
    return createModuleResolutionHost({
      transactionalFileSystem: this.fileSystemWrapper,
      getEncoding: () => this.getEncoding(),
      sourceFileContainer: this.getSourceFileContainer(),
    });
  }

  /**
   * Resolves a module specifier to a source file using the project's module resolution settings.
   * @param moduleSpecifier - Module specifier to resolve.
   * @param containingFile - Source file, file path, or directory path to resolve from.
   * @param options - Optional resolution options.
   */
  resolveModuleSpecifier(
    moduleSpecifier: string,
    containingFile?: SourceFile | string,
    options?: ResolveModuleSpecifierOptions,
  ): SourceFile | undefined {
    if (this.#isDisposed)
      throw new errors.InvalidOperationError("Cannot perform this operation on a disposed Project.");

    const compilerOptions = getNormalizedCompilerOptions(this.compilerOptions.get(), this.fileSystemWrapper);
    const { containingFilePath, containingSourceFile } = this.#getContainingFileInfo(containingFile, compilerOptions);
    return this.#resolveModuleSpecifierFromPath(moduleSpecifier, containingFilePath, containingSourceFile, compilerOptions, options);
  }

  /**
   * Resolves a module specifier relative to a directory path using the project's module resolution settings.
   * @param moduleSpecifier - Module specifier to resolve.
   * @param dirPath - Standardized directory path to resolve from.
   * @param options - Optional resolution options.
   */
  resolveModuleSpecifierFromDirectory(
    moduleSpecifier: string,
    dirPath: StandardizedFilePath,
    options?: ResolveModuleSpecifierOptions,
  ): SourceFile | undefined {
    if (this.#isDisposed)
      throw new errors.InvalidOperationError("Cannot perform this operation on a disposed Project.");

    const compilerOptions = getNormalizedCompilerOptions(this.compilerOptions.get(), this.fileSystemWrapper);
    const containingFilePath = this.#getSyntheticContainingFilePath(dirPath);
    return this.#resolveModuleSpecifierFromPath(moduleSpecifier, containingFilePath, undefined, compilerOptions, options);
  }

  /**
   * Records entering a tree traversal with the given order.
   */
  enterTraversal(order: TreeOrder) {
    this.#traversalOrderStack.push(order);
  }

  /**
   * Records exiting the current tree traversal.
   */
  exitTraversal() {
    this.#traversalOrderStack.pop();
  }

  /**
   * Gets whether a forgotten-node error should suggest post-order traversal.
   */
  shouldSuggestPostOrderTraversal() {
    return this.#traversalOrderStack[this.#traversalOrderStack.length - 1] === TreeOrder.Pre;
  }

  /**
   * Disposes the project context and releases its resources.
   */
  dispose() {
    if (this.#isDisposed)
      return;

    this.#isDisposed = true;
    this.#resolutionHost = undefined;
    try {
      this.#languageService?.dispose();
    } finally {
      this.#traversalOrderStack.length = 0;
      this.compilerFactory.dispose();
      this.inProjectCoordinator.clear();
      this.lazyReferenceCoordinator.dispose();
    }
  }

  #resolveModuleSpecifierFromPath(
    moduleSpecifier: string,
    containingFilePath: StandardizedFilePath,
    containingSourceFile: SourceFile | undefined,
    compilerOptions: ts.CompilerOptions,
    options: ResolveModuleSpecifierOptions | undefined,
  ): SourceFile | undefined {
    const resolvedModule = this.#resolveModuleName(
      moduleSpecifier,
      containingFilePath,
      containingSourceFile,
      compilerOptions,
      options?.resolutionMode,
    );
    if (resolvedModule == null || !resolvedModule.resolvedFileName)
      return undefined;

    const resolvedFilePath = this.fileSystemWrapper.getStandardizedAbsolutePath(resolvedModule.resolvedFileName);
    if (!this.compilerFactory.containsSourceFileAtPath(resolvedFilePath) && !this.fileSystemWrapper.fileExistsSync(resolvedFilePath))
      return undefined;

    return this.compilerFactory.addOrGetSourceFileFromFilePath(resolvedFilePath, {
      markInProject: false,
      scriptKind: undefined,
    });
  }

  #getContainingFileInfo(
    containingFile: SourceFile | string | undefined,
    compilerOptions: ts.CompilerOptions,
  ): { containingFilePath: StandardizedFilePath; containingSourceFile: SourceFile | undefined } {
    if (containingFile == null) {
      return {
        containingFilePath: this.#getSyntheticContainingFilePath(getDefaultContainingDirectory(compilerOptions, this.fileSystemWrapper)),
        containingSourceFile: undefined,
      };
    }

    if (typeof containingFile !== "string") {
      const containingFilePath = containingFile.getFilePath();
      return {
        containingFilePath,
        containingSourceFile: containingFile._context === this
          ? containingFile
          : this.compilerFactory.getSourceFileFromCacheFromFilePath(containingFilePath),
      };
    }

    const standardizedPath = this.fileSystemWrapper.getStandardizedAbsolutePath(containingFile);
    if (this.#isDirectoryContainingPath(containingFile, standardizedPath)) {
      return {
        containingFilePath: this.#getSyntheticContainingFilePath(standardizedPath),
        containingSourceFile: undefined,
      };
    }

    return {
      containingFilePath: standardizedPath,
      containingSourceFile: this.compilerFactory.getSourceFileFromCacheFromFilePath(standardizedPath),
    };
  }

  #isDirectoryContainingPath(rawPath: string, standardizedPath: StandardizedFilePath) {
    if (this.compilerFactory.containsSourceFileAtPath(standardizedPath))
      return false;
    return FileUtils.isRootDirPath(standardizedPath)
      || /(?:^|[\\/])\.{0,2}$/.test(rawPath)
      || this.compilerFactory.containsDirectoryAtPath(standardizedPath)
      || this.fileSystemWrapper.directoryExistsSync(standardizedPath);
  }

  #getSyntheticContainingFilePath(dirPath: StandardizedFilePath): StandardizedFilePath {
    return this.fileSystemWrapper.getStandardizedAbsolutePath(FileUtils.pathJoin(dirPath, "__ts_morph_module_resolution__.ts"));
  }

  #resolveModuleName(
    moduleSpecifier: string,
    containingFilePath: StandardizedFilePath,
    containingSourceFile: SourceFile | undefined,
    compilerOptions: ts.CompilerOptions,
    resolutionMode: ts.ResolutionMode,
  ): ts.ResolvedModule | undefined {
    if (this.#resolutionHost?.resolveModuleNames != null) {
      const resolvedModules = this.#resolutionHost.resolveModuleNames(
        [moduleSpecifier],
        containingFilePath,
        undefined,
        undefined,
        compilerOptions,
        containingSourceFile?.compilerNode,
      );
      return resolvedModules?.[0];
    }

    const moduleResolutionHost = this.getModuleResolutionHost();
    const effectiveResolutionMode = resolutionMode
      ?? ts.getImpliedNodeFormatForFile(containingFilePath, undefined, moduleResolutionHost, compilerOptions)
      ?? containingSourceFile?.compilerNode.impliedNodeFormat;

    return ts.resolveModuleName(
      moduleSpecifier,
      containingFilePath,
      compilerOptions,
      moduleResolutionHost,
      undefined,
      undefined,
      effectiveResolutionMode,
    ).resolvedModule;
  }

  #getToolRequiredError(name: string) {
    return new errors.InvalidOperationError(
      `A ${name} is required for this operation. `
        + "This might occur when manipulating or getting type information from a node that was not added "
        + `to a Project object and created via createWrappedNode. `
        + `Please submit a bug report if you don't believe a ${name} should be required for this operation.`,
    );
  }
}

function getDefaultContainingDirectory(
  compilerOptions: ts.CompilerOptions,
  fileSystemWrapper: TransactionalFileSystem,
): StandardizedFilePath {
  if (typeof compilerOptions.configFilePath === "string" && compilerOptions.configFilePath.length > 0)
    return FileUtils.getDirPath(fileSystemWrapper.getStandardizedAbsolutePath(FileUtils.standardizeSlashes(compilerOptions.configFilePath)));
  return fileSystemWrapper.getCurrentDirectory();
}
