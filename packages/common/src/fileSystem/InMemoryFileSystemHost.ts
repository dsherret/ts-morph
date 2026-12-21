import { errors } from "../errors";
import { RuntimeDirEntry } from "../runtimes";
import { FileSystemHost } from "./FileSystemHost";
import { FileUtils } from "./FileUtils";
import { matchGlobs } from "./matchGlobs";
import { StandardizedFilePath } from "./StandardizedFilePath";

interface VirtualDirectory {
  path: StandardizedFilePath;
  files: Map<StandardizedFilePath, string>;
}

/** An implementation of a file system that exists in memory only. */
export class InMemoryFileSystemHost implements FileSystemHost {
  readonly #directories = new Map<StandardizedFilePath, VirtualDirectory>();
  readonly #rootDir: VirtualDirectory;

  /**
   * Constructor.
   */
  constructor() {
    this.#rootDir = this.#getOrCreateDir("/" as StandardizedFilePath);
  }

  /** @inheritdoc */
  isCaseSensitive() {
    return true;
  }

  /** @inheritdoc */
  delete(path: string) {
    try {
      this.deleteSync(path);
      return Promise.resolve();
    } catch (err) {
      return Promise.reject(err);
    }
  }

  /** @inheritdoc */
  deleteSync(path: string) {
    const standardizedPath = FileUtils.getStandardizedAbsolutePath(this, path);
    if (this.#directories.has(standardizedPath)) {
      // remove descendant dirs
      for (const dirPath of this.#directories.keys()) {
        if (FileUtils.pathStartsWith(dirPath, standardizedPath))
          this.#directories.delete(dirPath);
      }
      // remove this dir
      this.#directories.delete(standardizedPath);
      return;
    }

    const parentDir = this.#directories.get(FileUtils.getDirPath(standardizedPath));
    if (parentDir == null || !parentDir.files.has(standardizedPath))
      throw new errors.FileNotFoundError(standardizedPath);
    parentDir.files.delete(standardizedPath);
  }

  /** @inheritdoc */
  readDirSync(dirPath: string): RuntimeDirEntry[] {
    const standardizedDirPath = FileUtils.getStandardizedAbsolutePath(this, dirPath);
    const dir = this.#directories.get(standardizedDirPath);
    if (dir == null)
      throw new errors.DirectoryNotFoundError(standardizedDirPath);

    const result: RuntimeDirEntry[] = [];
    for (const path of this.#directories.keys()) {
      const parentDir = FileUtils.getDirPath(path);
      if (parentDir === standardizedDirPath && parentDir !== path) {
        result.push({
          name: path,
          isDirectory: true,
          isFile: false,
          isSymlink: false,
        });
      }
    }
    for (const name of dir.files.keys()) {
      result.push({
        name,
        isDirectory: false,
        isFile: true,
        isSymlink: false,
      });
    }
    return result;
  }

  /** @inheritdoc */
  readFile(filePath: string, encoding = "utf-8") {
    try {
      return Promise.resolve(this.readFileSync(filePath, encoding));
    } catch (err) {
      return Promise.reject(err);
    }
  }

  /** @inheritdoc */
  readFileSync(filePath: string, encoding = "utf-8") {
    const standardizedFilePath = FileUtils.getStandardizedAbsolutePath(this, filePath);
    const parentDir = this.#directories.get(FileUtils.getDirPath(standardizedFilePath));
    if (parentDir == null)
      throw new errors.FileNotFoundError(standardizedFilePath);

    const fileText = parentDir.files.get(standardizedFilePath);
    if (fileText === undefined)
      throw new errors.FileNotFoundError(standardizedFilePath);
    return fileText;
  }

  /** @inheritdoc */
  writeFile(filePath: string, fileText: string) {
    this.writeFileSync(filePath, fileText);
    return Promise.resolve();
  }

  /** @inheritdoc */
  writeFileSync(filePath: string, fileText: string) {
    this.#writeFileSync(filePath, fileText);
  }

