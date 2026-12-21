import { errors, FileUtils, matchGlobs, ModuleResolutionKind, StandardizedFilePath } from "@ts-morph/common";
import { ResolveModuleSpecifierOptions, SourceFile, SourceFileCopyOptions, SourceFileMoveOptions } from "../compiler";
import { Project, SourceFileCreateOptions } from "../Project";
import { ProjectContext } from "../ProjectContext";
import { OptionalKind, SourceFileStructure } from "../structures";
import { WriterFunction } from "../types";
import {
  isDtsMapOutputFile,
  isDtsOutputFile,
  isJsMapOutputFile,
  isJsonOutputFile,
  isJsOutputFile,
  ModuleUtils,
  updateInlineSourceMapSources,
  updateSourceMapSources,
} from "../utils";
import { DirectoryEmitResult } from "./DirectoryEmitResult";

export interface DirectoryAddOptions {
  /**
   * Whether to also recursively add all the directory's descendant directories.
   * @remarks Defaults to false.
   */
  recursive?: boolean;
}

export interface DirectoryMoveOptions extends SourceFileMoveOptions {
}

export interface DirectoryCopyOptions extends SourceFileCopyOptions {
  /**
   * Includes all the files in the directory and sub-directory when copying.
   * @remarks - Defaults to true.
   */
  includeUntrackedFiles?: boolean;
}

export class Directory {
  #context: ProjectContext | undefined;
  #path!: StandardizedFilePath;
  #depth = 0;
  #baseName!: string;

  /** @private */
  constructor(context: ProjectContext, path: StandardizedFilePath) {
    this.#context = context;
    this._setPathInternal(path);
  }

  /** @internal */
  _setPathInternal(path: StandardizedFilePath) {
    this.#path = path;
    let depth = 0;
    let lastSegStart = -1;
    let lastSegEnd = -1;
    let start = 0;
    while (start < path.length) {
      const slashIndex = path.indexOf("/", start);
      if (slashIndex === -1) {
        depth++;
        lastSegStart = start;
        lastSegEnd = path.length;
        break;
      }
      if (slashIndex > start) {
        depth++;
        lastSegStart = start;
        lastSegEnd = slashIndex;
      }
      start = slashIndex + 1;
    }
    this.#depth = depth;
    this.#baseName = lastSegStart === -1 ? undefined! : path.substring(lastSegStart, lastSegEnd);
  }

  /** @internal */
  get _context() {
    this.#throwIfDeletedOrRemoved();
    return this.#context!;
  }

  /**
   * Checks if this directory is an ancestor of the provided directory.
   * @param possibleDescendant - Directory or source file that's a possible descendant.
   */
  isAncestorOf(possibleDescendant: Directory | SourceFile) {
    return Directory.#isAncestorOfDir(this, possibleDescendant);
  }

  /**
   * Checks if this directory is a descendant of the provided directory.
   * @param possibleAncestor - Directory or source file that's a possible ancestor.
   */
  isDescendantOf(possibleAncestor: Directory) {
    return Directory.#isAncestorOfDir(possibleAncestor, this);
  }

  /**
   * Gets the directory depth.
   * @internal
   */
  _getDepth() {
    return this.#depth;
  }

  /**
   * Gets the path to the directory.
   */
  getPath() {
    this.#throwIfDeletedOrRemoved();
    return this.#path;
  }

  /**
   * Gets the directory path's base name.
   */
  getBaseName() {
    return this.#baseName;
  }

  /**
   * Gets the parent directory or throws if it doesn't exist or was never added to the project.
   */
  getParentOrThrow(message?: string | (() => string)) {
    const parent = this.getParent();
    if (parent != null)
      return parent;
    throw new errors.InvalidOperationError(
      message == null
        ? `Parent directory of ${this.getPath()} does not exist or was never added.`
        : typeof message === "string"
        ? message
        : message(),
    );
  }

  /**
   * Gets the parent directory if it exists and was added to the project.
   */
  getParent() {
    if (FileUtils.isRootDirPath(this.getPath()))
      return undefined;
    return this.addDirectoryAtPathIfExists(FileUtils.getDirPath(this.getPath()));
  }

  /**
   * Gets a child directory with the specified path or throws if not found.
   * @param path - Relative path from this directory or absolute path.
   */
  getDirectoryOrThrow(path: string): Directory;
  /**
   * Gets a child directory by the specified condition or throws if not found.
   * @param condition - Condition to check the directory with.
   */
  getDirectoryOrThrow(condition: (directory: Directory) => boolean): Directory;
  getDirectoryOrThrow(pathOrCondition: string | ((directory: Directory) => boolean)) {
    const directory = this.getDirectory(pathOrCondition);
    if (directory != null)
      return directory;
    if (typeof pathOrCondition === "string") {
      throw new errors.InvalidOperationError(
        `Could not find a directory at path '${this._context.fileSystemWrapper.getStandardizedAbsolutePath(pathOrCondition, this.getPath())}'.`,
      );
    }
    throw new errors.InvalidOperationError("Could not find child directory that matched condition.");
  }

  /**
   * Gets a directory with the specified path or undefined if not found.
   * @param path - Relative path from this directory or absolute path.
   */
  getDirectory(path: string): Directory | undefined;
  /**
   * Gets a child directory by the specified condition or undefined if not found.
   * @param condition - Condition to check the directory with.
   */
  getDirectory(condition: (directory: Directory) => boolean): Directory | undefined;
  /** @internal */
  getDirectory(pathOrCondition: string | ((directory: Directory) => boolean)): Directory | undefined;
  getDirectory(pathOrCondition: string | ((directory: Directory) => boolean)) {
    if (typeof pathOrCondition === "string") {
      const path = this._context.fileSystemWrapper.getStandardizedAbsolutePath(pathOrCondition, this.getPath());
      return this._context.compilerFactory.getDirectoryFromCache(path);
    }

    for (const dir of this._getDirectoriesIterator()) {
      if (pathOrCondition(dir))
        return dir;
    }

    return undefined;
  }

