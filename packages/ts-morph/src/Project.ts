import {
  CompilerOptions,
  CompilerOptionsContainer,
  errors,
  FileSystemHost,
  FileUtils,
  InMemoryFileSystemHost,
  isCompilerOwnedPath,
  matchGlobs,
  RealFileSystemHost,
  ResolutionHostFactory,
  runtime,
  ScriptKind,
  StandardizedFilePath,
  TransactionalFileSystem,
  ts,
  TsConfigResolver,
} from "@ts-morph/common";
import { CodeBlockWriter } from "./codeBlockWriter";
import {
  CompilerNodeToWrappedType,
  Diagnostic,
  EmitOptions,
  EmitResult,
  LanguageService,
  Node,
  Program,
  ResolveModuleSpecifierOptions,
  SourceFile,
  TypeChecker,
} from "./compiler";
import { Directory, DirectoryAddOptions } from "./fileSystem";
import { ManipulationSettings, ManipulationSettingsContainer } from "./options";
import { ProjectContext } from "./ProjectContext";
import { OptionalKind, SourceFileStructure } from "./structures";
import { WriterFunction } from "./types";
import { CharCodes, ModuleUtils } from "./utils";
import { disposeSymbol } from "./utils/disposeSymbol";

/** Options for creating a project. */
export interface ProjectOptions {
  /** Compiler options */
  compilerOptions?: CompilerOptions;
  /** File path to the tsconfig.json file. */
  tsConfigFilePath?: string;
  /** Can be overriden by `tsConfigFilePath` or `compilerOptions`. */
  defaultCompilerOptions?: CompilerOptions;
  /** Whether to skip adding the source files from the specified tsconfig.json. @default false */
  skipAddingFilesFromTsConfig?: boolean;
  /** Skip resolving file dependencies when providing a ts config file path and adding the files from tsconfig. @default false */
  skipFileDependencyResolution?: boolean;
  /**
   * Leave the lib files out of the project, so that nothing is in scope that a
   * file did not declare or import. The compiler reports the missing global types
   * as diagnostics, which is the point of the option rather than a side effect.
   * @default false
   */
  skipLoadingLibFiles?: boolean;
  /**
   * Folder to read the lib files from, through this project's file system.
   *
   * Defaults to the compiler's own copies, which are embedded in the wasm module
   * and so have no path on any file system.
   */
  libFolderPath?: string;
  /**
   * Resolves module specifiers in place of the compiler.
   *
   * The compiler asks the host before resolving anything itself, so a project
   * can resolve by rules the compiler does not implement. See
   * `ResolutionHosts.deno` for the ready-made one.
   */
  resolutionHost?: ResolutionHostFactory;
  /** Manipulation settings */
  manipulationSettings?: Partial<ManipulationSettings>;
  /** Whether to use an in-memory file system. @default false */
  useInMemoryFileSystem?: boolean;
  /**
   * Optional file system host. Useful for mocking access to the file system.
   * @remarks Consider using `useInMemoryFileSystem` instead.
   */
  fileSystem?: FileSystemHost;
  /**
   * Bytes of linear memory reserved for the compiler's heap before it starts.
   * Defaults to 512 MiB; pass `0` to skip pre-allocation.
   */
  initialHeapSize?: number;
}

/** Options for creating a source file. */
export interface SourceFileCreateOptions {
  /**
   * Whether a source file should be overwritten if it exists. Defaults to false.
   * @remarks When false, the method will throw when a file exists.
   */
  overwrite?: boolean;
  /**
   * Specifies the script kind of the source file.
   */
  scriptKind?: ScriptKind;
}

/** One of the source files to create in a call to `createSourceFiles`. */
export interface SourceFileCreateEntry {
  /** File path of the source file. */
  filePath: string;
  /** Text, structure, or writer function for the source file text. Defaults to an empty file. */
  text?: string | OptionalKind<SourceFileStructure> | WriterFunction;
}

/** Options for resolving a module specifier from a project. */
export interface ProjectResolveModuleSpecifierOptions extends ResolveModuleSpecifierOptions {
  /**
   * Source file, file path, or directory path to resolve the module specifier from.
   * Defaults to a virtual file in the project's tsconfig directory, or the current directory when no tsconfig is used.
   */
  containingFile?: SourceFile | string;
}

/**
 * Project that holds source files.
 */
export class Project {
  /** @internal */
  readonly _context: ProjectContext;
  #fileSystemProxy: FileSystemHost | undefined;

