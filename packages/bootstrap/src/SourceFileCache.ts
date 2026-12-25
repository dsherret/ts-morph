import {
  CompilerOptionsContainer,
  createFileSystemAdapter,
  DocumentRegistry,
  FileUtils,
  getLibFolderPath,
  getNormalizedCompilerOptions,
  type ResolutionHost,
  StandardizedFilePath,
  StringUtils,
  toModuleNameResolver,
  TransactionalFileSystem,
  ts,
} from "@ts-morph/common";

export interface SourceFileCacheOptions {
  /** Whether to leave the default lib files out of the project. */
  skipLoadingLibFiles?: boolean;
  /** Folder the default lib files are read from, rather than the compiler's own copies. */
  libFolderPath?: string;
  /** Resolves module specifiers in place of the compiler. */
  resolutionHost?: ResolutionHost;
  /** Project references from the project's tsconfig.json. */
  projectReferences?: ReadonlyArray<ts.ProjectReference>;
  /** Bytes of linear memory reserved for the compiler's heap before it starts. */
  initialHeapSize?: number;
}

/**
 * Holds the source files the project knows about.
 *
 * Files are stored as text, and there is no per-file script kind: the compiler
 * owns parsing and derives the script kind from the file extension.
 */
export class SourceFileCache {
  readonly #sourceFilesByFilePath = new Map<StandardizedFilePath, ts.SourceFile>();
  readonly #fileSystemWrapper: TransactionalFileSystem;
  readonly #compilerOptions: CompilerOptionsContainer;
  readonly #onCompilerOptionsModified: () => void;
  #projectVersion = 0;

  readonly documentRegistry: DocumentRegistry;

  constructor(
    fileSystemWrapper: TransactionalFileSystem,
    compilerOptions: CompilerOptionsContainer,
    options: SourceFileCacheOptions = {},
  ) {
    this.#fileSystemWrapper = fileSystemWrapper;
    this.#compilerOptions = compilerOptions;
    // the registry owns the tsgo session: the wasm compiler, the snapshot, and
    // the project the program, the checker and every source file come from
    this.documentRegistry = new DocumentRegistry({
      compilerOptions: getRegistryCompilerOptions(compilerOptions, fileSystemWrapper, options),
      // so module resolution, `/// <reference>`s and typeRoots see everything the
      // project's file system holds, not only the files pushed into the registry
      fs: createFileSystemAdapter(fileSystemWrapper, { encoding: compilerOptions.getEncoding() }),
      // undefined unless the project named a folder, which leaves the compiler
      // reading the lib files it carries inside the wasm module
      libFolderPath: getLibFolderPath(options),
      useCaseSensitiveFileNames: fileSystemWrapper.getFileSystem().isCaseSensitive(),
      resolveModuleName: toModuleNameResolver(options.resolutionHost),
      projectReferences: options.projectReferences,
      initialHeapSize: options.initialHeapSize,
    });

    // changing the options reopens the project, which reparses every file, so the
    // cached nodes have to be replaced with the ones the new project holds
    this.#onCompilerOptionsModified = () => {
      this.documentRegistry.setCompilerOptions(getRegistryCompilerOptions(compilerOptions, fileSystemWrapper, options));
      for (const [filePath] of this.#sourceFilesByFilePath) {
        const sourceFile = this.documentRegistry.getSourceFile(filePath);
        if (sourceFile != null)
          this.#sourceFilesByFilePath.set(filePath, sourceFile);
      }
      this.#projectVersion++;
    };
    compilerOptions.onModified(this.#onCompilerOptionsModified);
  }

  containsSourceFileAtPath(filePath: StandardizedFilePath) {
    return this.#sourceFilesByFilePath.has(filePath);
  }

  getSourceFilePaths() {
    return this.#sourceFilesByFilePath.keys();
  }

  getSourceFiles() {
    return this.#sourceFilesByFilePath.values();
  }

  getProjectVersion() {
    return this.#projectVersion;
  }

