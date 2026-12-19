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
    const nodeModulesSearchName = "/node_modules/";
    const compilerFactory = this.#compilerFactory;
    const changedSourceFiles: SourceFile[] = [];
    const unchangedSourceFiles: SourceFile[] = [];

    for (const sourceFile of [...this.#notInProjectFiles.values()]) {
      if (shouldMarkInProject(sourceFile)) {
        this.#internalMarkSourceFileAsInProject(sourceFile);
        this.#notInProjectFiles.delete(sourceFile);
        changedSourceFiles.push(sourceFile);
      } else {
        unchangedSourceFiles.push(sourceFile);
      }
    }

    return { changedSourceFiles, unchangedSourceFiles };

    function shouldMarkInProject(sourceFile: SourceFile) {
      // a lib file the compiler carries is not the user's file, and is in no
      // directory to mark
      if (isCompilerOwnedPath(sourceFile.getFilePath()))
        return false;

      // check if there's a node_modules directory (use the closest one)
      const filePath = sourceFile.getFilePath();
      const index = filePath.toLowerCase().lastIndexOf(nodeModulesSearchName);
      if (index === -1)
        return !sourceFile.isFromExternalLibrary();

      // see if the node_modules directory is in the project
      const nodeModulesPath = filePath.substring(0, index + nodeModulesSearchName.length - 1) as StandardizedFilePath; // remove last slash
      const nodeModulesDir = compilerFactory.getDirectoryFromCacheOnlyIfInCache(nodeModulesPath);
      if (nodeModulesDir != null && nodeModulesDir._isInProject())
        return true;

      // see if there's a directory between this and the node_modules directory that's in the project
      let directory: Directory | undefined = sourceFile.getDirectory();
      while (directory != null && directory.getPath() !== nodeModulesPath) {
        if (directory._isInProject())
          return true;

        directory = compilerFactory.getDirectoryFromCacheOnlyIfInCache(FileUtils.getDirPath(directory.getPath()));
      }

      // otherwise, don't mark it as in the project
      return false;
    }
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

    const inProjectCoordinator = this;
    const compilerFactory = this.#compilerFactory;
    (directory as any)._inProject = true;
    markAncestorDirs(directory);

    function markAncestorDirs(dir: Directory) {
      const ancestorDirs = Array.from(getAncestorsUpToOneInProject(dir));

      // only mark the ancestor directories as being in the project if the top one is in the project
      const topAncestor = ancestorDirs[ancestorDirs.length - 1];
      if (topAncestor == null || !inProjectCoordinator.isDirectoryInProject(topAncestor))
        return;

      for (const ancestorDir of ancestorDirs)
        (ancestorDir as any)._inProject = true;
    }

    function* getAncestorsUpToOneInProject(dir: Directory): IterableIterator<Directory> {
      if (FileUtils.isRootDirPath(dir.getPath()))
        return;
      const parentDirPath = FileUtils.getDirPath(dir.getPath());
      const parentDir = compilerFactory.getDirectoryFromCacheOnlyIfInCache(parentDirPath);
      if (parentDir == null)
        return;

      yield parentDir;

      if (!inProjectCoordinator.isDirectoryInProject(parentDir))
        yield* getAncestorsUpToOneInProject(parentDir);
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
}