  /**
   * Initializes a new instance.
   * @param options - Optional options.
   */
  constructor(options: ProjectOptions = {}) {
    if (options.fileSystem != null && options.useInMemoryFileSystem)
      throw new errors.InvalidOperationError("Cannot provide a file system when specifying to use an in-memory file system.");

    // setup file system
    const fileSystem = options.useInMemoryFileSystem
      ? new InMemoryFileSystemHost()
      : options.fileSystem ?? new RealFileSystemHost();
    const fileSystemWrapper = new TransactionalFileSystem({
      fileSystem,
    });

    // get tsconfig info
    const tsConfigResolver = options.tsConfigFilePath == null
      ? undefined
      : new TsConfigResolver(
        fileSystemWrapper,
        fileSystemWrapper.getStandardizedAbsolutePath(options.tsConfigFilePath),
        "utf-8",
      );

    // compiler options initialization
    const compilerOptionsContainer = new CompilerOptionsContainer(options.defaultCompilerOptions);
    if (tsConfigResolver != null)
      compilerOptionsContainer.set(tsConfigResolver.getCompilerOptions());
    if (options.compilerOptions != null)
      compilerOptionsContainer.set(options.compilerOptions);

    // setup context
    this._context = new ProjectContext({
      project: this,
      compilerOptionsContainer,
      fileSystemWrapper,
      createLanguageService: true,
      configFileParsingDiagnostics: tsConfigResolver?.getErrors() ?? [],
      projectReferences: tsConfigResolver?.getProjectReferences(),
      skipLoadingLibFiles: options.skipLoadingLibFiles,
      libFolderPath: options.libFolderPath,
      resolutionHost: options.resolutionHost,
      initialHeapSize: options.initialHeapSize,
    });

    // initialize manipulation settings
    if (options.manipulationSettings != null)
      this._context.manipulationSettings.set(options.manipulationSettings);

    // add any file paths from the tsconfig if necessary
    if (tsConfigResolver != null && options.skipAddingFilesFromTsConfig !== true) {
      this.#addSourceFilesForTsConfigResolver(tsConfigResolver, compilerOptionsContainer.get());

      if (!options.skipFileDependencyResolution)
        this.resolveSourceFileDependencies();
    }
  }

  /** Gets the manipulation settings. */
  get manipulationSettings(): ManipulationSettingsContainer {
    return this._context.manipulationSettings;
  }

  /** Gets the compiler options for modification. */
  get compilerOptions(): CompilerOptionsContainer {
    return this._context.compilerOptions;
  }

  /**
   * Adds the source files the project's source files depend on to the project.
   * @returns The added source files.
   * @remarks
   * * This should be done after source files are added to the project, preferably once to
   * avoid doing more work than necessary.
   * * This is done by default when creating a Project and providing a tsconfig.json and
   * not specifying to not add the source files.
   */
  resolveSourceFileDependencies() {
    const sourceFiles = new Set<SourceFile>();
    const onSourceFileAdded = (sourceFile: SourceFile) => sourceFiles.add(sourceFile);
    const { compilerFactory, inProjectCoordinator } = this._context;

    compilerFactory.onSourceFileAdded(onSourceFileAdded);

    let compilerProgram: ts.Program;
    try {
      this.#addProgramSourceFiles();
      compilerProgram = this.getProgram().compilerObject;
    } finally {
      compilerFactory.onSourceFileAdded(onSourceFileAdded, false); // unsubscribe
    }

    const result = inProjectCoordinator.markSourceFilesAsInProjectForResolution();
    for (const sourceFile of result.changedSourceFiles)
      sourceFiles.add(sourceFile);
    for (const sourceFile of result.unchangedSourceFiles)
      sourceFiles.delete(sourceFile);

    if (result.changedSourceFiles.length > 0 && result.changedSourceFiles.some(sf => compilerProgram.getSourceFile(sf.getFilePath()) == null))
      this._context.resetProgram();

    return Array.from(sourceFiles.values());
  }