  /**
   * Gets a child source file with the specified path or throws if not found.
   * @param path - Relative or absolute path to the file.
   */
  getSourceFileOrThrow(path: string): SourceFile;
  /**
   * Gets a child source file by the specified condition or throws if not found.
   * @param condition - Condition to check the source file with.
   */
  getSourceFileOrThrow(condition: (sourceFile: SourceFile) => boolean): SourceFile;
  /** @internal */
  getSourceFileOrThrow(pathOrCondition: string | ((sourceFile: SourceFile) => boolean)): SourceFile;
  getSourceFileOrThrow(pathOrCondition: string | ((sourceFile: SourceFile) => boolean)) {
    const sourceFile = this.getSourceFile(pathOrCondition);
    if (sourceFile != null)
      return sourceFile;
    if (typeof pathOrCondition === "string") {
      const absolutePath = this._context.fileSystemWrapper.getStandardizedAbsolutePath(pathOrCondition, this.getPath());
      throw new errors.InvalidOperationError(`Could not find child source file at path '${absolutePath}'.`);
    }
    throw new errors.InvalidOperationError("Could not find child source file that matched condition.");
  }

  /**
   * Gets a child source file with the specified path or undefined if not found.
   * @param path - Relative or absolute path to the file.
   */
  getSourceFile(path: string): SourceFile | undefined;
  /**
   * Gets a child source file by the specified condition or undefined if not found.
   * @param condition - Condition to check the source file with.
   */
  getSourceFile(condition: (sourceFile: SourceFile) => boolean): SourceFile | undefined;
  /** @internal */
  getSourceFile(pathOrCondition: string | ((sourceFile: SourceFile) => boolean)): SourceFile | undefined;
  getSourceFile(pathOrCondition: string | ((sourceFile: SourceFile) => boolean)) {
    if (typeof pathOrCondition === "string") {
      const path = this._context.fileSystemWrapper.getStandardizedAbsolutePath(pathOrCondition, this.getPath());
      return this._context.compilerFactory.getSourceFileFromCacheFromFilePath(path);
    }

    for (const sourceFile of this._getSourceFilesIterator()) {
      if (pathOrCondition(sourceFile))
        return sourceFile;
    }

    return undefined;
  }

  /**
   * Gets the child directories.
   */
  getDirectories() {
    return Array.from(this._getDirectoriesIterator());
  }

  /** @internal */
  _getDirectoriesIterator() {
    return this._context.compilerFactory.getChildDirectoriesOfDirectory(this.getPath());
  }

  /**
   * Gets the source files within this directory.
   */
  getSourceFiles(): SourceFile[];
  /**
   * Gets all the source files added to the project relative to the directory that match a pattern.
   * @param globPattern - Glob pattern for filtering out the source files.
   */
  getSourceFiles(globPattern: string): SourceFile[];
  /**
   * Gets all the source files added to the project relative to the directory that match the provided patterns.
   * @param globPatterns - Glob patterns for filtering out the source files.
   */
  getSourceFiles(globPatterns: ReadonlyArray<string>): SourceFile[];
  getSourceFiles(globPatterns?: string | ReadonlyArray<string>): SourceFile[] {
    const { compilerFactory, fileSystemWrapper } = this._context;

    if (typeof globPatterns === "string" || globPatterns instanceof Array) {
      const sourceFilePaths: StandardizedFilePath[] = [];
      for (const sourceFile of this._getDescendantSourceFilesIterator())
        sourceFilePaths.push(sourceFile.getFilePath());

      const matchedPaths = matchGlobs(sourceFilePaths, globPatterns, this.getPath());
      const result = new Array<SourceFile>(matchedPaths.length);
      for (let i = 0; i < matchedPaths.length; i++)
        result[i] = compilerFactory.getSourceFileFromCacheFromFilePath(fileSystemWrapper.getStandardizedAbsolutePath(matchedPaths[i]))!;
      return result;
    }

    return Array.from(this._getSourceFilesIterator());
  }

  /** @internal */
  _getSourceFilesIterator() {
    return this._context.compilerFactory.getChildSourceFilesOfDirectory(this.getPath());
  }

  /**
   * Gets the source files in the current directory and all the descendant directories.
   */
  getDescendantSourceFiles() {
    return Array.from(this._getDescendantSourceFilesIterator());
  }

  /**
   * Gets the source files in the current directory and all the descendant directories.
   * @internal
   */
  *_getDescendantSourceFilesIterator(): IterableIterator<SourceFile> {
    for (const sourceFile of this._getSourceFilesIterator())
      yield sourceFile;
    for (const directory of this._getDirectoriesIterator())
      yield* directory._getDescendantSourceFilesIterator();
  }

  /**
   * Gets the descendant directories.
   */
  getDescendantDirectories() {
    return Array.from(this._getDescendantDirectoriesIterator());
  }

  /**
   * Gets the descendant directories.
   * @internal
   */
  *_getDescendantDirectoriesIterator(): IterableIterator<Directory> {
    for (const directory of this._getDirectoriesIterator()) {
      yield directory;
      yield* directory._getDescendantDirectoriesIterator();
    }
  }

  /**
   * Add source files based on file globs.
   * @param fileGlobs - File glob or globs to add files based on.
   * @returns The matched source files.
   */
  addSourceFilesAtPaths(fileGlobs: string | ReadonlyArray<string>): SourceFile[] {
    const dirPath = this.getPath();
    let resolvedGlobs: string[];
    if (typeof fileGlobs === "string")
      resolvedGlobs = [resolveDirectoryGlob(dirPath, fileGlobs)];
    else {
      resolvedGlobs = new Array<string>(fileGlobs.length);
      for (let i = 0; i < fileGlobs.length; i++)
        resolvedGlobs[i] = resolveDirectoryGlob(dirPath, fileGlobs[i]);
    }

    return this._context.directoryCoordinator.addSourceFilesAtPaths(resolvedGlobs, { markInProject: this._isInProject() });
  }