  getSourceFileVersion(sourceFile: ts.SourceFile) {
    return this.documentRegistry.getSourceFileVersion(sourceFile.fileName);
  }

  getSourceFileFromCacheFromFilePath(filePath: StandardizedFilePath) {
    return this.#sourceFilesByFilePath.get(filePath);
  }

  async addOrGetSourceFileFromFilePath(filePath: StandardizedFilePath): Promise<ts.SourceFile | undefined> {
    let sourceFile = this.#sourceFilesByFilePath.get(filePath);
    if (sourceFile == null) {
      const fileText = await this.#fileSystemWrapper.readFileIfExists(filePath, this.#compilerOptions.getEncoding());
      if (fileText != null)
        sourceFile = this.#createSourceFileFromTextInternal(filePath, fileText, false);
    }

    return sourceFile;
  }

  addOrGetSourceFileFromFilePathSync(filePath: StandardizedFilePath): ts.SourceFile | undefined {
    let sourceFile = this.#sourceFilesByFilePath.get(filePath);
    if (sourceFile == null) {
      const fileText = this.#fileSystemWrapper.readFileIfExistsSync(filePath, this.#compilerOptions.getEncoding());
      if (fileText != null)
        sourceFile = this.#createSourceFileFromTextInternal(filePath, fileText, false);
    }

    return sourceFile;
  }

  createSourceFileFromText(filePath: StandardizedFilePath, text: string): ts.SourceFile {
    return this.#createSourceFileFromTextInternal(filePath, text, true);
  }

  removeSourceFile(filePath: StandardizedFilePath) {
    if (!this.#sourceFilesByFilePath.delete(filePath))
      return;
    this.documentRegistry.removeSourceFile(filePath);
    this.#projectVersion++;
  }

  clear() {
    this.#compilerOptions.onModified(this.#onCompilerOptionsModified, false);
    this.#sourceFilesByFilePath.clear();
    this.documentRegistry.dispose();
  }

  containsDirectoryAtPath(dirPath: StandardizedFilePath) {
    return this.#fileSystemWrapper.directoryExistsSync(dirPath);
  }

  getChildDirectoriesOfDirectory(dirPath: StandardizedFilePath) {
    try {
      return this.#fileSystemWrapper.getDirectories(dirPath);
    } catch (err) {
      if (FileUtils.isNotExistsError(err))
        return [];
      throw err;
    }
  }
  #createSourceFileFromTextInternal(filePath: StandardizedFilePath, text: string, queueMkdir: boolean): ts.SourceFile {
    filePath = this.#fileSystemWrapper.getStandardizedAbsolutePath(filePath);
    if (StringUtils.hasBom(text))
      text = StringUtils.stripBom(text);

    const sourceFile = this.documentRegistry.createOrUpdateSourceFile(filePath, text);

    if (queueMkdir) {
      const dirPath = FileUtils.getDirPath(filePath);
      if (!this.#fileSystemWrapper.directoryExistsSync(dirPath))
        this.#fileSystemWrapper.queueMkdir(dirPath);
    }

    // the files the change did not touch keep the nodes they already had: the
    // registry's project carries their parsed trees across the new snapshot
    this.#sourceFilesByFilePath.set(filePath, sourceFile);
    this.#projectVersion++;
    return sourceFile;
  }
}

/**
 * The options the registry's project is opened with.
 *
 * `skipLoadingLibFiles` used to work by leaving the lib files off the file system,
 * but tsgo carries its own copies inside the wasm module and reads those by
 * default, so the option becomes `noLib`.
 */
function getRegistryCompilerOptions(
  compilerOptions: CompilerOptionsContainer,
  fileSystemWrapper: TransactionalFileSystem,
  options: SourceFileCacheOptions,
): ts.CompilerOptions {
  const result = getNormalizedCompilerOptions(compilerOptions.get(), fileSystemWrapper);
  if (options.skipLoadingLibFiles)
    return { ...result, noLib: true };
  return result;
}
