import { SortedKeyValueArray } from "../collections";
import { LocaleStringComparer } from "../comparers";
import { errors } from "../errors";
import { getLibFiles, getLibFolderPath, libFolderInMemoryPath } from "../getLibFiles";
import { ArrayUtils } from "../utils";
import { FileSystemHost } from "./FileSystemHost";
import { FileUtils } from "./FileUtils";
import { StandardizedFilePath } from "./StandardizedFilePath";

type Operation = DeleteDirectoryOperation | DeleteFileOperation | MoveDirectoryOperation | MakeDirectoryOperation | CopyDirectoryOperation;
type MoveOrCopyOperation = MoveDirectoryOperation | CopyDirectoryOperation;
type MoveCopyOrDeleteOperation = MoveOrCopyOperation | DeleteDirectoryOperation;

interface OperationBase<T> {
  kind: T;
  index: number;
}

interface DeleteFileOperation extends OperationBase<"deleteFile"> {
  filePath: StandardizedFilePath;
}

interface MakeDirectoryOperation extends OperationBase<"mkdir"> {
  dir: Directory;
}

interface DeleteDirectoryOperation extends OperationBase<"deleteDir"> {
  dir: Directory;
}

interface MoveDirectoryOperation extends OperationBase<"move"> {
  oldDir: Directory;
  newDir: Directory;
}

interface CopyDirectoryOperation extends OperationBase<"copy"> {
  oldDir: Directory;
  newDir: Directory;
}

class Directory {
  readonly operations: Operation[] = [];
  readonly inboundOperations: (MoveDirectoryOperation | CopyDirectoryOperation)[] = [];
  #queuedDeleteFiles: Set<StandardizedFilePath> | undefined;

  #isDeleted = false;
  #wasEverDeleted = false;
  #parent: Directory | undefined;
  #childDirs: SortedKeyValueArray<StandardizedFilePath, Directory> | undefined;

  constructor(public readonly path: StandardizedFilePath) {
  }

  getExternalOperations() {
    const result: MoveCopyOrDeleteOperation[] = [];

    let ancestor = this.#parent;
    while (ancestor != null) {
      const ops = ancestor.operations;
      for (let i = 0; i < ops.length; i++) {
        const op = ops[i];
        if ((op.kind === "move" || op.kind === "copy") && (this.isDescendantOrEqual(op.oldDir) || this.isDescendantOrEqual(op.newDir)))
          result.push(op);
        else if (op.kind === "deleteDir" && this.isDescendantOrEqual(op.dir))
          result.push(op);
      }
      ancestor = ancestor.#parent;
    }

    this.#collectExternalDescendantOperations(this, result);
    return result;
  }

  isDescendantOrEqual(directory: Directory) {
    return this.isDescendant(directory) || this === directory;
  }

  isDescendant(directory: Directory) {
    return FileUtils.pathStartsWith(this.path, directory.path);
  }

  getIsDeleted() {
    return this.#isDeleted;
  }

