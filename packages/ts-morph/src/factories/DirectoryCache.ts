import { FileUtils, KeyValueCache, LocaleStringComparer, SortedKeyValueArray, StandardizedFilePath } from "@ts-morph/common";
import { SourceFile } from "../compiler";
import { Directory } from "../fileSystem/Directory";
import { ProjectContext } from "../ProjectContext";

/**
 * Cache for the directories.
 * @internal
 */
export class DirectoryCache {
  readonly #context: ProjectContext;
  readonly #directoriesByPath = new KeyValueCache<StandardizedFilePath, Directory>();
  readonly #sourceFilesByDirPath = new KeyValueCache<StandardizedFilePath, SortedKeyValueArray<string, SourceFile>>();
  readonly #directoriesByDirPath = new KeyValueCache<StandardizedFilePath, SortedKeyValueArray<string, Directory>>();
  readonly #orphanDirs = new KeyValueCache<StandardizedFilePath, Directory>();

  constructor(context: ProjectContext) {
    this.#context = context;
  }

  has(dirPath: StandardizedFilePath) {
    return this.#directoriesByPath.has(dirPath);
  }

  get(dirPath: StandardizedFilePath) {
    const dir = this.#directoriesByPath.get(dirPath);
    if (dir != null)
      return dir;

    for (const orphanDir of this.#orphanDirs.getValues()) {
      if (FileUtils.pathStartsWith(orphanDir.getPath(), dirPath))
        return this.createOrAddIfExists(dirPath);
    }
    return undefined;
  }

  getOrphans() {
    return this.#orphanDirs.getValues();
  }

  getAll() {
    return this.#directoriesByPath.getValuesAsArray();
  }

  *getAllByDepth() {
    const dirLevels = new Map<number, Directory[]>();
    let depth = Infinity;
    for (const orphanDir of this.getOrphans()) {
      const dirDepth = orphanDir._getDepth();
      if (dirDepth < depth)
        depth = dirDepth;
      let dirs = dirLevels.get(dirDepth);
      if (dirs == null) {
        dirs = [];
        dirLevels.set(dirDepth, dirs);
      }
      dirs.push(orphanDir);
    }

    while (dirLevels.size > 0) {
      const dirsAtDepth = dirLevels.get(depth);
      if (dirsAtDepth != null) {
        for (let i = 0; i < dirsAtDepth.length; i++) {
          const dir = dirsAtDepth[i];
          yield dir;
          const childDirs = this.#directoriesByDirPath.get(dir.getPath());
          if (childDirs != null) {
            for (const childDir of childDirs.entries()) {
              const childDepth = childDir._getDepth();
              /* istanbul ignore if */
              if (depth > childDepth)
                throw new Error(`For some reason a subdirectory had a lower depth than the parent directory: ${childDir.getPath()}`);
              let childLevelDirs = dirLevels.get(childDepth);
              if (childLevelDirs == null) {
                childLevelDirs = [];
                dirLevels.set(childDepth, childLevelDirs);
              }
              childLevelDirs.push(childDir);
            }
          }
        }
        dirLevels.delete(depth);
      }
      depth++;
    }
  }

  remove(dirPath: StandardizedFilePath) {
    this.#removeFromDirectoriesByDirPath(dirPath);
    this.#directoriesByPath.removeByKey(dirPath);
    this.#orphanDirs.removeByKey(dirPath);
  }

  getChildDirectoriesOfDirectory(dirPath: StandardizedFilePath): Generator<Directory, void, unknown> {
    const childDirs = this.#directoriesByDirPath.get(dirPath);
    return childDirs != null ? childDirs.entries() : emptyGenerator();
  }

  getChildSourceFilesOfDirectory(dirPath: StandardizedFilePath): Generator<SourceFile, void, unknown> {
    const sourceFiles = this.#sourceFilesByDirPath.get(dirPath);
    return sourceFiles != null ? sourceFiles.entries() : emptyGenerator();
  }

  addSourceFile(sourceFile: SourceFile) {
    const dirPath = sourceFile.getDirectoryPath();
    this.createOrAddIfExists(dirPath);
    let sourceFiles = this.#sourceFilesByDirPath.get(dirPath);
    if (sourceFiles == null) {
      sourceFiles = new SortedKeyValueArray<string, SourceFile>(getSourceFileBaseName, LocaleStringComparer.instance);
      this.#sourceFilesByDirPath.set(dirPath, sourceFiles);
    }
    sourceFiles.set(sourceFile);
  }