  /**
   * Adds an existing directory from the relative path or directory name, or returns undefined if it doesn't exist.
   *
   * Will return the directory if it was already added.
   * @param relativeOrAbsoluteDirPath - Directory name or path to the directory that should be added.
   * @param options - Options.
   * @skipOrThrowCheck
   */
  addDirectoryAtPathIfExists(relativeOrAbsoluteDirPath: string, options?: DirectoryAddOptions) {
    const dirPath = this._context.fileSystemWrapper.getStandardizedAbsolutePath(relativeOrAbsoluteDirPath, this.getPath());
    return this._context.directoryCoordinator.addDirectoryAtPathIfExists(
      dirPath,
      options != null ? { ...options, markInProject: this._isInProject() } : { markInProject: this._isInProject() },
    );
  }

  /**
   * Adds an existing directory from the relative path or directory name, or throws if it doesn't exist.
   *
   * Will return the directory if it was already added.
   * @param relativeOrAbsoluteDirPath - Directory name or path to the directory that should be added.
   * @throws DirectoryNotFoundError if the directory does not exist.
   */
  addDirectoryAtPath(relativeOrAbsoluteDirPath: string, options?: DirectoryAddOptions) {
    const dirPath = this._context.fileSystemWrapper.getStandardizedAbsolutePath(relativeOrAbsoluteDirPath, this.getPath());
    return this._context.directoryCoordinator.addDirectoryAtPath(
      dirPath,
      options != null ? { ...options, markInProject: this._isInProject() } : { markInProject: this._isInProject() },
    );
  }

  /**
   * Creates a directory if it doesn't exist.
   * @param relativeOrAbsoluteDirPath - Relative or absolute path to the directory that should be created.
   */
  createDirectory(relativeOrAbsoluteDirPath: string) {
    const dirPath = this._context.fileSystemWrapper.getStandardizedAbsolutePath(relativeOrAbsoluteDirPath, this.getPath());
    return this._context.directoryCoordinator.createDirectoryOrAddIfExists(dirPath, { markInProject: this._isInProject() });
  }

  /**
   * Creates a source file, relative to this directory.
   *
   * Note: The file will not be created and saved to the file system until .save() is called on the source file.
   * @param relativeFilePath - Relative file path of the source file to create.
   * @param sourceFileText - Text, structure, or writer function to create the source file text with.
   * @param options - Options.
   * @throws - InvalidOperationError if a source file already exists at the provided file name.
   */
  createSourceFile(
    relativeFilePath: string,
    sourceFileText?: string | OptionalKind<SourceFileStructure> | WriterFunction,
    options?: SourceFileCreateOptions,
  ) {
    const filePath = this._context.fileSystemWrapper.getStandardizedAbsolutePath(relativeFilePath, this.getPath());
    return this._context.compilerFactory.createSourceFile(
      filePath,
      sourceFileText || "",
      options != null ? { ...options, markInProject: this._isInProject() } : { markInProject: this._isInProject() },
    );
  }

  /**
   * Adds an existing source file, relative to this directory, or returns undefined.
   *
   * Will return the source file if it was already added.
   * @param relativeFilePath - Relative file path to add.
   * @skipOrThrowCheck
   */
  addSourceFileAtPathIfExists(relativeFilePath: string): SourceFile | undefined {
    const filePath = this._context.fileSystemWrapper.getStandardizedAbsolutePath(relativeFilePath, this.getPath());
    return this._context.directoryCoordinator.addSourceFileAtPathIfExists(filePath, { markInProject: this._isInProject() });
  }

  /**
   * Adds an existing source file, relative to this directory, or throws if it doesn't exist.
   *
   * Will return the source file if it was already added.
   * @param relativeFilePath - Relative file path to add.
   * @throws FileNotFoundError when the file doesn't exist.
   */
  addSourceFileAtPath(relativeFilePath: string): SourceFile {
    const filePath = this._context.fileSystemWrapper.getStandardizedAbsolutePath(relativeFilePath, this.getPath());
    return this._context.directoryCoordinator.addSourceFileAtPath(filePath, { markInProject: this._isInProject() });
  }

  /**
   * Emits the files in the directory.
   * @param options - Options for emitting.
   */
  async emit(options: { emitOnlyDtsFiles?: boolean; forceDtsEmit?: boolean; outDir?: string; declarationDir?: string } = {}) {
    const { fileSystemWrapper } = this._context;
    const writeTasks: Promise<void>[] = [];
    const outputFilePaths: StandardizedFilePath[] = [];
    const skippedFilePaths: StandardizedFilePath[] = [];

    for (const emitResult of this.#emitInternal(options)) {
      if (isStandardizedFilePath(emitResult))
        skippedFilePaths.push(emitResult);
      else {
        writeTasks.push(fileSystemWrapper.writeFile(emitResult.filePath, emitResult.fileText));
        outputFilePaths.push(emitResult.filePath);
      }
    }

    await Promise.all(writeTasks);
    return new DirectoryEmitResult(skippedFilePaths, outputFilePaths);
  }

  /**
   * Emits the files in the directory synchronously.
   *
   * Remarks: This might be very slow compared to the asynchronous version if there are a lot of files.
   * @param options - Options for emitting.
   */
  emitSync(options: { emitOnlyDtsFiles?: boolean; forceDtsEmit?: boolean; outDir?: string; declarationDir?: string } = {}) {
    const { fileSystemWrapper } = this._context;
    const outputFilePaths: StandardizedFilePath[] = [];
    const skippedFilePaths: StandardizedFilePath[] = [];

    for (const emitResult of this.#emitInternal(options)) {
      if (isStandardizedFilePath(emitResult))
        skippedFilePaths.push(emitResult);
      else {
        fileSystemWrapper.writeFileSync(emitResult.filePath, emitResult.fileText);
        outputFilePaths.push(emitResult.filePath);
      }
    }

    return new DirectoryEmitResult(skippedFilePaths, outputFilePaths);
  }