  getWasEverDeleted() {
    let current: Directory | undefined = this;
    while (current != null) {
      if (current.#wasEverDeleted)
        return true;
      current = current.#parent;
    }
    return false;
  }

  setIsDeleted(isDeleted: boolean) {
    if (this.#isDeleted === isDeleted)
      return;

    if (isDeleted) {
      this.#wasEverDeleted = true;
      if (this.#childDirs != null) {
        for (const child of this.#childDirs.entries())
          child.setIsDeleted(true);
      }
    } else {
      if (this.#parent != null)
        this.#parent.setIsDeleted(false);
    }

    this.#isDeleted = isDeleted;
  }

  getParent() {
    return this.#parent;
  }

  setParent(parent: Directory) {
    if (this.#parent != null)
      throw new errors.InvalidOperationError("For some reason, a parent was being set when the directory already had a parent. Please open an issue.");

    this.#parent = parent;
    if (parent.#childDirs == null)
      parent.#childDirs = new SortedKeyValueArray<StandardizedFilePath, Directory>(getDirectoryPath, LocaleStringComparer.instance);
    parent.#childDirs.set(this);
    if (parent.#isDeleted && !this.#isDeleted)
      parent.setIsDeleted(false);
  }

  removeParent() {
    const parent = this.#parent;
    if (parent == null)
      return;

    parent.#childDirs?.removeByValue(this);
    this.#parent = undefined;
  }

  addChildrenEntriesToMap(uniqueDirPaths: Map<StandardizedFilePath, DirEntry>) {
    if (this.#childDirs == null)
      return;
    for (const childDir of this.#childDirs.entries()) {
      if (!childDir.getIsDeleted()) {
        uniqueDirPaths.set(childDir.path, {
          path: childDir.path,
          isDirectory: true,
          isFile: false,
          isSymlink: false,
        });
      }
    }
  }

  forEachSelfAndDescendant(action: (dir: Directory) => void) {
    action(this);
    if (this.#childDirs != null) {
      for (const child of this.#childDirs.entries())
        child.forEachSelfAndDescendant(action);
    }
  }

  queueFileDelete(operation: DeleteFileOperation) {
    this.operations.push(operation);
    if (this.#queuedDeleteFiles == null)
      this.#queuedDeleteFiles = new Set();
    this.#queuedDeleteFiles.add(operation.filePath);
  }

  isFileQueuedForDelete(filePath: StandardizedFilePath) {
    return this.#queuedDeleteFiles != null && this.#queuedDeleteFiles.has(filePath);
  }

  dequeueFileDelete(filePath: StandardizedFilePath) {
    if (this.#queuedDeleteFiles == null || !this.#queuedDeleteFiles.delete(filePath))
      return;
    const ops = this.operations;
    let writeIndex = 0;
    for (let i = 0; i < ops.length; i++) {
      const op = ops[i];
      if (!(op.kind === "deleteFile" && op.filePath === filePath))
        ops[writeIndex++] = op;
    }
    ops.length = writeIndex;
  }

  dequeueDirDelete(dirPath: StandardizedFilePath) {
    const ops = this.operations;
    let writeIndex = 0;
    for (let i = 0; i < ops.length; i++) {
      const op = ops[i];
      if (!(op.kind === "deleteDir" && op.dir.path === dirPath))
        ops[writeIndex++] = op;
    }
    ops.length = writeIndex;
  }

  dequeueMkdir(dirPath: StandardizedFilePath) {
    const ops = this.operations;
    let writeIndex = 0;
    for (let i = 0; i < ops.length; i++) {
      const op = ops[i];
      if (!(op.kind === "mkdir" && op.dir.path === dirPath))
        ops[writeIndex++] = op;
    }
    ops.length = writeIndex;
  }

  isRootDir() {
    return FileUtils.isRootDirPath(this.path);
  }

  #collectExternalDescendantOperations(rootDir: Directory, result: MoveCopyOrDeleteOperation[]) {
    const ops = this.operations;
    for (let i = 0; i < ops.length; i++) {
      const op = ops[i];
      if (
        (op.kind === "move" || op.kind === "copy")
        && !(op.oldDir.isDescendantOrEqual(rootDir) && op.newDir.isDescendantOrEqual(rootDir))
      ) {
        result.push(op);
      }
    }

    if (this.#childDirs != null) {
      for (const child of this.#childDirs.entries())
        child.#collectExternalDescendantOperations(rootDir, result);
    }
  }
}

function getDirectoryPath(dir: Directory) {
  return dir.path;
}

export interface DirEntry {
  path: StandardizedFilePath;
  isFile: boolean;
  isDirectory: boolean;
  isSymlink: boolean;
}

export interface TransactionalFileSystemOptions {
  fileSystem: FileSystemHost;
  skipLoadingLibFiles: boolean | undefined;
  libFolderPath: string | undefined;
}

/**
 * FileSystemHost wrapper that allows transactionally queuing operations to the file system.
 */
export class TransactionalFileSystem {
  readonly #directories = new Map<StandardizedFilePath, Directory>();
  readonly #pathCasingMaintainer: PathCasingMaintainer;
  readonly #fileSystem: FileSystemHost;
  readonly #libFileMap: ReadonlyMap<StandardizedFilePath, string> | undefined;
  #hasQueuedDeletions = false;

  /**
   * Constructor.
   * @param fileSystem - File system host to commit the operations to.
   */
  constructor(options: TransactionalFileSystemOptions) {
    this.#fileSystem = options.fileSystem;
    this.#pathCasingMaintainer = new PathCasingMaintainer(options.fileSystem);

    if (!options.skipLoadingLibFiles && options.libFolderPath == null) {
      // add the lib files into the map for use later
      const standardizedLibFolderPath = this.getStandardizedAbsolutePath(getLibFolderPath(options));
      if (this.#pathCasingMaintainer.isCaseSensitive() && standardizedLibFolderPath === libFolderInMemoryPath)
        this.#libFileMap = getDefaultLibFileMap();
      else {
        const libFolderPrefix = standardizedLibFolderPath.endsWith("/") ? standardizedLibFolderPath : standardizedLibFolderPath + "/";
        const libFileMap = new Map<StandardizedFilePath, string>();
        const libFiles = getLibFiles();
        for (let i = 0; i < libFiles.length; i++) {
          const libFile = libFiles[i];
          libFileMap.set(
            this.#pathCasingMaintainer.getPath((libFolderPrefix + libFile.fileName) as StandardizedFilePath),
            libFile.text,
          );
        }
        this.#libFileMap = libFileMap;
      }
    }
  }

  queueFileDelete(filePath: StandardizedFilePath) {
    this.#throwIfLibFile(filePath);
    const parentDir = this.#getOrCreateParentDirectory(filePath);
    parentDir.queueFileDelete({
      kind: "deleteFile",
      index: this.#getNextOperationIndex(),
      filePath,
    });
    this.#hasQueuedDeletions = true;
    this.#pathCasingMaintainer.removePath(filePath);
  }

  removeFileDelete(filePath: StandardizedFilePath) {
    if (!this.#hasQueuedDeletions)
      return;
    this.#getDirectoryIfExists(FileUtils.getDirPath(filePath))?.dequeueFileDelete(filePath);
  }

  queueMkdir(dirPath: StandardizedFilePath) {
    const dir = this.#getOrCreateDirectory(dirPath);
    dir.setIsDeleted(false);
    const parentDir = this.#getOrCreateParentDirectory(dirPath);
    parentDir.operations.push({
      kind: "mkdir",
      index: this.#getNextOperationIndex(),
      dir,
    });
  }

  queueDirectoryDelete(dirPath: StandardizedFilePath) {
    const dir = this.#getOrCreateDirectory(dirPath);
    dir.setIsDeleted(true);
    this.#hasQueuedDeletions = true;
    const parentDir = this.#getOrCreateParentDirectory(dirPath);
    parentDir.operations.push({
      kind: "deleteDir",
      index: this.#getNextOperationIndex(),
      dir,
    });
    this.#pathCasingMaintainer.removePath(dirPath);
  }

  queueMoveDirectory(srcPath: StandardizedFilePath, destPath: StandardizedFilePath) {
    // todo: tests for the root directory
    const parentDir = this.#getOrCreateParentDirectory(srcPath);
    const moveDir = this.#getOrCreateDirectory(srcPath);
    const destinationDir = this.#getOrCreateDirectory(destPath);

    const moveOperation: MoveDirectoryOperation = {
      kind: "move",
      index: this.#getNextOperationIndex(),
      oldDir: moveDir,
      newDir: destinationDir,
    };
    parentDir.operations.push(moveOperation);
    (destinationDir.getParent() || destinationDir).inboundOperations.push(moveOperation);
    moveDir.setIsDeleted(true);
    this.#hasQueuedDeletions = true;
    this.#pathCasingMaintainer.removePath(srcPath);
  }

  queueCopyDirectory(srcPath: StandardizedFilePath, destPath: StandardizedFilePath) {
    const parentDir = this.#getOrCreateParentDirectory(srcPath);
    const copyDir = this.#getOrCreateDirectory(srcPath);
    const destinationDir = this.#getOrCreateDirectory(destPath);

    const copyOperation: CopyDirectoryOperation = {
      kind: "copy",
      index: this.#getNextOperationIndex(),
      oldDir: copyDir,
      newDir: destinationDir,
    };
    parentDir.operations.push(copyOperation);
    (destinationDir.getParent() || destinationDir).inboundOperations.push(copyOperation);
  }

  async flush() {
    const operations = this.#getAndClearOperations();
    for (const operation of operations)
      await this.#executeOperation(operation);
  }

  flushSync() {
    for (const operation of this.#getAndClearOperations())
      this.#executeOperationSync(operation);
  }

  async saveForDirectory(dirPath: StandardizedFilePath) {
    const dir = this.#getOrCreateDirectory(dirPath);
    this.#throwIfHasExternalOperations(dir, "save directory");
    const operations = this.#getAndClearOperationsForDir(dir);

    // await after the state is set
    await this.#ensureDirectoryExists(dir);
    for (const operation of operations)
      await this.#executeOperation(operation);
  }

  saveForDirectorySync(dirPath: StandardizedFilePath) {
    const dir = this.#getOrCreateDirectory(dirPath);
    this.#throwIfHasExternalOperations(dir, "save directory");

    this.#ensureDirectoryExistsSync(dir);

    for (const operation of this.#getAndClearOperationsForDir(dir))
      this.#executeOperationSync(operation);
  }

  #getAndClearOperationsForDir(dir: Directory) {
    const operations: Operation[] = [];
    let childDir = dir;
    let parentDir = dir.getParent();
    while (parentDir != null) {
      const parentOps = parentDir.operations;
      let writeIndex = 0;
      for (let i = 0; i < parentOps.length; i++) {
        const op = parentOps[i];
        if (op.kind === "mkdir" && op.dir === childDir)
          operations.push(op);
        else
          parentOps[writeIndex++] = op;
      }
      parentOps.length = writeIndex;
      childDir = parentDir;
      parentDir = parentDir.getParent();
    }

    dir.forEachSelfAndDescendant(currentDir => {
      if (currentDir.operations.length > 0)
        operations.push(...currentDir.operations);
    });
    ArrayUtils.sortByProperty(operations, getOperationIndex);
    this.#removeDirAndSubDirs(dir);
    return operations;
  }

  async #executeOperation(operation: Operation) {
    switch (operation.kind) {
      case "deleteDir":
        await this.#deleteSuppressNotFound(operation.dir.path);
        break;
      case "deleteFile":
        await this.#deleteSuppressNotFound(operation.filePath);
        break;
      case "move":
        await this.#fileSystem.move(operation.oldDir.path, operation.newDir.path);
        break;
      case "copy":
        await this.#fileSystem.copy(operation.oldDir.path, operation.newDir.path);
        break;
      case "mkdir":
        await this.#fileSystem.mkdir(operation.dir.path);
        break;
      default:
        errors.throwNotImplementedForNeverValueError(operation);
    }
  }

  #executeOperationSync(operation: Operation) {
    switch (operation.kind) {
      case "deleteDir":
        this.#deleteSuppressNotFoundSync(operation.dir.path);
        break;
      case "deleteFile":
        this.#deleteSuppressNotFoundSync(operation.filePath);
        break;
      case "move":
        this.#fileSystem.moveSync(operation.oldDir.path, operation.newDir.path);
        break;
      case "copy":
        this.#fileSystem.copySync(operation.oldDir.path, operation.newDir.path);
        break;
      case "mkdir":
        this.#fileSystem.mkdirSync(operation.dir.path);
        break;
      default:
        errors.throwNotImplementedForNeverValueError(operation);
    }
  }

  #getAndClearOperations() {
    const operations: Operation[] = [];
    for (const dir of this.#directories.values()) {
      if (dir.operations.length > 0)
        operations.push(...dir.operations);
    }
    ArrayUtils.sortByProperty(operations, getOperationIndex);
    this.#directories.clear();
    this.#hasQueuedDeletions = false;
    return operations;
  }

  async moveFileImmediately(oldFilePath: StandardizedFilePath, newFilePath: StandardizedFilePath, fileText: string) {
    this.#throwIfLibFile(newFilePath);
    this.#throwIfHasExternalOperations(this.#getOrCreateParentDirectory(oldFilePath), "move file");
    this.#throwIfHasExternalOperations(this.#getOrCreateParentDirectory(newFilePath), "move file");

    await this.writeFile(newFilePath, fileText);
    await this.deleteFileImmediately(oldFilePath);
  }

  moveFileImmediatelySync(oldFilePath: StandardizedFilePath, newFilePath: StandardizedFilePath, fileText: string) {
    this.#throwIfLibFile(newFilePath);
    this.#throwIfHasExternalOperations(this.#getOrCreateParentDirectory(oldFilePath), "move file");
    this.#throwIfHasExternalOperations(this.#getOrCreateParentDirectory(newFilePath), "move file");

    this.writeFileSync(newFilePath, fileText);
    this.deleteFileImmediatelySync(oldFilePath);
  }

  async deleteFileImmediately(filePath: StandardizedFilePath) {
    this.#throwIfLibFile(filePath);
    const dir = this.#getOrCreateParentDirectory(filePath);

    this.#throwIfHasExternalOperations(dir, "delete file");
    dir.dequeueFileDelete(filePath);
    this.#pathCasingMaintainer.removePath(filePath);

    try {
      await this.#deleteSuppressNotFound(filePath);
    } catch (err) {
      this.queueFileDelete(filePath);
      throw err;
    }
  }

  deleteFileImmediatelySync(filePath: StandardizedFilePath) {
    this.#throwIfLibFile(filePath);
    const dir = this.#getOrCreateParentDirectory(filePath);

    this.#throwIfHasExternalOperations(dir, "delete file");
    dir.dequeueFileDelete(filePath);
    this.#pathCasingMaintainer.removePath(filePath);

    try {
      this.#deleteSuppressNotFoundSync(filePath);
    } catch (err) {
      this.queueFileDelete(filePath);
      throw err;
    }
  }

  async copyDirectoryImmediately(srcDirPath: StandardizedFilePath, destDirPath: StandardizedFilePath) {
    const srcDir = this.#getOrCreateDirectory(srcDirPath);
    const destDir = this.#getOrCreateDirectory(destDirPath);

    this.#throwIfHasExternalOperations(srcDir, "copy directory");
    this.#throwIfHasExternalOperations(destDir, "copy directory");

    const saveTask = Promise.all([this.saveForDirectory(srcDirPath), this.saveForDirectory(destDirPath)]);
    this.#removeDirAndSubDirs(srcDir);

    // await after the state is set
    await saveTask;
    await this.#fileSystem.copy(srcDirPath, destDirPath);
  }

  copyDirectoryImmediatelySync(srcDirPath: StandardizedFilePath, destDirPath: StandardizedFilePath) {
    const srcDir = this.#getOrCreateDirectory(srcDirPath);
    const destDir = this.#getOrCreateDirectory(destDirPath);

    this.#throwIfHasExternalOperations(srcDir, "copy directory");
    this.#throwIfHasExternalOperations(destDir, "copy directory");

    this.saveForDirectorySync(srcDirPath);
    this.saveForDirectorySync(destDirPath);
    this.#removeDirAndSubDirs(srcDir);

    this.#fileSystem.copySync(srcDirPath, destDirPath);
  }

  async moveDirectoryImmediately(srcDirPath: StandardizedFilePath, destDirPath: StandardizedFilePath) {
    const srcDir = this.#getOrCreateDirectory(srcDirPath);
    const destDir = this.#getOrCreateDirectory(destDirPath);

    this.#throwIfHasExternalOperations(srcDir, "move directory");
    this.#throwIfHasExternalOperations(destDir, "move directory");

    const saveTask = Promise.all([this.saveForDirectory(srcDirPath), this.saveForDirectory(destDirPath)]);
    this.#removeDirAndSubDirs(srcDir);
    this.#pathCasingMaintainer.removePath(srcDirPath);

    // await after the state is set
    await saveTask;
    await this.#fileSystem.move(srcDirPath, destDirPath);
  }

  moveDirectoryImmediatelySync(srcDirPath: StandardizedFilePath, destDirPath: StandardizedFilePath) {
    const srcDir = this.#getOrCreateDirectory(srcDirPath);
    const destDir = this.#getOrCreateDirectory(destDirPath);

    this.#throwIfHasExternalOperations(srcDir, "move directory");
    this.#throwIfHasExternalOperations(destDir, "move directory");

    this.saveForDirectorySync(srcDirPath);
    this.saveForDirectorySync(destDirPath);
    this.#removeDirAndSubDirs(srcDir);
    this.#pathCasingMaintainer.removePath(srcDirPath);

    this.#fileSystem.moveSync(srcDirPath, destDirPath);
  }

  async deleteDirectoryImmediately(dirPath: StandardizedFilePath) {
    const dir = this.#getOrCreateDirectory(dirPath);

    this.#throwIfHasExternalOperations(dir, "delete");
    this.#removeDirAndSubDirs(dir);
    this.#pathCasingMaintainer.removePath(dirPath);

    try {
      await this.#deleteSuppressNotFound(dirPath);
    } catch (err) {
      this.#addBackDirAndSubDirs(dir);
      this.queueDirectoryDelete(dirPath);
    }
  }

  /** Recreates a directory on the underlying file system asynchronously. */
  async clearDirectoryImmediately(dirPath: StandardizedFilePath) {
    await this.deleteDirectoryImmediately(dirPath);
    this.#getOrCreateDirectory(dirPath).setIsDeleted(false);
    await this.#fileSystem.mkdir(dirPath);
  }

  /** Recreates a directory on the underlying file system synchronously. */
  clearDirectoryImmediatelySync(dirPath: StandardizedFilePath) {
    this.deleteDirectoryImmediatelySync(dirPath);
    this.#getOrCreateDirectory(dirPath).setIsDeleted(false);
    this.#fileSystem.mkdirSync(dirPath);
  }

  deleteDirectoryImmediatelySync(dirPath: StandardizedFilePath) {
    const dir = this.#getOrCreateDirectory(dirPath);

    this.#throwIfHasExternalOperations(dir, "delete");
    this.#removeDirAndSubDirs(dir);
    this.#pathCasingMaintainer.removePath(dirPath);

    try {
      this.#deleteSuppressNotFoundSync(dirPath);
    } catch (err) {
      this.#addBackDirAndSubDirs(dir);
      this.queueDirectoryDelete(dirPath);
    }
  }

  async #deleteSuppressNotFound(path: StandardizedFilePath) {
    this.#throwIfLibFile(path);
    try {
      await this.#fileSystem.delete(path);
    } catch (err) {
      if (!FileUtils.isNotExistsError(err))
        throw err;
    }
  }

  #deleteSuppressNotFoundSync(path: StandardizedFilePath) {
    this.#throwIfLibFile(path);
    try {
      this.#fileSystem.deleteSync(path);
    } catch (err) {
      if (!FileUtils.isNotExistsError(err))
        throw err;
    }
  }

  fileExists(filePath: StandardizedFilePath) {
    if (this.#libFileExists(filePath))
      return true;
    if (this.#fileDeletedInMemory(filePath))
      return false;
    return this.#fileSystem.fileExists(filePath);
  }

  fileExistsSync(filePath: StandardizedFilePath) {
    if (this.#libFileExists(filePath))
      return true;
    if (this.#fileDeletedInMemory(filePath))
      return false;
    return this.#fileSystem.fileExistsSync(filePath);
  }

  #fileDeletedInMemory(filePath: StandardizedFilePath) {
    if (!this.#hasQueuedDeletions)
      return false;
    if (this.#isPathQueuedForDeletion(filePath))
      return true;
    const nearestDir = this.#getNearestTrackedDirectory(FileUtils.getDirPath(filePath));
    return nearestDir != null && nearestDir.getWasEverDeleted();
  }

  directoryExistsSync(dirPath: StandardizedFilePath) {
    if (this.#hasQueuedDeletions) {
      if (this.#isPathQueuedForDeletion(dirPath))
        return false;
      if (this.#isPathDirectoryInQueueThatExists(dirPath))
        return true;
      const nearestDir = this.#getNearestTrackedDirectory(dirPath);
      if (nearestDir != null && nearestDir.getWasEverDeleted())
        return false;
    } else if (this.#directories.has(dirPath)) {
      return true;
    }
    return this.#fileSystem.directoryExistsSync(dirPath);
  }

  readFileIfExistsSync(filePath: StandardizedFilePath, encoding: string | undefined) {
    if (this.#fileDeletedInMemory(filePath))
      return undefined;
    try {
      return this.readFileSync(filePath, encoding);
    } catch (err) {
      if (err instanceof errors.FileNotFoundError)
        return undefined;
      else
        throw err;
    }
  }

  readFileSync(filePath: StandardizedFilePath, encoding: string | undefined) {
    const libFileText = this.#readLibFile(filePath);
    if (libFileText != null)
      return libFileText;

    this.#verifyCanReadFile(filePath);
    return this.#fileSystem.readFileSync(filePath, encoding);
  }

  readFileIfExists(filePath: StandardizedFilePath, encoding: string | undefined) {
    if (this.#fileDeletedInMemory(filePath))
      return Promise.resolve(undefined);
    return this.readFile(filePath, encoding)
      .catch(err => {
        if (err instanceof errors.FileNotFoundError)
          return Promise.resolve(undefined);
        else
          return Promise.reject(err);
      });
  }

  readFile(filePath: StandardizedFilePath, encoding: string | undefined) {
    const libFileText = this.#readLibFile(filePath);
    if (libFileText != null)
      return Promise.resolve(libFileText);

    this.#verifyCanReadFile(filePath);
    return this.#fileSystem.readFile(filePath, encoding);
  }

  #verifyCanReadFile(filePath: StandardizedFilePath) {
    if (!this.#hasQueuedDeletions)
      return;
    if (this.#isPathQueuedForDeletion(filePath))
      throw new errors.InvalidOperationError(`Cannot read file at ${filePath} when it is queued for deletion.`);
    if (this.#getNearestTrackedDirectory(FileUtils.getDirPath(filePath))?.getWasEverDeleted())
      throw new errors.InvalidOperationError(`Cannot read file at ${filePath} because one of its ancestor directories was once deleted or moved.`);
  }

  readDirSync(dirPath: StandardizedFilePath): DirEntry[] {
    const nearestDir = this.#getNearestTrackedDirectory(dirPath);
    if (nearestDir != null) {
      if (nearestDir.getIsDeleted())
        throw new errors.InvalidOperationError(`Cannot read directory at ${dirPath} when it is queued for deletion.`);
      if (nearestDir.getWasEverDeleted())
        throw new errors.InvalidOperationError(`Cannot read directory at ${dirPath} because one of its ancestor directories was once deleted or moved.`);
    }

    const isTrackedDir = nearestDir != null && nearestDir.path === dirPath;
    const uniqueDirPaths = new Map<StandardizedFilePath, DirEntry>();
    if (isTrackedDir)
      nearestDir.addChildrenEntriesToMap(uniqueDirPaths);
    try {
      for (const runtimeDirEntry of this.#fileSystem.readDirSync(dirPath)) {
        const standardizedChildDirOrFilePath = this.getStandardizedAbsolutePath(runtimeDirEntry.name);
        if (!this.#isPathQueuedForDeletion(standardizedChildDirOrFilePath)) {
          uniqueDirPaths.set(standardizedChildDirOrFilePath, {
            path: standardizedChildDirOrFilePath,
            isDirectory: runtimeDirEntry.isDirectory,
            isFile: runtimeDirEntry.isFile,
            isSymlink: runtimeDirEntry.isSymlink,
          });
        }
      }
    } catch (err) {
      // a tracked directory may exist only in memory before flushing to the underlying file system
      if (!isTrackedDir || !FileUtils.isNotExistsError(err))
        throw err;
    }
    return ArrayUtils.sortByProperty(Array.from(uniqueDirPaths.values()), getDirEntryPath);
  }

  async glob(patterns: ReadonlyArray<string>) {
    const filePaths = await this.#fileSystem.glob(patterns);
    const result: StandardizedFilePath[] = [];
    for (let i = 0; i < filePaths.length; i++) {
      const standardizedFilePath = this.getStandardizedAbsolutePath(filePaths[i]);
      if (!this.#isPathQueuedForDeletion(standardizedFilePath))
        result.push(standardizedFilePath);
    }
    return result;
  }

  *globSync(patterns: ReadonlyArray<string>) {
    const filePaths = this.#fileSystem.globSync(patterns);
    for (const filePath of filePaths) {
      const standardizedFilePath = this.getStandardizedAbsolutePath(filePath);
      if (!this.#isPathQueuedForDeletion(standardizedFilePath))
        yield standardizedFilePath;
    }
  }

  getFileSystem() {
    return this.#fileSystem;
  }

  getCurrentDirectory() {
    return this.getStandardizedAbsolutePath(this.#fileSystem.getCurrentDirectory());
  }

  getDirectories(dirPath: StandardizedFilePath) {
    const entries = this.readDirSync(dirPath);
    const result: StandardizedFilePath[] = [];
    for (let i = 0; i < entries.length; i++) {
      if (entries[i].isDirectory)
        result.push(entries[i].path);
    }
    return result;
  }

  realpathSync(path: StandardizedFilePath) {
    if (this.#libFileExists(path))
      return path;

    // The TypeScript compiler does a try catch in ts.sys.realpathSync, so do that here too.
    // (See issue #827 for more details)
    try {
      return this.getStandardizedAbsolutePath(this.#fileSystem.realpathSync(path));
    } catch {
      return path;
    }
  }

  getStandardizedAbsolutePath(fileOrDirPath: string, relativeBase?: string): StandardizedFilePath {
    const standardizedFileOrDirPath = FileUtils.getStandardizedAbsolutePath(this.#fileSystem, fileOrDirPath, relativeBase);
    return this.#pathCasingMaintainer.getPath(standardizedFileOrDirPath);
  }

  readFileOrNotExists(filePath: StandardizedFilePath, encoding: string) {
    const libFileText = this.#readLibFile(filePath);
    if (libFileText != null)
      return Promise.resolve(libFileText);
    if (this.#fileDeletedInMemory(filePath))
      return false;
    return FileUtils.readFileOrNotExists(this.#fileSystem, filePath, encoding);
  }

  readFileOrNotExistsSync(filePath: StandardizedFilePath, encoding: string) {
    const libFileText = this.#readLibFile(filePath);
    if (libFileText != null)
      return libFileText;
    if (this.#fileDeletedInMemory(filePath))
      return false;
    return FileUtils.readFileOrNotExistsSync(this.#fileSystem, filePath, encoding);
  }

  async writeFile(filePath: StandardizedFilePath, fileText: string) {
    this.#throwIfLibFile(filePath);
    const parentDir = this.#getOrCreateParentDirectory(filePath);
    this.#throwIfHasExternalOperations(parentDir, "write file");
    parentDir.dequeueFileDelete(filePath);
    await this.#ensureDirectoryExists(parentDir);
    await this.#fileSystem.writeFile(filePath, fileText);
  }

  writeFileSync(filePath: StandardizedFilePath, fileText: string) {
    this.#throwIfLibFile(filePath);
    const parentDir = this.#getOrCreateParentDirectory(filePath);
    this.#throwIfHasExternalOperations(parentDir, "write file");
    parentDir.dequeueFileDelete(filePath);
    this.#ensureDirectoryExistsSync(parentDir);
    this.#fileSystem.writeFileSync(filePath, fileText);
  }

  #isPathDirectoryInQueueThatExists(path: StandardizedFilePath) {
    const pathDir = this.#getDirectoryIfExists(path);
    return pathDir == null ? false : !pathDir.getIsDeleted();
  }

  #isPathQueuedForDeletion(path: StandardizedFilePath) {
    if (!this.#hasQueuedDeletions)
      return false;
    // check if the provided path is a dir and if it's deleted
    const pathDir = this.#getDirectoryIfExists(path);
    if (pathDir != null)
      return pathDir.getIsDeleted();

    // check if the provided path is a file or if an ancestor is deleted
    const parentDirPath = FileUtils.getDirPath(path);
    const nearestDir = this.#getNearestTrackedDirectory(parentDirPath);
    if (nearestDir == null)
      return false;
    return (nearestDir.path === parentDirPath && nearestDir.isFileQueuedForDelete(path)) || nearestDir.getIsDeleted();
  }

  #removeDirAndSubDirs(dir: Directory) {
    const originalParent = dir.getParent();
    dir.removeParent();
    dir.forEachSelfAndDescendant(dirToRemove => {
      this.#directories.delete(dirToRemove.path);
    });
    if (originalParent != null) {
      originalParent.dequeueDirDelete(dir.path);
      originalParent.dequeueMkdir(dir.path);
    }
  }

  #addBackDirAndSubDirs(dir: Directory) {
    dir.forEachSelfAndDescendant(dirToAdd => {
      this.#directories.set(dirToAdd.path, dirToAdd);
    });
    if (!dir.isRootDir())
      dir.setParent(this.#getOrCreateParentDirectory(dir.path));
  }

  #operationIndex = 0;

  #getNextOperationIndex() {
    return this.#operationIndex++;
  }

  #getOrCreateParentDirectory(filePath: StandardizedFilePath) {
    return this.#getOrCreateDirectory(FileUtils.getDirPath(filePath));
  }

  #getNearestTrackedDirectory(dirPath: StandardizedFilePath) {
    while (true) {
      const dir = this.#getDirectoryIfExists(dirPath);
      if (dir != null)
        return dir;
      if (FileUtils.isRootDirPath(dirPath))
        return undefined;
      const parentDirPath = FileUtils.getDirPath(dirPath);
      if (parentDirPath === dirPath)
        return undefined;
      dirPath = parentDirPath;
    }
  }

  #getDirectoryIfExists(dirPath: StandardizedFilePath) {
    return this.#directories.get(dirPath);
  }

  #getOrCreateDirectory(dirPath: StandardizedFilePath) {
    let dir = this.#directories.get(dirPath);
    if (dir != null)
      return dir;

    dir = new Directory(dirPath);
    this.#directories.set(dirPath, dir);
    let currentDirPath = dirPath;
    let currentDir = dir;

    while (!FileUtils.isRootDirPath(currentDirPath)) {
      const nextDirPath = FileUtils.getDirPath(currentDirPath);
      let nextDir = this.#directories.get(nextDirPath);
      const hadNextDir = nextDir != null;
      if (nextDir == null) {
        nextDir = new Directory(nextDirPath);
        this.#directories.set(nextDirPath, nextDir);
      }

      currentDir.setParent(nextDir);

      if (hadNextDir)
        return dir;

      currentDir = nextDir;
      currentDirPath = nextDirPath;
    }

    return dir;
  }

  #throwIfHasExternalOperations(dir: Directory, commandName: string) {
    const operations = dir.getExternalOperations();
    if (operations.length === 0)
      return;

    throw new errors.InvalidOperationError(getErrorText());

    function getErrorText() {
      let hasCopy = false;
      let errorText = `Cannot execute immediate operation '${commandName}' because of the following external operations:\n`;
      for (const operation of operations) {
        if (operation.kind === "move")
          errorText += `\n* Move: ${operation.oldDir.path} --> ${operation.newDir.path}`;
        else if (operation.kind === "copy") {
          errorText += `\n* Copy: ${operation.oldDir.path} --> ${operation.newDir.path}`;
          hasCopy = true;
        } else if (operation.kind === "deleteDir")
          errorText += `\n* Delete: ${operation.dir.path}`;
        else {
          const expectNever: never = operation;
          errorText += `\n* Unknown operation: Please report this as a bug.`;
        }
      }

      if (hasCopy)
        errorText += "\n\nNote: Copy operations can be removed from external operations by setting `includeUntrackedFiles` to `false` when copying.";

      return errorText;
    }
  }

  async #ensureDirectoryExists(dir: Directory) {
    if (dir.isRootDir())
      return;

    this.#removeMkDirOperationsForDir(dir);
    await this.#fileSystem.mkdir(dir.path);
  }

  #ensureDirectoryExistsSync(dir: Directory) {
    if (dir.isRootDir())
      return;

    this.#removeMkDirOperationsForDir(dir);
    this.#fileSystem.mkdirSync(dir.path);
  }

  #removeMkDirOperationsForDir(dir: Directory) {
    let currentDir = dir;
    let parentDir = dir.getParent();
    while (parentDir != null) {
      const ops = parentDir.operations;
      let writeIndex = 0;
      for (let i = 0; i < ops.length; i++) {
        const op = ops[i];
        if (!(op.kind === "mkdir" && op.dir === currentDir))
          ops[writeIndex++] = op;
      }
      ops.length = writeIndex;
      currentDir = parentDir;
      parentDir = parentDir.getParent();
    }
  }

  #libFileExists(filePath: StandardizedFilePath) {
    return this.#libFileMap != null && this.#libFileMap.has(filePath);
  }

  #readLibFile(filePath: StandardizedFilePath) {
    if (this.#libFileMap != null)
      return this.#libFileMap.get(filePath);
    else
      return undefined;
  }

  #throwIfLibFile(filePath: StandardizedFilePath) {
    if (this.#libFileExists(filePath))
      throw new errors.InvalidOperationError(`This operation is not permitted on an in memory lib folder file.`);
  }
}

function getOperationIndex(operation: Operation) {
  return operation.index;
}

function getDirEntryPath(entry: DirEntry) {
  return entry.path;
}

let defaultLibFileMap: ReadonlyMap<StandardizedFilePath, string> | undefined;

function getDefaultLibFileMap() {
  if (defaultLibFileMap == null) {
    const map = new Map<StandardizedFilePath, string>();
    const prefix = libFolderInMemoryPath + "/";
    const libFiles = getLibFiles();
    for (let i = 0; i < libFiles.length; i++) {
      const libFile = libFiles[i];
      map.set((prefix + libFile.fileName) as StandardizedFilePath, libFile.text);
    }
    defaultLibFileMap = map;
  }
  return defaultLibFileMap;
}

/** Maintains the file or dir path casing by using the first file path found for case insensistive file systems. */
class PathCasingMaintainer {
  readonly #caseInsensitiveMappings: Map<StandardizedFilePath, StandardizedFilePath> | undefined;

  constructor(fileSystem: FileSystemHost) {
    if (fileSystem.isCaseSensitive != null && !fileSystem.isCaseSensitive())
      this.#caseInsensitiveMappings = new Map();
  }

  isCaseSensitive() {
    return this.#caseInsensitiveMappings == null;
  }

  getPath(fileOrDirPath: StandardizedFilePath) {
    if (this.#caseInsensitiveMappings == null)
      return fileOrDirPath;

    const key = fileOrDirPath.toLowerCase() as StandardizedFilePath;
    let path = this.#caseInsensitiveMappings.get(key);
    if (path == null) {
      path = fileOrDirPath;
      this.#caseInsensitiveMappings.set(key, path);
    }

    return path;
  }

  removePath(dirPath: StandardizedFilePath) {
    if (this.#caseInsensitiveMappings == null)
      return;

    this.#caseInsensitiveMappings.delete(dirPath.toLowerCase() as StandardizedFilePath);
  }
}
