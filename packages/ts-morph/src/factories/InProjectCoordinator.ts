import { EventContainer, FileUtils, isCompilerOwnedPath, StandardizedFilePath } from "@ts-morph/common";
import { SourceFile } from "../compiler";
import { Directory } from "../fileSystem";
import { CompilerFactory } from "./CompilerFactory";

/**
 * Holds information about whether source files or directories are in the project.
 *
 * todo: Move this to a different folder.
 */
export class InProjectCoordinator {
  readonly #compilerFactory: CompilerFactory;
  readonly #notInProjectFiles = new Set<SourceFile>();
  readonly #sourceFileMarkedInProjectEventContainer = new EventContainer<SourceFile>();

  constructor(compilerFactory: CompilerFactory) {
    compilerFactory.onSourceFileRemoved(sourceFile => {
      this.#notInProjectFiles.delete(sourceFile);
    });
    this.#compilerFactory = compilerFactory;
  }

  /**
   * Occurs when a cached not-in-project source file is marked as being in the project.
   * @param subscription - Subscription.
   * @param subscribe - Whether to subscribe or unsubscribe (default to true).
   */
  onSourceFileMarkedInProject(subscription: (sourceFile: SourceFile) => void, subscribe = true) {
    if (subscribe)
      this.#sourceFileMarkedInProjectEventContainer.subscribe(subscription);
    else
      this.#sourceFileMarkedInProjectEventContainer.unsubscribe(subscription);
  }

  /** Sets the source file as not being in the project. */
  setSourceFileNotInProject(sourceFile: SourceFile) {
    this.#notInProjectFiles.add(sourceFile);
    (sourceFile as any)._inProject = false;
  }

  /** Marks the specified source file being included in the project. */
  markSourceFileAsInProject(sourceFile: SourceFile) {
    if (this.isSourceFileInProject(sourceFile))
      return;

    this.#internalMarkSourceFileAsInProject(sourceFile);
    if (this.#notInProjectFiles.delete(sourceFile))
      this.#sourceFileMarkedInProjectEventContainer.fire(sourceFile);
  }

  /**
   * Marks source files not in a not-in-project node_modules folder or external library as being in the project.
   * @returns Source files that were marked as being in the project.
   */
  markSourceFilesAsInProjectForResolution() {
    const changedSourceFiles: SourceFile[] = [];
    const unchangedSourceFiles: SourceFile[] = [];
    if (this.#notInProjectFiles.size === 0)
      return { changedSourceFiles, unchangedSourceFiles };

    const notInProjectFiles = Array.from(this.#notInProjectFiles);
    for (let i = 0; i < notInProjectFiles.length; i++) {
      const sourceFile = notInProjectFiles[i];
      if (this.#shouldMarkInProject(sourceFile)) {
        this.#internalMarkSourceFileAsInProject(sourceFile);
        this.#notInProjectFiles.delete(sourceFile);
        changedSourceFiles.push(sourceFile);
      } else {
        unchangedSourceFiles.push(sourceFile);
      }
    }

    return { changedSourceFiles, unchangedSourceFiles };
  }

  /**
   * Caches external library status for not-in-project source files discovered by the program
   * before the program is reset.
   */
  memoizeExternalLibraryFiles() {
    for (const sourceFile of this.#notInProjectFiles) {
      if (!sourceFile.wasForgotten())
        sourceFile._memoizeIsFromExternalLibraryIfTrue();
    }
  }

  #internalMarkSourceFileAsInProject(sourceFile: SourceFile) {
    (sourceFile as any)._inProject = true;
    const filePath = sourceFile.getFilePath();
    if (!isCompilerOwnedPath(filePath))
      this.#compilerFactory.documentRegistry.addRootFile(filePath);
    this.markDirectoryAsInProject(sourceFile.getDirectory());
  }

  /** Checks if the specified source file is in the project. */
  isSourceFileInProject(sourceFile: SourceFile) {
    return (sourceFile as any)._inProject === true;
  }

  /** Sets the directory and files as not being in the project for testing. */
  setDirectoryAndFilesAsNotInProjectForTesting(directory: Directory) {
    for (const subDir of directory.getDirectories())
      this.setDirectoryAndFilesAsNotInProjectForTesting(subDir);

    for (const file of directory.getSourceFiles()) {
      delete (file as any)._inProject;
      this.#notInProjectFiles.add(file);
    }

    delete (directory as any)._inProject;
  }

  /** Marks the specified directory as being in the project. */
  markDirectoryAsInProject(directory: Directory) {
    if (this.isDirectoryInProject(directory))
      return;

    (directory as any)._inProject = true;
    let currentDirPath = directory.getPath();
    if (FileUtils.isRootDirPath(currentDirPath))
      return;

    let parentDir = this.#compilerFactory.getDirectoryFromCacheOnlyIfInCache(FileUtils.getDirPath(currentDirPath));
    if (parentDir == null || this.isDirectoryInProject(parentDir))
      return;

    const ancestorDirs: Directory[] = [parentDir];
    while (true) {
      currentDirPath = parentDir.getPath();
      if (FileUtils.isRootDirPath(currentDirPath))
        return;

      parentDir = this.#compilerFactory.getDirectoryFromCacheOnlyIfInCache(FileUtils.getDirPath(currentDirPath));
      if (parentDir == null)
        return;

      // only mark the ancestor directories as being in the project if the top one is in the project
      if (this.isDirectoryInProject(parentDir)) {
        for (let i = 0; i < ancestorDirs.length; i++)
          (ancestorDirs[i] as any)._inProject = true;
        return;
      }

      ancestorDirs.push(parentDir);
    }
  }

  /** Checks if the specified directory is in the project. */
  isDirectoryInProject(directory: Directory) {
    return (directory as any)._inProject === true;
  }

  /** Clears cached tracking state. */
  clear() {
    this.#notInProjectFiles.clear();
    this.#sourceFileMarkedInProjectEventContainer.clear();
  }

  #shouldMarkInProject(sourceFile: SourceFile) {
    // a lib file the compiler carries is not the user's file, and is in no
    // directory to mark
    const filePath = sourceFile.getFilePath();
    if (isCompilerOwnedPath(filePath))
      return false;

    const nodeModulesSearchName = "/node_modules/";
    // check if there's a node_modules directory (use the closest one)
    const index = filePath.toLowerCase().lastIndexOf(nodeModulesSearchName);
    if (index === -1)
      return !sourceFile.isFromExternalLibrary();

    // see if the node_modules directory is in the project
    const nodeModulesPath = filePath.substring(0, index + nodeModulesSearchName.length - 1) as StandardizedFilePath; // remove last slash
    const nodeModulesDir = this.#compilerFactory.getDirectoryFromCacheOnlyIfInCache(nodeModulesPath);
    if (nodeModulesDir != null && nodeModulesDir._isInProject())
      return true;

    // see if there's a directory between this and the node_modules directory that's in the project
    let directory: Directory | undefined = sourceFile.getDirectory();
    while (directory != null && directory.getPath() !== nodeModulesPath) {
      if (directory._isInProject())
        return true;

      directory = this.#compilerFactory.getDirectoryFromCacheOnlyIfInCache(FileUtils.getDirPath(directory.getPath()));
    }

    // otherwise, don't mark it as in the project
    return false;
  }
}