  #emitInternal(options: { emitOnlyDtsFiles?: boolean; forceDtsEmit?: boolean; outDir?: string; declarationDir?: string } = {}) {
    const { emitOnlyDtsFiles = false, forceDtsEmit = false } = options;
    const compilerOptions = this._context.compilerOptions.get();
    const getStandardizedPath = (path: string | undefined) =>
      path == null
        ? undefined
        : this._context.fileSystemWrapper.getStandardizedAbsolutePath(path, this.getPath());
    const getSubDirPath = (path: StandardizedFilePath | undefined, dir: Directory) =>
      path == null
        ? undefined
        : FileUtils.pathJoin(path, dir.getBaseName());
    const hasDeclarationDir = compilerOptions.declarationDir != null || options.declarationDir != null;
    const hasMapRoot = Boolean(compilerOptions.mapRoot);
    const hasInlineSourceMap = Boolean(compilerOptions.inlineSourceMap);

    return emitDirectory(this, getStandardizedPath(options.outDir), getStandardizedPath(options.declarationDir));

    function* emitDirectory(
      directory: Directory,
      outDir?: StandardizedFilePath,
      declarationDir?: StandardizedFilePath,
    ): IterableIterator<StandardizedFilePath | { filePath: StandardizedFilePath; fileText: string }> {
      for (const sourceFile of directory.getSourceFiles()) {
        const output = sourceFile.getEmitOutput({ emitOnlyDtsFiles, forceDtsEmit });
        const outputFiles = output.getOutputFiles();

        // forceDtsEmit can still produce .d.ts output files even when emitSkipped is true (ex. with noEmit: true)
        if (output.getEmitSkipped()) {
          yield sourceFile.getFilePath();
          if (!forceDtsEmit || outputFiles.length === 0)
            continue;
        }

        for (const outputFile of outputFiles) {
          const originalFilePath = outputFile.getFilePath();
          let filePath = originalFilePath;
          let fileText = outputFile.getText();
          const isJsFile = isJsOutputFile(originalFilePath);
          const isJsMapFile = isJsMapOutputFile(originalFilePath);
          const isDtsMapFile = isDtsMapOutputFile(originalFilePath);
          const isDeclarationOutputFile = isDtsMapFile || isDtsOutputFile(originalFilePath);

          if (
            outDir != null
            && (isJsFile || isJsMapFile || isJsonOutputFile(originalFilePath) || (!hasDeclarationDir && isDeclarationOutputFile))
          ) {
            filePath = FileUtils.pathJoin(outDir, FileUtils.getBaseName(originalFilePath));
          } else if (declarationDir != null && isDeclarationOutputFile) {
            filePath = FileUtils.pathJoin(declarationDir, FileUtils.getBaseName(originalFilePath));
          }

          // when mapRoot is set, source map paths are relative to mapRoot rather than the emitted file location
          if (filePath !== originalFilePath && !hasMapRoot) {
            if (isJsMapFile || isDtsMapFile)
              fileText = updateSourceMapSources(fileText, originalFilePath, filePath);
            else if (isJsFile && hasInlineSourceMap)
              fileText = updateInlineSourceMapSources(fileText, originalFilePath, filePath);
          }

          if (outputFile.getWriteByteOrderMark())
            fileText = FileUtils.getTextWithByteOrderMark(fileText);

          yield { filePath, fileText };
        }
      }

      for (const dir of directory.getDirectories())
        yield* emitDirectory(dir, getSubDirPath(outDir, dir), getSubDirPath(declarationDir, dir));
    }
  }

  /**
   * Copies the directory to a subdirectory of the specified directory.
   * @param dirPathOrDirectory Directory path or directory object to copy the directory to.
   * @param options Options for copying.
   * @returns The new copied directory.
   */
  copyToDirectory(dirPathOrDirectory: string | Directory, options?: DirectoryCopyOptions) {
    const dirPath = typeof dirPathOrDirectory === "string" ? dirPathOrDirectory : dirPathOrDirectory.getPath();
    return this.copy(FileUtils.pathJoin(dirPath, this.getBaseName()), options);
  }

  /**
   * Copies the directory to a new directory.
   * @param relativeOrAbsolutePath - The relative or absolute path to the new directory.
   * @param options - Options.
   * @returns The directory the copy was made to.
   */
  copy(relativeOrAbsolutePath: string, options?: DirectoryCopyOptions) {
    const originalPath = this.getPath();
    const fileSystem = this._context.fileSystemWrapper;
    const newPath = this._context.fileSystemWrapper.getStandardizedAbsolutePath(relativeOrAbsolutePath, this.getPath());

    if (originalPath === newPath)
      return this;

    options = getDirectoryCopyOptions(options);
    if (options.includeUntrackedFiles)
      fileSystem.queueCopyDirectory(originalPath, newPath);

    return this.#copyInternal(newPath, options);
  }

  /**
   * Immediately copies the directory to the specified path asynchronously.
   * @param relativeOrAbsolutePath - Directory path as an absolute or relative path.
   * @param options - Options for moving the directory.
   * @remarks If includeTrackedFiles is true, then it will execute the pending operations in the current directory.
   */
  async copyImmediately(relativeOrAbsolutePath: string, options?: DirectoryCopyOptions) {
    const fileSystem = this._context.fileSystemWrapper;
    const originalPath = this.getPath();
    const newPath = fileSystem.getStandardizedAbsolutePath(relativeOrAbsolutePath, originalPath);

    if (originalPath === newPath) {
      await this.save();
      return this;
    }

    options = getDirectoryCopyOptions(options);
    const newDir = this.#copyInternal(newPath, options);
    if (options.includeUntrackedFiles)
      await fileSystem.copyDirectoryImmediately(originalPath, newPath);
    await newDir.save();
    return newDir;
  }

  /**
   * Immediately copies the directory to the specified path synchronously.
   * @param relativeOrAbsolutePath - Directory path as an absolute or relative path.
   * @param options - Options for moving the directory.
   * @remarks If includeTrackedFiles is true, then it will execute the pending operations in the current directory.
   */
  copyImmediatelySync(relativeOrAbsolutePath: string, options?: DirectoryCopyOptions) {
    const fileSystem = this._context.fileSystemWrapper;
    const originalPath = this.getPath();
    const newPath = fileSystem.getStandardizedAbsolutePath(relativeOrAbsolutePath, originalPath);

    if (originalPath === newPath) {
      this.saveSync();
      return this;
    }

    options = getDirectoryCopyOptions(options);
    const newDir = this.#copyInternal(newPath, options);
    if (options.includeUntrackedFiles)
      fileSystem.copyDirectoryImmediatelySync(originalPath, newPath);
    newDir.saveSync();
    return newDir;
  }

  /** @internal */
  #copyInternal(newPath: StandardizedFilePath, options?: DirectoryCopyOptions) {
    const originalPath = this.getPath();

    if (originalPath === newPath)
      return this;

    const { fileSystemWrapper: fileSystem, compilerFactory } = this._context;
    const copyingDirectories = [this, ...this.getDescendantDirectories()].map(directory => ({
      newDirPath: directory === this ? newPath : fileSystem.getStandardizedAbsolutePath(this.getRelativePathTo(directory), newPath),
    }));
    const copyingSourceFiles = this.getDescendantSourceFiles().map(sourceFile => ({
      sourceFile,
      newFilePath: fileSystem.getStandardizedAbsolutePath(this.getRelativePathTo(sourceFile), newPath),
      references: this.#getReferencesForCopy(sourceFile),
    }));

    // copy directories
    for (const { newDirPath } of copyingDirectories)
      this._context.compilerFactory.createDirectoryOrAddIfExists(newDirPath, { markInProject: this._isInProject() });

    // copy source files
    for (const { sourceFile, newFilePath } of copyingSourceFiles)
      sourceFile._copyInternal(newFilePath, options);

    // update the references
    for (const { references, newFilePath } of copyingSourceFiles)
      this.getSourceFileOrThrow(newFilePath)._updateReferencesForCopyInternal(references);

    return compilerFactory.getDirectoryFromCache(newPath)!;
  }

  /**
   * Moves the directory to a subdirectory of the specified directory.
   * @param dirPathOrDirectory Directory path or directory object to move the directory to.
   * @param options Options for moving.
   */
  moveToDirectory(dirPathOrDirectory: string | Directory, options?: DirectoryMoveOptions) {
    const dirPath = typeof dirPathOrDirectory === "string" ? dirPathOrDirectory : dirPathOrDirectory.getPath();
    return this.move(FileUtils.pathJoin(dirPath, this.getBaseName()), options);
  }

  /**
   * Moves the directory to a new path.
   * @param relativeOrAbsolutePath - Directory path as an absolute or relative path.
   * @param options - Options for moving the directory.
   */
  move(relativeOrAbsolutePath: string, options?: DirectoryMoveOptions) {
    const fileSystem = this._context.fileSystemWrapper;
    const originalPath = this.getPath();
    const newPath = fileSystem.getStandardizedAbsolutePath(relativeOrAbsolutePath, originalPath);

    if (originalPath === newPath)
      return this;

    return this.#moveInternal(newPath, options, () => fileSystem.queueMoveDirectory(originalPath, newPath));
  }

  /**
   * Immediately moves the directory to a new path asynchronously.
   * @param relativeOrAbsolutePath - Directory path as an absolute or relative path.
   * @param options - Options for moving the directory.
   */
  async moveImmediately(relativeOrAbsolutePath: string, options?: DirectoryMoveOptions) {
    const fileSystem = this._context.fileSystemWrapper;
    const originalPath = this.getPath();
    const newPath = fileSystem.getStandardizedAbsolutePath(relativeOrAbsolutePath, originalPath);

    if (originalPath === newPath) {
      await this.save();
      return this;
    }

    this.#moveInternal(newPath, options);
    await fileSystem.moveDirectoryImmediately(originalPath, newPath);
    await this.save();
    return this;
  }

  /**
   * Immediately moves the directory to a new path synchronously.
   * @param relativeOrAbsolutePath - Directory path as an absolute or relative path.
   * @param options - Options for moving the directory.
   */
  moveImmediatelySync(relativeOrAbsolutePath: string, options?: DirectoryMoveOptions) {
    const fileSystem = this._context.fileSystemWrapper;
    const originalPath = this.getPath();
    const newPath = fileSystem.getStandardizedAbsolutePath(relativeOrAbsolutePath, originalPath);

    if (originalPath === newPath) {
      this.saveSync();
      return this;
    }

    this.#moveInternal(newPath, options);
    fileSystem.moveDirectoryImmediatelySync(originalPath, newPath);
    this.saveSync();
    return this;
  }

  /** @internal */
  #moveInternal(newPath: StandardizedFilePath, options: DirectoryMoveOptions | undefined, preAction?: () => void) {
    const originalPath = this.getPath();

    if (originalPath === newPath)
      return this;

    const existingDir = this._context.compilerFactory.getDirectoryFromCacheOnlyIfInCache(newPath);
    const markInProject = existingDir != null && existingDir._isInProject();

    if (preAction)
      preAction();

    const fileSystem = this._context.fileSystemWrapper;
    const compilerFactory = this._context.compilerFactory;
    const movingDirectories = [this, ...this.getDescendantDirectories()].map(directory => ({
      directory,
      oldPath: directory.getPath(),
      newDirPath: directory === this ? newPath : fileSystem.getStandardizedAbsolutePath(this.getRelativePathTo(directory), newPath),
    }));
    const movingSourceFiles = this.getDescendantSourceFiles().map(sourceFile => {
      const references = this.#getReferencesForMove(sourceFile);
      return {
        sourceFile,
        oldFilePath: sourceFile.getFilePath(),
        oldDirPath: sourceFile.getDirectoryPath(),
        oldExt: ModuleUtils.getModuleFileExtension(sourceFile.getFilePath()),
        oldImpliedNodeFormat: sourceFile.compilerNode.impliedNodeFormat,
        oldPackageJsonScope: (sourceFile.compilerNode as { packageJsonScope?: unknown }).packageJsonScope,
        newFilePath: fileSystem.getStandardizedAbsolutePath(this.getRelativePathTo(sourceFile), newPath),
        references,
      };
    });

    // detect merging into a non-empty destination directory so shadowed relative imports refresh
    const existingMergeDestFiles = new Set<SourceFile>();
    let isMergingIntoNonEmptyDir = false;
    const underlyingFs = fileSystem.getFileSystem();
    for (const { newDirPath } of movingDirectories) {
      const existingDestDir = compilerFactory.getDirectoryFromCacheOnlyIfInCache(newDirPath);
      if (existingDestDir != null && existingDestDir !== this && !this.isAncestorOf(existingDestDir)) {
        for (const sf of existingDestDir._getDescendantSourceFilesIterator()) {
          if (!this.isAncestorOf(sf)) {
            existingMergeDestFiles.add(sf);
            isMergingIntoNonEmptyDir = true;
          }
        }
        if (!isMergingIntoNonEmptyDir) {
          for (const childDir of existingDestDir._getDirectoriesIterator()) {
            if (childDir !== this && !this.isAncestorOf(childDir)) {
              isMergingIntoNonEmptyDir = true;
              break;
            }
          }
        }
      }
      if (
        !isMergingIntoNonEmptyDir
        && !FileUtils.pathStartsWith(newDirPath, originalPath)
        && fileSystem.directoryExistsSync(newDirPath)
        && underlyingFs.directoryExistsSync(newDirPath)
      ) {
        try {
          if (
            underlyingFs.readDirSync(newDirPath).some(entry => {
              const entryPath = fileSystem.getStandardizedAbsolutePath(entry.name);
              return !FileUtils.pathStartsWith(entryPath, originalPath) && (fileSystem.fileExistsSync(entryPath) || fileSystem.directoryExistsSync(entryPath));
            })
          ) {
            isMergingIntoNonEmptyDir = true;
          }
        } catch {
          isMergingIntoNonEmptyDir = true;
        }
      }
    }

    // update directories
    for (const { directory, oldPath, newDirPath } of movingDirectories) {
      compilerFactory.removeDirectoryFromCache(oldPath);
      const dirToOverwrite = compilerFactory.getDirectoryFromCache(newDirPath);
      if (dirToOverwrite != null)
        dirToOverwrite._forgetOnlyThis();

      directory._setPathInternal(newDirPath);
      compilerFactory.addDirectoryToCache(directory);
    }

    // update source files
    for (const { sourceFile, newFilePath } of movingSourceFiles)
      sourceFile._moveInternal(newFilePath, options);

    // update the references
    SourceFile._updateReferencesForBatchMoveInternal(movingSourceFiles);
    if (isMergingIntoNonEmptyDir) {
      const lazyReferenceCoordinator = this._context.lazyReferenceCoordinator;
      for (const { sourceFile } of movingSourceFiles)
        lazyReferenceCoordinator.addDirtySourceFile(sourceFile);
      for (const existingFile of existingMergeDestFiles) {
        if (!existingFile.wasForgotten())
          lazyReferenceCoordinator.addDirtySourceFile(existingFile);
      }
    } else {
      this._context.lazyReferenceCoordinator.finalizeMovedSourceFiles(movingSourceFiles);
    }

    // mark as in the project last to ensure the previous ancestor dirs aren't marked in the project as well
    if (markInProject)
      this._markAsInProject();

    return this;
  }

  /**
   * Recreates the directory.
   * @remarks This will delete all the descendant source files and directories in memory and queue a delete & mkdir to the file system.
   */
  clear() {
    const path = this.getPath();
    this.#deleteDescendants();
    this._context.fileSystemWrapper.queueDirectoryDelete(path);
    this._context.fileSystemWrapper.queueMkdir(path);
  }

  /**
   * Asynchronously recreates the directory.
   * @remarks This will delete all the descendant source files and directories in memory and push a delete & mkdir to the file system.
   */
  async clearImmediately() {
    const path = this.getPath();
    this.#deleteDescendants();
    await this._context.fileSystemWrapper.clearDirectoryImmediately(path);
  }

  /**
   * Synchronously recreates the directory.
   * @remarks This will delete all the descendant source files and directories in memory and push a delete & mkdir to the file system.
   */
  clearImmediatelySync() {
    const path = this.getPath();
    this.#deleteDescendants();
    this._context.fileSystemWrapper.clearDirectoryImmediatelySync(path);
  }

  /**
   * Queues a deletion of the directory to the file system.
   *
   * The directory will be deleted when calling ast.save(). If you wish to delete the file immediately, then use deleteImmediately().
   */
  delete() {
    const path = this.getPath();
    this.#deleteDescendants();
    this._context.fileSystemWrapper.queueDirectoryDelete(path);
    this.forget();
  }

  /** @internal */
  #deleteDescendants() {
    for (const sourceFile of this.getSourceFiles())
      sourceFile.delete();
    for (const dir of this.getDirectories())
      dir.delete();
  }

  /**
   * Asyncronously deletes the directory and all its descendants from the file system.
   */
  async deleteImmediately() {
    const { fileSystemWrapper } = this._context;
    const path = this.getPath();
    this.forget();
    await fileSystemWrapper.deleteDirectoryImmediately(path);
  }

  /**
   * Synchronously deletes the directory and all its descendants from the file system.
   */
  deleteImmediatelySync() {
    const { fileSystemWrapper } = this._context;
    const path = this.getPath();
    this.forget();
    fileSystemWrapper.deleteDirectoryImmediatelySync(path);
  }

  /**
   * Forgets the directory and all its descendants from the Project.
   *
   * Note: Does not delete the directory from the file system.
   */
  forget() {
    if (this.wasForgotten())
      return;

    for (const sourceFile of this.getSourceFiles())
      sourceFile.forget();

    for (const dir of this.getDirectories())
      dir.forget();

    this._forgetOnlyThis();
  }

  /** @internal */
  _forgetOnlyThis() {
    if (this.wasForgotten())
      return;

    this._context.compilerFactory.removeDirectoryFromCache(this.getPath());
    this.#context = undefined;
  }

  /**
   * Asynchronously saves the directory and all the unsaved source files to the disk.
   */
  async save() {
    await this._context.fileSystemWrapper.saveForDirectory(this.getPath());
    const saveTasks: Promise<void>[] = [];
    for (const sourceFile of this._getDescendantSourceFilesIterator()) {
      if (!sourceFile.isSaved())
        saveTasks.push(sourceFile.save());
    }
    if (saveTasks.length > 0)
      await Promise.all(saveTasks);
  }

  /**
   * Synchronously saves the directory and all the unsaved source files to the disk.
   */
  saveSync() {
    this._context.fileSystemWrapper.saveForDirectorySync(this.getPath());
    for (const sourceFile of this._getDescendantSourceFilesIterator()) {
      if (!sourceFile.isSaved())
        sourceFile.saveSync();
    }
  }

  /**
   * Gets the relative path to the specified path.
   * @param fileOrDirPath - The file or directory path.
   */
  getRelativePathTo(fileOrDirPath: string): string;
  /**
   * Gets the relative path to another source file.
   * @param sourceFile - Source file.
   */
  getRelativePathTo(sourceFile: SourceFile): string;
  /**
   * Gets the relative path to another directory.
   * @param directory - Directory.
   */
  getRelativePathTo(directory: Directory): string;
  /** @internal */
  getRelativePathTo(sourceFileOrDir: SourceFile | Directory | string): string;
  getRelativePathTo(sourceFileDirOrPath: SourceFile | Directory | string) {
    const thisDirPath = this.getPath();
    const targetPath = sourceFileDirOrPath instanceof SourceFile
      ? sourceFileDirOrPath.getFilePath()
      : sourceFileDirOrPath instanceof Directory
      ? sourceFileDirOrPath.getPath()
      : this._context.fileSystemWrapper.getStandardizedAbsolutePath(sourceFileDirOrPath, thisDirPath);
    return FileUtils.getRelativePathTo(thisDirPath, targetPath);
  }

  /**
   * Gets the relative path to the specified file path as a module specifier.
   * @param filePath - File path.
   * @remarks To get to a directory, provide `path/to/directory/index.ts`.
   */
  getRelativePathAsModuleSpecifierTo(filePath: string): string;
  /**
   * Gets the relative path to the specified source file as a module specifier.
   * @param sourceFile - Source file.
   */
  getRelativePathAsModuleSpecifierTo(sourceFile: SourceFile): string;
  /**
   * Gets the relative path to the specified directory as a module specifier.
   * @param directory - Directory.
   */
  getRelativePathAsModuleSpecifierTo(directory: Directory): string;
  /** @internal */
  getRelativePathAsModuleSpecifierTo(sourceFileOrDir: SourceFile | Directory | string): string;
  getRelativePathAsModuleSpecifierTo(sourceFileDirOrFilePath: SourceFile | Directory | string) {
    const moduleResolution = this._context.program.getEmitModuleResolutionKind();
    const thisDirPath = this.getPath();
    const targetPath = sourceFileDirOrFilePath instanceof SourceFile
      ? getModuleSpecifierFilePath(thisDirPath, sourceFileDirOrFilePath.getFilePath(), moduleResolution)
      : sourceFileDirOrFilePath instanceof Directory
      ? getModuleSpecifierDirectoryPath(this, sourceFileDirOrFilePath, moduleResolution)
      : getModuleSpecifierFilePath(
        thisDirPath,
        this._context.fileSystemWrapper.getStandardizedAbsolutePath(sourceFileDirOrFilePath, thisDirPath),
        moduleResolution,
      );
    const moduleSpecifier = ModuleUtils.removeFileExtension(FileUtils.getRelativePathTo(thisDirPath, targetPath));
    return moduleSpecifier.startsWith("../") ? moduleSpecifier : "./" + moduleSpecifier;
  }

  /**
   * Resolves a module specifier relative to this directory using the project's module resolution settings.
   * @param moduleSpecifier - Module specifier to resolve (ex. `"./foo"`, `"express"`).
   * @param options - Optional resolution options.
   */
  resolveModuleSpecifier(moduleSpecifier: string, options?: ResolveModuleSpecifierOptions): SourceFile | undefined {
    return this._context.resolveModuleSpecifierFromDirectory(moduleSpecifier, this.getPath(), options);
  }

  /**
   * Resolves a module specifier relative to this directory using the project's module resolution settings,
   * or throws if it cannot be resolved.
   * @param moduleSpecifier - Module specifier to resolve (ex. `"./foo"`, `"express"`).
   * @param message - Optional error message.
   */
  resolveModuleSpecifierOrThrow(moduleSpecifier: string, message?: string | (() => string)): SourceFile;
  /**
   * Resolves a module specifier relative to this directory using the project's module resolution settings,
   * or throws if it cannot be resolved.
   * @param moduleSpecifier - Module specifier to resolve (ex. `"./foo"`, `"express"`).
   * @param options - Optional resolution options.
   * @param message - Optional error message.
   */
  resolveModuleSpecifierOrThrow(
    moduleSpecifier: string,
    options: ResolveModuleSpecifierOptions | undefined,
    message?: string | (() => string),
  ): SourceFile;
  resolveModuleSpecifierOrThrow(
    moduleSpecifier: string,
    optionsOrMessage?: ResolveModuleSpecifierOptions | string | (() => string),
    message?: string | (() => string),
  ): SourceFile {
    const parsed = ModuleUtils.parseResolveModuleSpecifierOrThrowArgs(optionsOrMessage, message);
    const sourceFile = this.resolveModuleSpecifier(moduleSpecifier, parsed.options);
    if (sourceFile != null)
      return sourceFile;
    throw new errors.InvalidOperationError(
      parsed.message == null
        ? `Could not resolve module specifier '${moduleSpecifier}' from '${this.getPath()}'.`
        : typeof parsed.message === "string"
        ? parsed.message
        : parsed.message(),
    );
  }

  /** Gets the project. */
  getProject(): Project {
    return this._context.project;
  }

  /**
   * Gets if the directory was forgotten.
   */
  wasForgotten() {
    return this.#context == null;
  }

  /** @internal */
  _isInProject() {
    return this._context.inProjectCoordinator.isDirectoryInProject(this);
  }

  /** @internal */
  _markAsInProject() {
    this._context.inProjectCoordinator.markDirectoryAsInProject(this);
  }

  /** @internal */
  _hasLoadedParent() {
    return this._context.compilerFactory.containsDirectoryAtPath(FileUtils.getDirPath(this.getPath()));
  }

  /** @internal */
  #throwIfDeletedOrRemoved() {
    if (this.wasForgotten())
      throw new errors.InvalidOperationError("Cannot use a directory that was deleted, removed, or overwritten.");
  }

  /** @internal */
  #getReferencesForCopy(sourceFile: SourceFile) {
    const literalReferences = sourceFile._getReferencesForCopyInternal();
    return literalReferences.filter(r => !this.isAncestorOf(r[1]));
  }

  /** @internal */
  #getReferencesForMove(sourceFile: SourceFile) {
    const { literalReferences, referencingLiterals } = sourceFile._getReferencesForMoveInternal();
    return {
      literalReferences: literalReferences.filter(r => !this.isAncestorOf(r[1])),
      // retain non-relative intra-directory references so path-mapped imports update and other non-relative imports refresh
      referencingLiterals: referencingLiterals.filter(l =>
        !this.isAncestorOf(l._sourceFile)
        || (!l.wasForgotten() && !ModuleUtils.isModuleSpecifierRelative(l.getLiteralText()))
      ),
    };
  }

  /** @internal */
  static #isAncestorOfDir(ancestor: Directory, descendant: Directory | SourceFile) {
    if (descendant instanceof SourceFile) {
      descendant = descendant.getDirectory();
      if (ancestor === descendant)
        return true;
    }

    if (ancestor.#depth >= descendant.#depth)
      return false;
    if (ancestor.#depth === 0)
      return true;

    const ancestorPath = ancestor.#path;
    const descendantPath = descendant.#path;
    const ancestorLen = ancestorPath.length;
    if (descendantPath.length <= ancestorLen)
      return false;
    if (ancestorPath.charCodeAt(ancestorLen - 1) !== SLASH_CHAR_CODE && descendantPath.charCodeAt(ancestorLen) !== SLASH_CHAR_CODE)
      return false;

    // more likely to be a mistake at the end, so search backwards
    for (let i = ancestorLen - 1; i >= 0; i--) {
      if (ancestorPath.charCodeAt(i) !== descendantPath.charCodeAt(i))
        return false;
    }

    return true;
  }
}

