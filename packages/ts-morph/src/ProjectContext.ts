import {
  CompilerOptionsContainer,
  createModuleResolutionHost,
  errors,
  FileUtils,
  getEmitModuleResolutionKind,
  getNormalizedCompilerOptions,
  ModuleResolutionKind,
  type ResolutionHost,
  type ResolutionHostFactory,
  StandardizedFilePath,
  TransactionalFileSystem,
  ts,
} from "@ts-morph/common";
import { CodeBlockWriter } from "./codeBlockWriter";
import { Diagnostic, LanguageService, QuoteKind, ResolveModuleSpecifierOptions, SourceFile, TreeOrder, TypeChecker } from "./compiler";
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
  typeChecker?: ts.TypeChecker;
  skipLoadingLibFiles: boolean | undefined;
  libFolderPath: string | undefined;
  resolutionHost?: ResolutionHostFactory;
  initialHeapSize?: number;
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
  #moduleResolutionHost: ts.ModuleResolutionHost | undefined;
  readonly #hasCustomResolutionHost: boolean;
  readonly #hasProjectReferences: boolean;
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
  /** Whether the project was asked not to make the lib files available. */
  readonly skipLoadingLibFiles: boolean | undefined;
  /** Folder the lib files are read from, when the project named one. */
  readonly libFolderPath: string | undefined;
  /** Bytes of linear memory reserved for the compiler's heap before it starts. */
  readonly initialHeapSize: number | undefined;
  /** Project references from the project's tsconfig.json. */
  readonly projectReferences: ReadonlyArray<ts.ProjectReference> | undefined;
  /**
   * Resolves module specifiers in place of the compiler, or undefined when the
   * project did not ask to. Built here rather than per call so a host that
   * keeps state keeps it for the life of the project.
   */
  readonly resolutionHost: ResolutionHost | undefined;

  constructor(params: ProjectContextCreationParams) {
    this.#project = params.project;
    this.#hasCustomResolutionHost = params.resolutionHost != null;
    this.#hasProjectReferences = params.projectReferences != null && params.projectReferences.length > 0;
    this.fileSystemWrapper = params.fileSystemWrapper;
    this.#compilerOptions = params.compilerOptionsContainer;
    this.skipLoadingLibFiles = params.skipLoadingLibFiles;
    this.libFolderPath = params.libFolderPath;
    this.initialHeapSize = params.initialHeapSize;
    this.projectReferences = params.projectReferences;
    this.resolutionHost = params.resolutionHost?.(() => getNormalizedCompilerOptions(this.#compilerOptions.get(), this.fileSystemWrapper));
    this.compilerFactory = new CompilerFactory(this);
    this.inProjectCoordinator = new InProjectCoordinator(this.compilerFactory);
    this.structurePrinterFactory = new StructurePrinterFactory(() => this.manipulationSettings.getFormatCodeSettings());
    this.lazyReferenceCoordinator = new LazyReferenceCoordinator(this);
    this.directoryCoordinator = new DirectoryCoordinator(this.compilerFactory, params.fileSystemWrapper);
    this.#languageService = params.createLanguageService
      ? new LanguageService({
        context: this,
        configFileParsingDiagnostics: params.configFileParsingDiagnostics,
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
    // tsgo has no `getPreEmitDiagnostics`; the adapter assembles it out of every
    // category the compiler reports before an emit. The compiler is only ever
    // opened on the document registry's own config, so a complaint about the one
    // the caller wrote is not among those categories and has to be added back —
    // it is what the `typescript` package reported first.
    const compilerDiagnostics = ts.getPreEmitDiagnostics(this.program.compilerObject, sourceFile?.compilerNode, cancellationToken);
    return [
      ...this.program.getConfigFileParsingDiagnostics(),
      ...compilerDiagnostics.map(d => this.compilerFactory.getDiagnostic(d)),
    ];
  }

  /**
   * Gets a module resolution host that answers out of the project first and the file
   * system second.
   */
  getModuleResolutionHost(): ts.ModuleResolutionHost {
    return this.#moduleResolutionHost ??= createModuleResolutionHost({
      transactionalFileSystem: this.fileSystemWrapper,
      getEncoding: () => this.getEncoding(),
      sourceFileContainer: {
        containsDirectoryAtPath: dirPath => this.compilerFactory.containsDirectoryAtPath(dirPath),
        containsSourceFileAtPath: filePath => this.compilerFactory.containsSourceFileAtPath(filePath),
        getSourceFileFromCacheFromFilePath: filePath => this.compilerFactory.getSourceFileFromCacheFromFilePath(filePath),
        getChildDirectoriesOfDirectory: dirPath => Array.from(this.compilerFactory.getChildDirectoriesOfDirectory(dirPath), d => d.getPath()),
      },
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
    const moduleResolutionHost = this.getModuleResolutionHost();
    const effectiveResolutionMode = resolutionMode
      ?? getImpliedNodeFormatForModuleResolution(containingFilePath, moduleResolutionHost, compilerOptions)
      ?? containingSourceFile?._getImpliedNodeFormat();

    let effectiveSpecifier = moduleSpecifier;
    if (this.resolutionHost?.resolveModuleName != null) {
      const answer = this.resolutionHost.resolveModuleName({
        moduleName: moduleSpecifier,
        containingFile: containingFilePath,
        resolutionMode: effectiveResolutionMode ?? ts.ModuleKind.None,
      });
      if (answer != null) {
        if ("resolvedFileName" in answer) {
          if (answer.resolvedFileName == null)
            return undefined;
          return {
            resolvedFileName: answer.resolvedFileName,
            extension: "",
          };
        }
        effectiveSpecifier = answer.moduleName;
      }
    }

    return ts.resolveModuleName(
      effectiveSpecifier,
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

function getImpliedNodeFormatForModuleResolution(
  filePath: StandardizedFilePath,
  host: ts.ModuleResolutionHost,
  compilerOptions: ts.CompilerOptions,
): ts.ResolutionMode {
  const moduleResolution = getEmitModuleResolutionKind(compilerOptions);
  if (moduleResolution !== ModuleResolutionKind.Node16 && moduleResolution !== ModuleResolutionKind.NodeNext) {
    const moduleKind = compilerOptions.module;
    if (moduleKind == null || moduleKind < ts.ModuleKind.Node16 || moduleKind > ts.ModuleKind.NodeNext)
      return undefined;
  }
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".d.mts") || lower.endsWith(".mts") || lower.endsWith(".mjs"))
    return ts.ModuleKind.ESNext;
  if (lower.endsWith(".d.cts") || lower.endsWith(".cts") || lower.endsWith(".cjs"))
    return ts.ModuleKind.CommonJS;
  if (lower.endsWith(".d.ts") || lower.endsWith(".ts") || lower.endsWith(".tsx") || lower.endsWith(".js") || lower.endsWith(".jsx")) {
    let dir = FileUtils.getDirPath(filePath);
    while (true) {
      if (FileUtils.getBaseName(dir) === "node_modules")
        return ts.ModuleKind.CommonJS;
      const pkgPath = FileUtils.pathJoin(dir, "package.json");
      if (host.fileExists(pkgPath)) {
        const content = host.readFile(pkgPath);
        if (content != null) {
          try {
            const parsed = JSON.parse(content);
            return parsed?.type === "module" ? ts.ModuleKind.ESNext : ts.ModuleKind.CommonJS;
          } catch {
            return ts.ModuleKind.CommonJS;
          }
        }
        return ts.ModuleKind.CommonJS;
      }
      const parent = FileUtils.getDirPath(dir);
      if (parent === dir)
        return ts.ModuleKind.CommonJS;
      dir = parent;
    }
  }
  return undefined;
}