  /**
   * Adds every file the compiler pulled into the program.
   *
   * tsgo resolves modules, `/// <reference>`s and type directives inside the
   * compiler, and there is no host callback to report a file it loaded, so the
   * program is asked what it ended up with instead. Adding a file can pull in
   * more, so this repeats until the program stops growing.
   *
   * The files are wrapped without their trees. Most of what turns up here is never
   * looked at — a project of 300 files pulls in 63 lib files — and fetching a tree
   * to wrap it made this cost more than the program build it follows.
   */
  #addProgramSourceFiles() {
    const { compilerFactory, fileSystemWrapper } = this._context;
    const seen = new Set<string>();
    let addedAny: boolean;
    do {
      addedAny = false;
      for (const fileName of this.getProgram().compilerObject.getSourceFileNames()) {
        // a lib file read from the compiler's own bundle has no path on any file system
        if (isCompilerOwnedPath(fileName) || !seen.add(fileName))
          continue;
        const filePath = fileSystemWrapper.getStandardizedAbsolutePath(fileName);
        if (compilerFactory.containsSourceFileAtPath(filePath))
          continue;
        compilerFactory.addKnownProgramSourceFile(filePath);
        addedAny = true;
      }
    } while (addedAny);
  }

  /**
   * Resolves a module specifier to a source file using the project's module resolution settings.
   * @param moduleSpecifier - Module specifier to resolve (ex. `"./foo"`, `"express"`).
   * @param options - Optional resolution options.
   */
  resolveModuleSpecifier(moduleSpecifier: string, options?: ProjectResolveModuleSpecifierOptions): SourceFile | undefined {
    return this._context.resolveModuleSpecifier(moduleSpecifier, options?.containingFile, options);
  }

  /**
   * Resolves a module specifier to a source file using the project's module resolution settings,
   * or throws if it cannot be resolved.
   * @param moduleSpecifier - Module specifier to resolve (ex. `"./foo"`, `"express"`).
   * @param message - Optional error message.
   */
  resolveModuleSpecifierOrThrow(moduleSpecifier: string, message?: string | (() => string)): SourceFile;
  /**
   * Resolves a module specifier to a source file using the project's module resolution settings,
   * or throws if it cannot be resolved.
   * @param moduleSpecifier - Module specifier to resolve (ex. `"./foo"`, `"express"`).
   * @param options - Optional resolution options.
   * @param message - Optional error message.
   */
  resolveModuleSpecifierOrThrow(
    moduleSpecifier: string,
    options: ProjectResolveModuleSpecifierOptions | undefined,
    message?: string | (() => string),
  ): SourceFile;
  resolveModuleSpecifierOrThrow(
    moduleSpecifier: string,
    optionsOrMessage?: ProjectResolveModuleSpecifierOptions | string | (() => string),
    message?: string | (() => string),
  ): SourceFile {
    const parsed = ModuleUtils.parseResolveModuleSpecifierOrThrowArgs(optionsOrMessage, message);
    const sourceFile = this.resolveModuleSpecifier(moduleSpecifier, parsed.options);
    if (sourceFile != null)
      return sourceFile;
    if (parsed.message != null)
      throw new errors.InvalidOperationError(typeof parsed.message === "string" ? parsed.message : parsed.message());
    if (parsed.options?.containingFile == null)
      throw new errors.InvalidOperationError(`Could not resolve module specifier '${moduleSpecifier}'.`);
    const containingFilePath = typeof parsed.options.containingFile === "string"
      ? this._context.fileSystemWrapper.getStandardizedAbsolutePath(parsed.options.containingFile)
      : parsed.options.containingFile.getFilePath();
    throw new errors.InvalidOperationError(`Could not resolve module specifier '${moduleSpecifier}' from '${containingFilePath}'.`);
  }

  /**
   * Adds an existing directory from the path or returns undefined if it doesn't exist.
   *
   * Will return the directory if it was already added.
   * @param dirPath - Path to add the directory at.
   * @param options - Options.
   * @skipOrThrowCheck
   */
  addDirectoryAtPathIfExists(dirPath: string, options?: DirectoryAddOptions): Directory | undefined {
    return this._context.directoryCoordinator.addDirectoryAtPathIfExists(
      this._context.fileSystemWrapper.getStandardizedAbsolutePath(dirPath),
      options != null ? { ...options, markInProject: true } : MARK_IN_PROJECT_OPTIONS,
    );
  }

  /**
   * Adds an existing directory from the path or throws if it doesn't exist.
   *
   * Will return the directory if it was already added.
   * @param dirPath - Path to add the directory at.
   * @param options - Options.
   * @throws DirectoryNotFoundError when the directory does not exist.
   */
  addDirectoryAtPath(dirPath: string, options?: DirectoryAddOptions): Directory {
    return this._context.directoryCoordinator.addDirectoryAtPath(
      this._context.fileSystemWrapper.getStandardizedAbsolutePath(dirPath),
      options != null ? { ...options, markInProject: true } : MARK_IN_PROJECT_OPTIONS,
    );
  }

  /**
   * Creates a directory at the specified path.
   * @param dirPath - Path to create the directory at.
   */
  createDirectory(dirPath: string): Directory {
    return this._context.directoryCoordinator.createDirectoryOrAddIfExists(
      this._context.fileSystemWrapper.getStandardizedAbsolutePath(dirPath),
      MARK_IN_PROJECT_OPTIONS,
    );
  }

  /**
   * Gets a directory by the specified path or throws if it doesn't exist.
   * @param dirPath - Path to create the directory at.
   */
  getDirectoryOrThrow(dirPath: string, message?: string | (() => string)): Directory {
    const directory = this.getDirectory(dirPath);
    if (directory != null)
      return directory;
    throw new errors.InvalidOperationError(
      message == null
        ? `Could not find a directory at the specified path: ${this._context.fileSystemWrapper.getStandardizedAbsolutePath(dirPath)}`
        : typeof message === "string"
        ? message
        : message(),
    );
  }

  /**
   * Gets a directory by the specified path or returns undefined if it doesn't exist.
   * @param dirPath - Directory path.
   */
  getDirectory(dirPath: string): Directory | undefined {
    const { compilerFactory } = this._context;
    // when a directory path is specified, even return directories not in the project
    return compilerFactory.getDirectoryFromCache(this._context.fileSystemWrapper.getStandardizedAbsolutePath(dirPath));
  }

  /**
   * Gets all the directories.
   */
  getDirectories() {
    return Array.from(this.#getProjectDirectoriesByDirectoryDepth());
  }

  /**
   * Gets the directories without a parent.
   */
  getRootDirectories() {
    const result: Directory[] = [];

    const { inProjectCoordinator } = this._context;
    for (const dir of this._context.compilerFactory.getOrphanDirectories())
      collectInProjectRootDirectories(inProjectCoordinator, dir, result);

    return result;
  }

  /**
   * Adds source files based on file globs.
   * @param fileGlobs - File glob or globs to add files based on.
   * @returns The matched source files.
   */
  addSourceFilesAtPaths(fileGlobs: string | ReadonlyArray<string>): SourceFile[] {
    return this._context.directoryCoordinator.addSourceFilesAtPaths(fileGlobs, MARK_IN_PROJECT_OPTIONS);
  }

  /**
   * Adds a source file from a file path if it exists or returns undefined.
   *
   * Will return the source file if it was already added.
   * @param filePath - File path to get the file from.
   * @skipOrThrowCheck
   */
  addSourceFileAtPathIfExists(filePath: string): SourceFile | undefined {
    return this._context.directoryCoordinator.addSourceFileAtPathIfExists(
      this._context.fileSystemWrapper.getStandardizedAbsolutePath(filePath),
      MARK_IN_PROJECT_OPTIONS,
    );
  }

  /**
   * Adds an existing source file from a file path or throws if it doesn't exist.
   *
   * Will return the source file if it was already added.
   * @param filePath - File path to get the file from.
   * @throws FileNotFoundError when the file is not found.
   */
  addSourceFileAtPath(filePath: string): SourceFile {
    return this._context.directoryCoordinator.addSourceFileAtPath(
      this._context.fileSystemWrapper.getStandardizedAbsolutePath(filePath),
      MARK_IN_PROJECT_OPTIONS,
    );
  }

  /**
   * Adds all the source files from the specified tsconfig.json.
   *
   * Note that this is done by default when specifying a tsconfig file in the constructor and not explicitly setting the
   * `skipAddingFilesFromTsConfig` option to `true`.
   * @param tsConfigFilePath - File path to the tsconfig.json file.
   */
  addSourceFilesFromTsConfig(tsConfigFilePath: string): SourceFile[] {
    const resolver = new TsConfigResolver(
      this._context.fileSystemWrapper,
      this._context.fileSystemWrapper.getStandardizedAbsolutePath(tsConfigFilePath),
      this._context.getEncoding(),
    );
    return this.#addSourceFilesForTsConfigResolver(resolver, resolver.getCompilerOptions());
  }

  /** @internal */
  #addSourceFilesForTsConfigResolver(tsConfigResolver: TsConfigResolver, compilerOptions: CompilerOptions) {
    const paths = tsConfigResolver.getPaths(compilerOptions);

    // added in one batch rather than one at a time, which for a tsconfig with many
    // files parses them all against one project rather than wrapping each around a
    // parse of its own — see DirectoryCoordinator#addSourceFilesAtFilePaths
    const addedSourceFiles = this._context.directoryCoordinator.addSourceFilesAtFilePaths(paths.filePaths, { markInProject: true });
    for (const dirPath of paths.directoryPaths)
      this.addDirectoryAtPathIfExists(dirPath);
    return addedSourceFiles;
  }

  /**
   * Creates a source file at the specified file path with the specified text.
   *
   * Note: The file will not be created and saved to the file system until .save() is called on the source file.
   * @param filePath - File path of the source file.
   * @param sourceFileText - Text, structure, or writer function for the source file text.
   * @param options - Options.
   * @throws - InvalidOperationError if a source file already exists at the provided file path.
   */
  createSourceFile(
    filePath: string,
    sourceFileText?: string | OptionalKind<SourceFileStructure> | WriterFunction,
    options?: SourceFileCreateOptions,
  ): SourceFile {
    return this._context.compilerFactory.createSourceFile(
      this._context.fileSystemWrapper.getStandardizedAbsolutePath(filePath),
      sourceFileText ?? "",
      options != null ? { ...options, markInProject: true } : MARK_IN_PROJECT_OPTIONS,
    );
  }

  /**
   * Creates many source files at once and returns them in the order they were given.
   *
   * Note: The files will not be created and saved to the file system until .save() is called on them.
   * @param sourceFiles - File paths and the text, structure, or writer function for each.
   * @param options - Options that apply to every file in the batch.
   * @throws - InvalidOperationError if a source file already exists at one of the provided file paths.
   * @remarks Creating the same files one at a time produces the same files. Prefer this when
   * generating many of them: every file's text is written before any of them is reported as added,
   * so anything that reacts to a file being added — an unresolved import re-resolving, say — asks
   * the compiler its question once for the whole batch rather than once for each file.
   */
  createSourceFiles(sourceFiles: ReadonlyArray<SourceFileCreateEntry>, options?: SourceFileCreateOptions): SourceFile[] {
    return this._context.compilerFactory.createSourceFiles(
      sourceFiles.map(entry => ({
        filePath: this._context.fileSystemWrapper.getStandardizedAbsolutePath(entry.filePath),
        sourceFileText: entry.text ?? "",
      })),
      { ...(options ?? {}), markInProject: true },
    );
  }

  /**
   * Removes a source file from the project.
   * @param sourceFile - Source file to remove.
   * @returns True if removed.
   */
  removeSourceFile(sourceFile: SourceFile) {
    const previouslyForgotten = sourceFile.wasForgotten();
    sourceFile.forget();
    return !previouslyForgotten;
  }

  /**
   * Gets a source file by a file name or file path. Throws an error if it doesn't exist.
   * @param fileNameOrPath - File name or path that the path could end with or equal.
   */
  getSourceFileOrThrow(fileNameOrPath: string): SourceFile;
  /**
   * Gets a source file by a search function. Throws an error if it doesn't exist.
   * @param searchFunction - Search function.
   */
  getSourceFileOrThrow(searchFunction: (file: SourceFile) => boolean): SourceFile;
  getSourceFileOrThrow(fileNameOrSearchFunction: string | ((file: SourceFile) => boolean)): SourceFile {
    const sourceFile = this.getSourceFile(fileNameOrSearchFunction);
    if (sourceFile != null)
      return sourceFile;

    // explain to the user why it couldn't find the file
    if (typeof fileNameOrSearchFunction === "string") {
      const fileNameOrPath = FileUtils.standardizeSlashes(fileNameOrSearchFunction);
      if (FileUtils.pathIsAbsolute(fileNameOrPath) || fileNameOrPath.indexOf("/") >= 0) {
        const errorFileNameOrPath = this._context.fileSystemWrapper.getStandardizedAbsolutePath(fileNameOrPath);
        throw new errors.InvalidOperationError(`Could not find source file in project at the provided path: ${errorFileNameOrPath}`);
      } else {
        throw new errors.InvalidOperationError(`Could not find source file in project with the provided file name: ${fileNameOrSearchFunction}`);
      }
    } else {
      throw new errors.InvalidOperationError(`Could not find source file in project based on the provided condition.`);
    }
  }

  /**
   * Gets a source file by a file name or file path. Returns undefined if none exists.
   * @param fileNameOrPath - File name or path that the path could end with or equal.
   */
  getSourceFile(fileNameOrPath: string): SourceFile | undefined;
  /**
   * Gets a source file by a search function. Returns undefined if none exists.
   * @param searchFunction - Search function.
   */
  getSourceFile(searchFunction: (file: SourceFile) => boolean): SourceFile | undefined;
  /**
   * @internal
   */
  getSourceFile(fileNameOrSearchFunction: string | ((file: SourceFile) => boolean)): SourceFile | undefined;
  getSourceFile(fileNameOrSearchFunction: string | ((file: SourceFile) => boolean)): SourceFile | undefined {
    if (fileNameOrSearchFunction instanceof Function) {
      for (const sourceFile of this.#getProjectSourceFilesByDirectoryDepth()) {
        if (fileNameOrSearchFunction(sourceFile))
          return sourceFile;
      }
      return undefined;
    }

    const fileNameOrPath = FileUtils.standardizeSlashes(fileNameOrSearchFunction);
    if (FileUtils.pathIsAbsolute(fileNameOrPath) || fileNameOrPath.indexOf("/") >= 0) {
      // when a file path is specified, return even source files not in the project
      const filePath = this._context.fileSystemWrapper.getStandardizedAbsolutePath(fileNameOrPath);
      const { compilerFactory } = this._context;
      return compilerFactory.getSourceFileFromCacheFromFilePath(filePath)
        ?? compilerFactory.addSourceFileFromProgramFromFilePath(filePath);
    }

    const nameLen = fileNameOrPath.length;
    if (nameLen === 0)
      return undefined;
    for (const sourceFile of this.#getProjectSourceFilesByDirectoryDepth()) {
      const filePath = sourceFile.getFilePath();
      if (
        filePath.length > nameLen
        && filePath.charCodeAt(filePath.length - nameLen - 1) === SLASH_CHAR_CODE
        && filePath.endsWith(fileNameOrPath)
      ) {
        return sourceFile;
      }
    }
    return undefined;
  }

  /**
   * Gets all the source files added to the project.
   */
  getSourceFiles(): SourceFile[];
  /**
   * Gets all the source files added to the project that match a pattern.
   * @param globPattern - Glob pattern for filtering out the source files.
   */
  getSourceFiles(globPattern: string): SourceFile[];
  /**
   * Gets all the source files added to the project that match the passed in patterns.
   * @param globPatterns - Glob patterns for filtering out the source files.
   */
  getSourceFiles(globPatterns: ReadonlyArray<string>): SourceFile[];
  getSourceFiles(globPatterns?: string | ReadonlyArray<string>): SourceFile[] {
    const { compilerFactory, fileSystemWrapper } = this._context;
    const sourceFiles = this.#getProjectSourceFilesByDirectoryDepth();

    if (typeof globPatterns === "string" || globPatterns instanceof Array) {
      const sourceFilePaths: StandardizedFilePath[] = [];
      for (const sourceFile of sourceFiles)
        sourceFilePaths.push(sourceFile.getFilePath());

      const matchedPaths = matchGlobs(sourceFilePaths, globPatterns, fileSystemWrapper.getCurrentDirectory());
      const result = new Array<SourceFile>(matchedPaths.length);
      for (let i = 0; i < matchedPaths.length; i++)
        result[i] = compilerFactory.getSourceFileFromCacheFromFilePath(fileSystemWrapper.getStandardizedAbsolutePath(matchedPaths[i]))!;
      return result;
    }

    return Array.from(sourceFiles);
  }

  /** @internal */
  *#getProjectSourceFilesByDirectoryDepth() {
    const { compilerFactory, inProjectCoordinator } = this._context;
    for (const sourceFile of compilerFactory.getSourceFilesByDirectoryDepth()) {
      if (inProjectCoordinator.isSourceFileInProject(sourceFile))
        yield sourceFile;
    }
  }

  /** @internal */
  *#getProjectDirectoriesByDirectoryDepth() {
    const { compilerFactory, inProjectCoordinator } = this._context;
    for (const directory of compilerFactory.getDirectoriesByDepth()) {
      if (inProjectCoordinator.isDirectoryInProject(directory))
        yield directory;
    }
  }

  /**
   * Saves all the unsaved source files to the file system and deletes all deleted files.
   */
  async save() {
    await this._context.fileSystemWrapper.flush();
    const saveTasks: Promise<void>[] = [];
    for (const sourceFile of this._context.compilerFactory.getSourceFilesByDirectoryDepth()) {
      if (!sourceFile.isSaved())
        saveTasks.push(sourceFile.save());
    }
    if (saveTasks.length > 0)
      await Promise.all(saveTasks);
  }

  /**
   * Synchronously saves all the unsaved source files to the file system and deletes all deleted files.
   *
   * Remarks: This might be very slow compared to the asynchronous version if there are a lot of files.
   */
  saveSync() {
    this._context.fileSystemWrapper.flushSync();
    // sidenote: I wish I could do something like in c# where I do this all asynchronously then
    // wait synchronously on the task. It would not be as bad as this is performance wise. Maybe there
    // is a way, but people just shouldn't be using this method unless they're really lazy.
    for (const file of this._context.compilerFactory.getSourceFilesByDirectoryDepth()) {
      if (!file.isSaved())
        file.saveSync();
    }
  }

  /**
   * Enables logging to the console.
   * @param enabled - Enabled.
   */
  enableLogging(enabled = true) {
    this._context.logger.setEnabled(enabled);
  }

  /**
   * Gets the pre-emit diagnostics.
   * @param cancellationToken - Optional cancellation token.
   */
  getPreEmitDiagnostics(cancellationToken?: ts.CancellationToken): Diagnostic[] {
    return this._context.getPreEmitDiagnostics(undefined, cancellationToken);
  }

  /**
   * Gets the language service.
   */
  getLanguageService(): LanguageService {
    return this._context.languageService;
  }

  /**
   * Gets the program.
   */
  getProgram(): Program {
    return this._context.program;
  }

  /**
   * Gets the type checker.
   */
  getTypeChecker(): TypeChecker {
    return this._context.typeChecker;
  }

  /**
   * Gets the file system.
   */
  getFileSystem(): FileSystemHost {
    return this.#fileSystemProxy ??= createInvalidatingFileSystemProxy(
      this._context.fileSystemWrapper.getFileSystem(),
      () => this._context.compilerFactory.documentRegistry.invalidateFileSystem(),
    );
  }

  /**
   * Asynchronously emits all the source files to the file system as JavaScript files.
   * @param emitOptions - Optional emit options.
   */
  emit(emitOptions: EmitOptions = {}): Promise<EmitResult> {
    return this._context.program.emit(emitOptions);
  }

  /**
   * Synchronously emits all the source files to the file system as JavaScript files.
   * @param emitOptions - Optional emit options.
   */
  emitSync(emitOptions: EmitOptions = {}): EmitResult {
    return this._context.program.emitSync(emitOptions);
  }

  /**
   * Emits all the source files to memory.
   * @param emitOptions - Optional emit options.
   */
  emitToMemory(emitOptions: EmitOptions = {}) {
    return this._context.program.emitToMemory(emitOptions);
  }

  /**
   * Gets the compiler options.
   */
  getCompilerOptions(): CompilerOptions {
    return this._context.compilerOptions.get();
  }

  /**
   * Gets the diagnostics found when parsing the tsconfig.json file provided in the project's constructor.
   */
  getConfigFileParsingDiagnostics(): Diagnostic[] {
    return this.getProgram().getConfigFileParsingDiagnostics();
  }

  /**
   * Creates a writer with the current manipulation settings.
   * @remarks Generally it's best to use a provided writer, but this may be useful in some scenarios.
   */
  createWriter(): CodeBlockWriter {
    return this._context.createWriter();
  }

  /**
   * Forgets the nodes created in the scope of the passed in block.
   *
   * This is an advanced method that can be used to easily "forget" all the nodes created within the scope of the block.
   * @param block - Block of code to run. Use the `remember` callback or return a node to remember it.
   */
  forgetNodesCreatedInBlock<T = void>(block: (remember: (...node: Node[]) => void) => T): T;
  /**
   * Forgets the nodes created in the scope of the passed in block asynchronously.
   *
   * This is an advanced method that can be used to easily "forget" all the nodes created within the scope of the block.
   * @param block - Block of code to run. Use the `remember` callback or return a node to remember it.
   */
  forgetNodesCreatedInBlock<T = void>(block: (remember: (...node: Node[]) => void) => Promise<T>): Promise<T>;
  forgetNodesCreatedInBlock(block: (remember: (...node: Node[]) => void) => void | Promise<void>) {
    return this._context.compilerFactory.forgetNodesCreatedInBlock(block);
  }

  /**
   * Gets a wrapped node from a compiler node belonging to this project.
   *
   * Throws an error if the compiler node is out of date, synthesized, or does not belong to this project.
   * @param compilerNode - Compiler node to get the wrapped node for.
   */
  getNodeFromCompilerNode<NodeType extends ts.Node = ts.Node>(compilerNode: NodeType): CompilerNodeToWrappedType<NodeType> {
    return this._context.compilerFactory.getValidatedNodeFromCompilerNode(compilerNode);
  }

  /**
   * Gets a wrapped node from a compiler node belonging to this project, or returns undefined if the compiler node is undefined,
   * out of date, synthesized, or does not belong to this project.
   * @param compilerNode - Compiler node to get the wrapped node for.
   * @skipOrThrowCheck
   */
  getNodeFromCompilerNodeIfExists<NodeType extends ts.Node = ts.Node>(
    compilerNode: NodeType | undefined,
  ): CompilerNodeToWrappedType<NodeType> | undefined {
    return this._context.compilerFactory.getValidatedNodeFromCompilerNodeIfExists(compilerNode);
  }

  /**
   * Formats an array of diagnostics with their color and context into a string.
   * @param diagnostics - Diagnostics to get a string of.
   * @param options - Collection of options. For example, the new line character to use (defaults to the OS' new line character).
   */
  formatDiagnosticsWithColorAndContext(diagnostics: ReadonlyArray<Diagnostic>, opts: { newLineChar?: "\n" | "\r\n" } = {}) {
    const isCaseSensitive = this._context.fileSystemWrapper.getFileSystem().isCaseSensitive();
    return ts.formatDiagnosticsWithColorAndContext(
      diagnostics.map(d => d.compilerObject),
      {
        getCurrentDirectory: () => this._context.fileSystemWrapper.getCurrentDirectory(),
        getCanonicalFileName: fileName => isCaseSensitive ? fileName : fileName.toLowerCase(),
        getNewLine: () => opts.newLineChar ?? runtime.getEndOfLine(),
      },
    );
  }

  /**
   * Gets a ts.ModuleResolutionHost for the project.
   */
  getModuleResolutionHost(): ts.ModuleResolutionHost {
    return this._context.getModuleResolutionHost();
  }

  /**
   * Gets the specified ambient module symbol or returns undefined if not found.
   * @param moduleName - The ambient module name with or without quotes.
   */
  getAmbientModule(moduleName: string) {
    moduleName = normalizeAmbientModuleName(moduleName);
    const ambientModules = this.getAmbientModules();
    for (let i = 0; i < ambientModules.length; i++) {
      if (ambientModules[i].getName() === moduleName)
        return ambientModules[i];
    }
    return undefined;
  }

  /**
   * Gets the specified ambient module symbol or throws if not found.
   * @param moduleName - The ambient module name with or without quotes.
   */
  getAmbientModuleOrThrow(moduleName: string, message?: string | (() => string)) {
    const ambientModule = this.getAmbientModule(moduleName);
    if (ambientModule != null)
      return ambientModule;
    throw new errors.InvalidOperationError(
      message == null
        ? `Could not find ambient module with name: ${normalizeAmbientModuleName(moduleName)}`
        : typeof message === "string"
        ? message
        : message(),
    );
  }

  /**
   * Gets the ambient module symbols (ex. modules in the @types folder or node_modules).
   */
  getAmbientModules() {
    return this.getTypeChecker().getAmbientModules();
  }

  /**
   * Disposes the project, releasing the language service, program, cached nodes, and other compiler resources.
   * Safe to call multiple times.
   */
  dispose(): void {
    this._context.dispose();
  }

  /**
   * Disposes the project, releasing the language service, program, cached nodes, and other compiler resources.
   */
  [disposeSymbol](): void {
    this.dispose();
  }
}