  #writeFileSync(filePath: string, fileText: string) {
    // private method to avoid calling a method in the constructor that could be overwritten (virtual method)
    const standardizedFilePath = FileUtils.getStandardizedAbsolutePath(this, filePath);
    const dirPath = FileUtils.getDirPath(standardizedFilePath);
    this.#getOrCreateDir(dirPath).files.set(standardizedFilePath, fileText);
  }

  /** @inheritdoc */
  mkdir(dirPath: string) {
    this.mkdirSync(dirPath);
    return Promise.resolve();
  }

  /** @inheritdoc */
  mkdirSync(dirPath: string) {
    this.#getOrCreateDir(FileUtils.getStandardizedAbsolutePath(this, dirPath));
  }

  /** @inheritdoc */
  move(srcPath: string, destPath: string) {
    this.moveSync(srcPath, destPath);
    return Promise.resolve();
  }

  /** @inheritdoc */
  moveSync(srcPath: string, destPath: string) {
    const standardizedSrcPath = FileUtils.getStandardizedAbsolutePath(this, srcPath);
    const standardizedDestPath = FileUtils.getStandardizedAbsolutePath(this, destPath);

    if (this.fileExistsSync(standardizedSrcPath)) {
      const fileText = this.readFileSync(standardizedSrcPath);
      this.deleteSync(standardizedSrcPath);
      this.writeFileSync(standardizedDestPath, fileText);
    } else if (this.#directories.has(standardizedSrcPath)) {
      this.#moveDirInternal(standardizedSrcPath, standardizedDestPath);

      // move descendant dirs
      for (const dirPath of this.#directories.keys()) {
        if (FileUtils.pathStartsWith(dirPath, standardizedSrcPath)) {
          const relativePath = FileUtils.getRelativePathTo(standardizedSrcPath, dirPath);
          this.#moveDirInternal(dirPath, FileUtils.pathJoin(standardizedDestPath, relativePath) as StandardizedFilePath);
        }
      }
    } else {
      throw new errors.PathNotFoundError(standardizedSrcPath);
    }
  }

  /** @inheritdoc */
  copy(srcPath: string, destPath: string) {
    this.copySync(srcPath, destPath);
    return Promise.resolve();
  }

  /** @inheritdoc */
  copySync(srcPath: string, destPath: string) {
    const standardizedSrcPath = FileUtils.getStandardizedAbsolutePath(this, srcPath);
    const standardizedDestPath = FileUtils.getStandardizedAbsolutePath(this, destPath);

    if (this.fileExistsSync(standardizedSrcPath))
      this.writeFileSync(standardizedDestPath, this.readFileSync(standardizedSrcPath));
    else if (this.#directories.has(standardizedSrcPath)) {
      this.#copyDirInternal(standardizedSrcPath, standardizedDestPath);

      // copy descendant dirs
      for (const dirPath of this.#directories.keys()) {
        if (FileUtils.pathStartsWith(dirPath, standardizedSrcPath)) {
          const relativePath = FileUtils.getRelativePathTo(standardizedSrcPath, dirPath);
          this.#copyDirInternal(dirPath, FileUtils.pathJoin(standardizedDestPath, relativePath) as StandardizedFilePath);
        }
      }
    } else {
      throw new errors.PathNotFoundError(standardizedSrcPath);
    }
  }

  #moveDirInternal(from: StandardizedFilePath, to: StandardizedFilePath) {
    this.#copyDirInternal(from, to);
    this.#directories.delete(from);
  }

  #copyDirInternal(from: StandardizedFilePath, to: StandardizedFilePath) {
    const dir = this.#directories.get(from)!;
    const newDir = this.#getOrCreateDir(to);

    for (const [filePath, text] of dir.files.entries()) {
      const toDir = FileUtils.pathJoin(to, FileUtils.getBaseName(filePath)) as StandardizedFilePath;
      newDir.files.set(toDir, text);
    }
  }

  /** @inheritdoc */
  fileExists(filePath: string) {
    return Promise.resolve<boolean>(this.fileExistsSync(filePath));
  }

  /** @inheritdoc */
  fileExistsSync(filePath: string) {
    if (this.#directories.size === 1 && this.#rootDir.files.size === 0)
      return false;
    const standardizedFilePath = FileUtils.getStandardizedAbsolutePath(this, filePath);
    const dirPath = FileUtils.getDirPath(standardizedFilePath);
    const dir = this.#directories.get(dirPath);
    if (dir == null)
      return false;

    return dir.files.has(standardizedFilePath);
  }

  /** @inheritdoc */
  directoryExists(dirPath: string) {
    return Promise.resolve<boolean>(this.directoryExistsSync(dirPath));
  }

  /** @inheritdoc */
  directoryExistsSync(dirPath: string): boolean {
    return this.#directories.has(FileUtils.getStandardizedAbsolutePath(this, dirPath));
  }

  /** @inheritdoc */
  realpathSync(path: string) {
    return path;
  }

  /** @inheritdoc */
  getCurrentDirectory() {
    return "/";
  }

  /** @inheritdoc */
  glob(patterns: ReadonlyArray<string>): Promise<string[]> {
    try {
      return Promise.resolve(this.globSync(patterns));
    } catch (err) {
      return Promise.reject(err);
    }
  }

  /** @inheritdoc */
  globSync(patterns: ReadonlyArray<string>): string[] {
    const allFilePaths: string[] = [];
    for (const dir of this.#directories.values()) {
      for (const filePath of dir.files.keys())
        allFilePaths.push(filePath);
    }
    return matchGlobs(allFilePaths, patterns, this.getCurrentDirectory());
  }

  #getOrCreateDir(dirPath: StandardizedFilePath) {
    let dir = this.#directories.get(dirPath);

    if (dir == null) {
      dir = { path: dirPath, files: new Map<StandardizedFilePath, string>() };
      this.#directories.set(dirPath, dir);
      const parentDirPath = FileUtils.getDirPath(dirPath);
      if (parentDirPath !== dirPath)
        this.#getOrCreateDir(parentDirPath);
    }

    return dir;
  }
}
