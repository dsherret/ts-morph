import { FileUtils, LocaleStringComparer, SortedKeyValueArray, StandardizedFilePath } from "@ts-morph/common";
import { SourceFile } from "../compiler";
import { Directory } from "../fileSystem/Directory";
import { ProjectContext } from "../ProjectContext";

/**
 * Cache for the directories.
 * @internal
 */
export class DirectoryCache {
  readonly #context: ProjectContext;
  readonly #directoriesByPath = new Map<StandardizedFilePath, Directory>();
  readonly #sourceFilesByDirPath = new Map<StandardizedFilePath, SortedKeyValueArray<string, SourceFile>>();
  readonly #directoriesByDirPath = new Map<StandardizedFilePath, SortedKeyValueArray<string, Directory>>();
  readonly #orphanDirs = new Map<StandardizedFilePath, Directory>();
  #skippedMkdirDirs: Set<StandardizedFilePath> | undefined;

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

    for (const orphanDir of this.#orphanDirs.values()) {
      if (FileUtils.pathStartsWith(orphanDir.getPath(), dirPath))
        return this.createOrAddIfExists(dirPath, false);
    }
    return undefined;
  }

  getOrphans() {
    return this.#orphanDirs.values();
  }

  getAll() {
    return Array.from(this.#directoriesByPath.values());
  }

  *getAllByDepth() {
    if (this.#orphanDirs.size === 0)
      return;

    const dirLevels: (Directory[] | undefined)[] = [];
    let minDepth = Infinity;
    let maxDepth = -1;
    for (const orphanDir of this.#orphanDirs.values()) {
      const dirDepth = orphanDir._getDepth();
      if (dirDepth < minDepth)
        minDepth = dirDepth;
      if (dirDepth > maxDepth)
        maxDepth = dirDepth;
      let dirs = dirLevels[dirDepth];
      if (dirs == null) {
        dirs = [];
        dirLevels[dirDepth] = dirs;
      }
      dirs.push(orphanDir);
    }

    for (let depth = minDepth; depth <= maxDepth; depth++) {
      const dirsAtDepth = dirLevels[depth];
      if (dirsAtDepth == null)
        continue;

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
            if (childDepth > maxDepth)
              maxDepth = childDepth;
            let childLevelDirs = dirLevels[childDepth];
            if (childLevelDirs == null) {
              childLevelDirs = [];
              dirLevels[childDepth] = childLevelDirs;
            }
            childLevelDirs.push(childDir);
          }
        }
      }
      dirLevels[depth] = undefined;
    }
  }

  remove(dirPath: StandardizedFilePath) {
    this.#removeFromDirectoriesByDirPath(dirPath);
    this.#directoriesByPath.delete(dirPath);
    this.#orphanDirs.delete(dirPath);
    this.#skippedMkdirDirs?.delete(dirPath);
  }

  getChildDirectoriesOfDirectory(dirPath: StandardizedFilePath): Generator<Directory, void, unknown> {
    const childDirs = this.#directoriesByDirPath.get(dirPath);
    return childDirs != null ? childDirs.entries() : emptyGenerator();
  }

  getChildSourceFilesOfDirectory(dirPath: StandardizedFilePath): Generator<SourceFile, void, unknown> {
    const sourceFiles = this.#sourceFilesByDirPath.get(dirPath);
    return sourceFiles != null ? sourceFiles.entries() : emptyGenerator();
  }

  addSourceFile(sourceFile: SourceFile, queueMkdir = true) {
    const dirPath = sourceFile.getDirectoryPath();
    this.createOrAddIfExists(dirPath, queueMkdir);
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
      this.#sourceFilesByDirPath.delete(dirPath);
  }

  createOrAddIfExists(dirPath: StandardizedFilePath, queueMkdir = true): Directory {
    const existing = this.#directoriesByPath.get(dirPath);
    if (existing != null) {
      if (queueMkdir && this.#skippedMkdirDirs?.delete(dirPath) && !this.#context.fileSystemWrapper.directoryExistsSync(dirPath))
        this.#context.fileSystemWrapper.queueMkdir(dirPath);
      return existing;
    }

    this.#fillParentsOfDirPath(dirPath, queueMkdir);
    return this.#createDirectory(dirPath, queueMkdir);
  }

  #createDirectory(path: StandardizedFilePath, queueMkdir: boolean) {
    const newDirectory = new Directory(this.#context, path);
    this.addDirectory(newDirectory, queueMkdir);
    return newDirectory;
  }

  addDirectory(directory: Directory, queueMkdir = true) {
    const path = directory.getPath();
    const parentDirPath = FileUtils.getDirPath(path);
    const isRootDir = parentDirPath === path;

    // remove any orphans that have a loaded parent
    if (this.#orphanDirs.size > 0) {
      for (const orphanDir of this.#orphanDirs.values()) {
        const orphanDirPath = orphanDir.getPath();
        const orphanDirParentPath = FileUtils.getDirPath(orphanDirPath);
        const isOrphanRootDir = orphanDirParentPath === orphanDirPath;
        if (!isOrphanRootDir && orphanDirParentPath === path)
          this.#orphanDirs.delete(orphanDirPath);
      }
    }

    if (!isRootDir)
      this.#addToDirectoriesByDirPath(directory);

    if (!this.has(parentDirPath))
      this.#orphanDirs.set(path, directory);

    this.#directoriesByPath.set(path, directory);
    if (queueMkdir) {
      this.#skippedMkdirDirs?.delete(path);
      if (!this.#context.fileSystemWrapper.directoryExistsSync(path))
        this.#context.fileSystemWrapper.queueMkdir(path);
    } else {
      (this.#skippedMkdirDirs ??= new Set()).add(path);
    }

    for (const orphanDir of this.#orphanDirs.values()) {
      if (orphanDir !== directory && directory.isAncestorOf(orphanDir))
        this.#fillParentsOfDirPath(orphanDir.getPath(), false);
    }
  }

  clear() {
    this.#directoriesByPath.clear();
    this.#sourceFilesByDirPath.clear();
    this.#directoriesByDirPath.clear();
    this.#orphanDirs.clear();
    this.#skippedMkdirDirs?.clear();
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
      this.#directoriesByDirPath.delete(parentDirPath);
  }

  #fillParentsOfDirPath(dirPath: StandardizedFilePath, queueMkdir: boolean) {
    const passedDirPaths: StandardizedFilePath[] = [];
    let parentDir = FileUtils.getDirPath(dirPath);
    while (dirPath !== parentDir) {
      dirPath = parentDir;
      parentDir = FileUtils.getDirPath(dirPath);
      if (this.#directoriesByPath.has(dirPath)) {
        for (let i = passedDirPaths.length - 1; i >= 0; i--)
          this.#createDirectory(passedDirPaths[i], queueMkdir);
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