const MARK_IN_PROJECT_OPTIONS = { markInProject: true };
const SLASH_CHAR_CODE = "/".charCodeAt(0);

function collectInProjectRootDirectories(inProjectCoordinator: ProjectContext["inProjectCoordinator"], dir: Directory, result: Directory[]) {
  if (inProjectCoordinator.isDirectoryInProject(dir)) {
    result.push(dir);
    return;
  }

  for (const childDir of dir._getDirectoriesIterator())
    collectInProjectRootDirectories(inProjectCoordinator, childDir, result);
}

function normalizeAmbientModuleName(moduleName: string) {
  if (moduleName.length > 0 && isQuoteCharCode(moduleName.charCodeAt(0)) && isQuoteCharCode(moduleName.charCodeAt(moduleName.length - 1)))
    moduleName = moduleName.substring(1, moduleName.length - 1);
  return `"${moduleName}"`;
}

function isQuoteCharCode(charCode: number) {
  return charCode === CharCodes.DOUBLE_QUOTE || charCode === CharCodes.SINGLE_QUOTE;
}

const syncMutatingFileSystemMethods = new Set<PropertyKey>(["writeFileSync", "deleteSync", "mkdirSync", "moveSync", "copySync"]);
const asyncMutatingFileSystemMethods = new Set<PropertyKey>(["writeFile", "delete", "mkdir", "move", "copy"]);

function createInvalidatingFileSystemProxy(fileSystem: FileSystemHost, invalidate: () => void): FileSystemHost {
  return new Proxy(fileSystem, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof value !== "function")
        return value;
      if (syncMutatingFileSystemMethods.has(prop)) {
        return (...args: unknown[]) => {
          const result = value.apply(target, args);
          invalidate();
          return result;
        };
      }
      if (asyncMutatingFileSystemMethods.has(prop)) {
        return (...args: unknown[]) =>
          Promise.resolve(value.apply(target, args)).then(result => {
            invalidate();
            return result;
          });
      }
      return value.bind(target);
    },
  });
}