const SLASH_CHAR_CODE = "/".charCodeAt(0);

function resolveDirectoryGlob(dirPath: StandardizedFilePath, glob: string) {
  const isNegated = FileUtils.isNegatedGlob(glob);
  const pattern = isNegated ? glob.slice(1) : glob;
  const resolved = FileUtils.pathIsAbsolute(pattern)
    ? pattern
    : FileUtils.pathJoin(dirPath, pattern);
  return isNegated ? `!${resolved}` : resolved;
}

const node10IndexSuffixRegex = /\/index?(\.d\.ts|\.ts|\.js)$/i;

function getModuleSpecifierDirectoryPath(thisDirectory: Directory, dir: Directory, moduleResolution: ModuleResolutionKind) {
  switch (moduleResolution) {
    case ModuleResolutionKind.Node10:
      if (dir === thisDirectory)
        return FileUtils.pathJoin(dir.getPath(), "index.ts");
      return dir.getPath();
    case ModuleResolutionKind.Classic:
    case ModuleResolutionKind.Node16:
    case ModuleResolutionKind.NodeNext:
    case ModuleResolutionKind.Bundler:
      return FileUtils.pathJoin(dir.getPath(), "index.ts");
    default:
      return errors.throwNotImplementedForNeverValueError(moduleResolution);
  }
}

function getModuleSpecifierFilePath(thisDirPath: StandardizedFilePath, filePath: StandardizedFilePath, moduleResolution: ModuleResolutionKind) {
  switch (moduleResolution) {
    case ModuleResolutionKind.Node10:
      if (FileUtils.getDirPath(filePath) === thisDirPath)
        return filePath;
      return filePath.replace(node10IndexSuffixRegex, "") as StandardizedFilePath;
    case ModuleResolutionKind.Classic:
    case ModuleResolutionKind.Node16:
    case ModuleResolutionKind.NodeNext:
    case ModuleResolutionKind.Bundler:
      return filePath;
    default:
      return errors.throwNotImplementedForNeverValueError(moduleResolution);
  }
}

function getDirectoryCopyOptions(options: DirectoryCopyOptions | undefined): DirectoryCopyOptions {
  if (options == null)
    return { includeUntrackedFiles: true };
  return options.includeUntrackedFiles === undefined
    ? { ...options, includeUntrackedFiles: true }
    : { ...options };
}

// workaround for type checker not being able to inline this
function isStandardizedFilePath(filePath: any): filePath is StandardizedFilePath {
  return typeof filePath === "string";
}