  removeSourceFile(filePath: StandardizedFilePath) {
    const dirPath = FileUtils.getDirPath(filePath);
    const sourceFiles = this.#sourceFilesByDirPath.get(dirPath);
    if (sourceFiles == null)
      return;
    sourceFiles.removeByKey(FileUtils.getBaseName(filePath));

    // clean up
    if (!sourceFiles.hasItems())
      this.#sourceFilesByDirPath.removeByKey(dirPath);
  }

  createOrAddIfExists(dirPath: StandardizedFilePath): Directory {
    const existing = this.#directoriesByPath.get(dirPath);
    if (existing != null)
      return existing;

    this.#fillParentsOfDirPath(dirPath);
    return this.#createDirectory(dirPath);
  }

  #createDirectory(path: StandardizedFilePath) {
    const newDirectory = new Directory(this.#context, path);
    this.addDirectory(newDirectory);
    return newDirectory;
  }

  addDirectory(directory: Directory) {
    const path = directory.getPath();
    const parentDirPath = FileUtils.getDirPath(path);
    const isRootDir = parentDirPath === path;

    // remove any orphans that have a loaded parent
    for (const orphanDir of this.#orphanDirs.getValues()) {
      const orphanDirPath = orphanDir.getPath();
      const orphanDirParentPath = FileUtils.getDirPath(orphanDirPath);
      const isOrphanRootDir = orphanDirParentPath === orphanDirPath;
      if (!isOrphanRootDir && orphanDirParentPath === path)
        this.#orphanDirs.removeByKey(orphanDirPath);
    }

    if (!isRootDir)
      this.#addToDirectoriesByDirPath(directory);

    if (!this.has(parentDirPath))
      this.#orphanDirs.set(path, directory);

    this.#directoriesByPath.set(path, directory);
    if (!this.#context.fileSystemWrapper.directoryExistsSync(path))
      this.#context.fileSystemWrapper.queueMkdir(path);

    for (const orphanDir of this.#orphanDirs.getValues()) {
      if (directory.isAncestorOf(orphanDir))
        this.#fillParentsOfDirPath(orphanDir.getPath());
    }
  }

  clear() {
    this.#directoriesByPath.clear();
    this.#sourceFilesByDirPath.clear();
    this.#directoriesByDirPath.clear();
    this.#orphanDirs.clear();
  }

  #addToDirectoriesByDirPath(directory: Directory) {
    const dirPath = directory.getPath();
    if (FileUtils.isRootDirPath(dirPath))
      return;
    const parentDirPath = FileUtils.getDirPath(dirPath);
    let directories = this.#directoriesByDirPath.get(parentDirPath);
    if (directories == null) {
      directories = new SortedKeyValueArray<string, Directory>(getDirectoryBaseName, LocaleStringComparer.instance);
      this.#directoriesByDirPath.set(parentDirPath, directories);
    }
    directories.set(directory);
  }

  #removeFromDirectoriesByDirPath(dirPath: StandardizedFilePath) {
    if (FileUtils.isRootDirPath(dirPath))
      return;
    const parentDirPath = FileUtils.getDirPath(dirPath);
    const directories = this.#directoriesByDirPath.get(parentDirPath);
    if (directories == null)
      return;
    directories.removeByKey(FileUtils.getBaseName(dirPath));

    // clean up
    if (!directories.hasItems())
      this.#directoriesByDirPath.removeByKey(parentDirPath);
  }

  #fillParentsOfDirPath(dirPath: StandardizedFilePath) {
    const passedDirPaths: StandardizedFilePath[] = [];
    let parentDir = FileUtils.getDirPath(dirPath);
    while (dirPath !== parentDir) {
      dirPath = parentDir;
      parentDir = FileUtils.getDirPath(dirPath);
      if (this.#directoriesByPath.has(dirPath)) {
        for (let i = passedDirPaths.length - 1; i >= 0; i--)
          this.#createDirectory(passedDirPaths[i]);
        break;
      }

      passedDirPaths.push(dirPath);
    }
  }
}

function getSourceFileBaseName(sourceFile: SourceFile) {
  return sourceFile.getBaseName();
}

function getDirectoryBaseName(directory: Directory) {
  return directory.getBaseName();
}

function* emptyGenerator<T>(): Generator<T, void, unknown> {
}
