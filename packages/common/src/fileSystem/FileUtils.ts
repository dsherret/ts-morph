import { runtime } from "../runtimes";
import { ArrayUtils, StringUtils } from "../utils";
import { CharCodes } from "../utils/CharCodes";
import { FileSystemHost } from "./FileSystemHost";
import { StandardizedFilePath } from "./StandardizedFilePath";
import { TransactionalFileSystem } from "./TransactionalFileSystem";

const isWindowsRootDirRegex = /^[a-z]+:[\\\/]$/i;
const path = runtime.path;
const LOWER_A = "a".charCodeAt(0);
const LOWER_D = "d".charCodeAt(0);
const LOWER_J = "j".charCodeAt(0);
const LOWER_M = "m".charCodeAt(0);
const LOWER_P = "p".charCodeAt(0);
const LOWER_S = "s".charCodeAt(0);
const LOWER_T = "t".charCodeAt(0);

/** Utilities for working with files. */
export class FileUtils {
  /** @internal */
  static #standardizeSlashesRegex = /\\/g;
  /** @internal */
  static #trimSlashStartRegex = /^\//;
  /** @internal */
  static #trimSlashEndRegex = /\/$/;

  static readonly ENOENT = "ENOENT";

  private constructor() {
  }

  /**
   * Gets if the error is a file not found or directory not found error.
   * @param err - Error to check.
   */
  static isNotExistsError(err: any) {
    return err != null && err.code === FileUtils.ENOENT
      // deno
      || err != null && err?.constructor?.name === "NotFound";
  }

  /**
   * Joins the paths.
   * @param paths - Paths to join.
   */
  static pathJoin<T extends string>(basePath: T, ...paths: string[]): T {
    if (FileUtils.pathIsAbsolute(basePath)) {
      // ensure nothing like /path/../otherPath happens by doing a path.normalize here
      return FileUtils.standardizeSlashes(path.normalize(path.join(basePath, ...paths))) as T;
    }
    return FileUtils.standardizeSlashes(path.join(basePath, ...paths)) as T;
  }

  /**
   * Gets if the path is absolute.
   * @param fileOrDirPath - File or directory path.
   */
  static pathIsAbsolute(fileOrDirPath: string) {
    return isAbsolutePath(fileOrDirPath);
  }

  /**
   * Gets the standardized absolute path.
   * @param fileSystem - File system.
   * @param fileOrDirPath - Path to standardize.
   * @param relativeBase - Base path to be relative from.
   */
  static getStandardizedAbsolutePath(fileSystem: FileSystemHost, fileOrDirPath: string, relativeBase?: string): StandardizedFilePath {
    if (isNormalizedPosixAbsolutePath(fileOrDirPath))
      return fileOrDirPath as StandardizedFilePath;
    let absolutePath: string;
    if (isAbsolutePath(fileOrDirPath))
      absolutePath = fileOrDirPath;
    else if (!fileOrDirPath.startsWith("./") && relativeBase != null)
      absolutePath = path.join(relativeBase, fileOrDirPath);
    else
      absolutePath = path.join(fileSystem.getCurrentDirectory(), fileOrDirPath);

    return FileUtils.standardizeSlashes(path.normalize(absolutePath)) as StandardizedFilePath;
  }

  /**
   * Gets the directory path.
   * @param fileOrDirPath - Path to get the directory name from.
   */
  static getDirPath<T extends string>(fileOrDirPath: T): T {
    fileOrDirPath = FileUtils.standardizeSlashes(fileOrDirPath);

    const lastIndexOfSlash = fileOrDirPath.lastIndexOf("/");
    if (lastIndexOfSlash === -1)
      return "." as T;
    if (lastIndexOfSlash === 0)
      return "/" as T;
    if (fileOrDirPath.charCodeAt(lastIndexOfSlash - 1) === CharCodes.COLON) {
      const candidate = fileOrDirPath.substring(0, lastIndexOfSlash + 1);
      if (FileUtils.isRootDirPath(candidate))
        return candidate as T;
    }

    return fileOrDirPath.substring(0, lastIndexOfSlash) as T;
  }

  /**
   * Gets the last portion of the path.
   * @param fileOrDirPath - Path to get the base name from.
   */
  static getBaseName(fileOrDirPath: StandardizedFilePath) {
    const lastIndexOfSlash = fileOrDirPath.lastIndexOf("/");
    // when -1 this will be 0
    return fileOrDirPath.substring(lastIndexOfSlash + 1);
  }

  /**
   * Gets the extension of the file name.
   * @param fileOrDirPath - Path to get the extension from.
   */
  static getExtension(fileOrDirPath: StandardizedFilePath) {
    const baseStart = fileOrDirPath.lastIndexOf("/") + 1;
    const lastDotIndex = fileOrDirPath.lastIndexOf(".");
    if (lastDotIndex <= baseStart) // for files like .gitignore, need to include 0
      return ""; // same behaviour as node
    const extLen = fileOrDirPath.length - lastDotIndex;
    if (extLen === 3 && lastDotIndex - baseStart >= 2) {
      if (
        (fileOrDirPath.charCodeAt(lastDotIndex + 1) | 32) === LOWER_T
        && (fileOrDirPath.charCodeAt(lastDotIndex + 2) | 32) === LOWER_S
        && fileOrDirPath.charCodeAt(lastDotIndex - 2) === CharCodes.DOT
        && (fileOrDirPath.charCodeAt(lastDotIndex - 1) | 32) === LOWER_D
      ) {
        return fileOrDirPath.substring(lastDotIndex - 2);
      }
    } else if (extLen === 4 && lastDotIndex - baseStart >= 3) {
      if (
        (fileOrDirPath.charCodeAt(lastDotIndex + 1) | 32) === LOWER_M
        && (fileOrDirPath.charCodeAt(lastDotIndex + 2) | 32) === LOWER_A
        && (fileOrDirPath.charCodeAt(lastDotIndex + 3) | 32) === LOWER_P
        && fileOrDirPath.charCodeAt(lastDotIndex - 3) === CharCodes.DOT
        && (fileOrDirPath.charCodeAt(lastDotIndex - 2) | 32) === LOWER_J
        && (fileOrDirPath.charCodeAt(lastDotIndex - 1) | 32) === LOWER_S
      ) {
        return fileOrDirPath.substring(lastDotIndex - 3);
      }
    }
    return fileOrDirPath.substring(lastDotIndex);
  }

  /**
   * Changes all back slashes to forward slashes.
   * @param fileOrDirPath - Path.
   */
  static standardizeSlashes<T extends string>(fileOrDirPath: T): T {
    let result: string = fileOrDirPath;
    if (result.indexOf("\\") !== -1)
      result = result.replace(this.#standardizeSlashesRegex, "/");
    // remove the last slash
    if (result.length > 1 && result.charCodeAt(result.length - 1) === CharCodes.SLASH && !FileUtils.isRootDirPath(result))
      result = result.substring(0, result.length - 1);
    return result as T;
  }

  /**
   * Checks if a path ends with a specified search path.
   * @param fileOrDirPath - Path.
   * @param endsWithPath - Ends with path.
   */
  static pathEndsWith(fileOrDirPath: string | undefined, endsWithPath: string | undefined) {
    const pathStr = fileOrDirPath || "";
    const endsStr = endsWithPath || "";

    if (hasSimpleForwardSlashes(pathStr) && hasSimpleForwardSlashes(endsStr)) {
      const pStart = pathStr.charCodeAt(0) === CharCodes.SLASH ? 1 : 0;
      const pEnd = pathStr.length > pStart && pathStr.charCodeAt(pathStr.length - 1) === CharCodes.SLASH ? pathStr.length - 1 : pathStr.length;
      const eStart = endsStr.charCodeAt(0) === CharCodes.SLASH ? 1 : 0;
      const eEnd = endsStr.length > eStart && endsStr.charCodeAt(endsStr.length - 1) === CharCodes.SLASH ? endsStr.length - 1 : endsStr.length;
      const pLen = pEnd - pStart;
      const eLen = eEnd - eStart;

      if (eLen === 0)
        return pLen === 0;
      if (eLen > pLen)
        return false;

      const offset = pEnd - eLen;
      if (offset > pStart && pathStr.charCodeAt(offset - 1) !== CharCodes.SLASH)
        return false;

      for (let i = eLen - 1; i >= 0; i--) {
        if (pathStr.charCodeAt(offset + i) !== endsStr.charCodeAt(eStart + i))
          return false;
      }
      return true;
    }

    const pathItems = FileUtils.#splitPathBySlashes(fileOrDirPath);
    const endsWithItems = FileUtils.#splitPathBySlashes(endsWithPath);

    if (endsWithItems.length > pathItems.length)
      return false;

    for (let i = 0; i < endsWithItems.length; i++) {
      if (endsWithItems[endsWithItems.length - i - 1] !== pathItems[pathItems.length - i - 1])
        return false;
    }

    return endsWithItems.length > 0;
  }

  /**
   * Checks if a path starts with a specified search path.
   * @param fileOrDirPath - Path.
   * @param startsWithPath - Starts with path.
   */
  static pathStartsWith(fileOrDirPath: string | undefined, startsWithPath: string | undefined) {
    const isFileOrDirPathEmpty = typeof fileOrDirPath !== "string"
      || fileOrDirPath.length === 0
      || (StringUtils.isWhitespaceCharCode(fileOrDirPath.charCodeAt(0)) && StringUtils.isWhitespace(fileOrDirPath));
    const isStartsWithPathEmpty = typeof startsWithPath !== "string"
      || startsWithPath.length === 0
      || (StringUtils.isWhitespaceCharCode(startsWithPath.charCodeAt(0)) && StringUtils.isWhitespace(startsWithPath));

    if (isFileOrDirPathEmpty && isStartsWithPathEmpty)
      return true;

    if (isStartsWithPathEmpty)
      return false;

    const pathStr = fileOrDirPath || "";
    const startsStr = startsWithPath!;

    if (hasSimpleForwardSlashes(pathStr) && hasSimpleForwardSlashes(startsStr)) {
      const sStart = startsStr.charCodeAt(0) === CharCodes.SLASH ? 1 : 0;
      const sEnd = startsStr.length > sStart && startsStr.charCodeAt(startsStr.length - 1) === CharCodes.SLASH ? startsStr.length - 1 : startsStr.length;
      const sLen = sEnd - sStart;
      // return true for the root directory
      if (sLen === 0)
        return true;

      const pStart = pathStr.charCodeAt(0) === CharCodes.SLASH ? 1 : 0;
      const pEnd = pathStr.length > pStart && pathStr.charCodeAt(pathStr.length - 1) === CharCodes.SLASH ? pathStr.length - 1 : pathStr.length;
      const pLen = pEnd - pStart;

      if (sLen > pLen)
        return false;
      if (sLen < pLen && pathStr.charCodeAt(pStart + sLen) !== CharCodes.SLASH)
        return false;

      // compare from the end so paths sharing a long common directory prefix mismatch immediately
      for (let i = sLen - 1; i >= 0; i--) {
        if (pathStr.charCodeAt(pStart + i) !== startsStr.charCodeAt(sStart + i))
          return false;
      }
      return true;
    }

    const pathItems = FileUtils.#splitPathBySlashes(fileOrDirPath);
    const startsWithItems = FileUtils.#splitPathBySlashes(startsWithPath);

    if (startsWithItems.length > pathItems.length)
      return false;

    // return true for the root directory
    if (startsWithItems.length === 1 && startsWithItems[0].length === 0)
      return true;

    for (let i = 0; i < startsWithItems.length; i++) {
      if (startsWithItems[i] !== pathItems[i])
        return false;
    }

    return startsWithItems.length > 0;
  }

  static #splitPathBySlashes(fileOrDirPath: string | undefined) {
    fileOrDirPath = (fileOrDirPath || "").replace(FileUtils.#trimSlashStartRegex, "").replace(FileUtils.#trimSlashEndRegex, "");
    return FileUtils.standardizeSlashes(fileOrDirPath).replace(/^\//, "").split("/");
  }

  /**
   * Gets the parent most paths out of the list of paths.
   * @param paths - File or directory paths.
   */
  static getParentMostPaths(paths: StandardizedFilePath[]) {
    const finalPaths: StandardizedFilePath[] = [];

    for (const fileOrDirPath of ArrayUtils.sortByProperty(paths, p => p.length)) {
      let hasParent = false;
      for (let i = 0; i < finalPaths.length; i++) {
        if (FileUtils.pathStartsWith(fileOrDirPath, finalPaths[i])) {
          hasParent = true;
          break;
        }
      }
      if (!hasParent)
        finalPaths.push(fileOrDirPath);
    }

    return finalPaths;
  }

  /**
   * Reads a file or returns false if the file doesn't exist.
   * @param fileSystem - File System.
   * @param filePath - Path to file.
   * @param encoding - File encoding.
   */
  static async readFileOrNotExists(fileSystem: FileSystemHost, filePath: StandardizedFilePath, encoding: string) {
    try {
      return await fileSystem.readFile(filePath, encoding);
    } catch (err) {
      if (!FileUtils.isNotExistsError(err))
        throw err;
      return false;
    }
  }

  /**
   * Reads a file synchronously or returns false if the file doesn't exist.
   * @param fileSystem - File System.
   * @param filePath - Path to file.
   * @param encoding - File encoding.
   */
  static readFileOrNotExistsSync(fileSystem: FileSystemHost, filePath: StandardizedFilePath, encoding: string) {
    try {
      return fileSystem.readFileSync(filePath, encoding);
    } catch (err) {
      if (!FileUtils.isNotExistsError(err))
        throw err;
      return false;
    }
  }

  /**
   * Gets the text with a byte order mark.
   * @param text - Text.
   */
  static getTextWithByteOrderMark(text: string) {
    if (StringUtils.hasBom(text))
      return text;
    return "\uFEFF" + text;
  }

  /**
   * Gets the relative path from one absolute path to another.
   * @param absoluteDirPathFrom - Absolute directory path from.
   * @param absolutePathTo - Absolute path to.
   */
  static getRelativePathTo(absoluteDirPathFrom: StandardizedFilePath, absolutePathTo: StandardizedFilePath) {
    const relativePath = path.relative(absoluteDirPathFrom, FileUtils.getDirPath(absolutePathTo));
    return FileUtils.standardizeSlashes(path.join(relativePath, FileUtils.getBaseName(absolutePathTo))) as StandardizedFilePath;
  }

  /**
   * Gets if the path is for the root directory.
   * @param path - Path.
   */
  static isRootDirPath(dirOrFilePath: string) {
    if (dirOrFilePath === "/")
      return true;
    const len = dirOrFilePath.length;
    if (len < 3)
      return false;
    const last = dirOrFilePath.charCodeAt(len - 1);
    return (last === CharCodes.SLASH || last === CharCodes.BACKSLASH)
      && dirOrFilePath.charCodeAt(len - 2) === CharCodes.COLON
      && isWindowsRootDirRegex.test(dirOrFilePath);
  }

  /**
   * Gets the descendant directories of the specified directory.
   * @param dirPath - Directory path.
   * @param includeDirectory - Whether to yield and traverse a directory.
   */
  static *getDescendantDirectories(
    fileSystemWrapper: TransactionalFileSystem,
    dirPath: StandardizedFilePath,
    includeDirectory?: (dirPath: StandardizedFilePath) => boolean,
  ): IterableIterator<StandardizedFilePath> {
    for (const entry of fileSystemWrapper.readDirSync(dirPath)) {
      if (!entry.isDirectory || includeDirectory?.(entry.path) === false)
        continue;

      yield entry.path;
      yield* FileUtils.getDescendantDirectories(fileSystemWrapper, entry.path, includeDirectory);
    }
  }

  /**
   * Gets the glob as absolute.
   * @param glob - Glob.
   * @param cwd - Current working directory.
   */
  static toAbsoluteGlob(glob: string, cwd: string) {
    // adapted from https://github.com/micromatch/to-absolute-glob
    // check to see if glob is negated (and not a leading negated-extglob)
    const isNegated = FileUtils.isNegatedGlob(glob);
    if (isNegated)
      glob = glob.slice(1); // remove the leading "!"

    // store last character before glob is modified
    const suffix = glob.slice(-1);

    // trim starting ./ from glob patterns
    if (glob.slice(0, 2) === "./")
      glob = glob.slice(2);

    // when the glob pattern is only a . use an empty string
    if (glob.length === 1 && glob === ".")
      glob = "";

    // make glob absolute
    if (!isAbsolutePath(glob) || glob.slice(0, 1) === "\\")
      glob = globJoin(cwd, glob);

    // if glob had a trailing `/`, re-add it now in case it was removed
    if (suffix === "/" && glob.slice(-1) !== "/")
      glob += "/";

    // re-add leading `!` if it was removed
    return isNegated ? "!" + glob : glob;
  }

  /**
   * Gets if the glob is a negated glob.
   * @param glob - Glob.
   */
  static isNegatedGlob(glob: string) {
    // https://github.com/micromatch/is-negated-glob/blob/master/index.js
    return glob[0] === "!" && glob[1] !== "(";
  }
}

function globJoin(dir: string, glob: string) {
  // from https://github.com/micromatch/to-absolute-glob
  if (!glob)
    return !FileUtils.isRootDirPath(dir) && dir.charAt(dir.length - 1) === "/" ? dir.slice(0, -1) : dir;
  if (dir.charAt(dir.length - 1) === "/")
    dir = dir.slice(0, -1);
  if (glob.charAt(0) === "/")
    glob = glob.slice(1);
  return dir + "/" + glob;
}

function hasSimpleForwardSlashes(pathStr: string) {
  if (pathStr.indexOf("\\") !== -1)
    return false;
  const len = pathStr.length;
  if (len >= 2) {
    if (pathStr.charCodeAt(0) === CharCodes.SLASH && pathStr.charCodeAt(1) === CharCodes.SLASH)
      return false;
    if (pathStr.charCodeAt(len - 1) === CharCodes.SLASH && pathStr.charCodeAt(len - 2) === CharCodes.SLASH)
      return false;
  }
  return true;
}

function isNormalizedPosixAbsolutePath(filePath: string) {
  const len = filePath.length;
  if (len === 0 || filePath.charCodeAt(0) !== CharCodes.SLASH)
    return false;
  if (len === 1)
    return true;
  return filePath.charCodeAt(len - 1) !== CharCodes.SLASH
    && filePath.indexOf("\\") === -1
    && filePath.indexOf("//") === -1
    && filePath.indexOf("/.") === -1;
}

// Code adapted from https://github.com/jonschlinkert/is-absolute/blob/master/index.js
function isAbsolutePath(filePath: string) {
  return filePath.charCodeAt(0) === CharCodes.SLASH || isWindowsAbsolutePath(filePath);
}

const isWindowsAbsolutePathRegex = /^[a-z]+:[\\\/]/i;
function isWindowsAbsolutePath(filePath: string) {
  if (filePath.length < 2)
    return false;
  if (filePath.charCodeAt(0) === CharCodes.BACKSLASH)
    return isAzureAbsolutePath(filePath) || isUncPath(filePath);
  return filePath.indexOf(":") !== -1 && isWindowsAbsolutePathRegex.test(filePath);
}

function isAzureAbsolutePath(filePath: string) {
  // Microsoft Azure absolute filepath apparently
  return filePath.charCodeAt(0) === CharCodes.BACKSLASH && filePath.charCodeAt(1) === CharCodes.BACKSLASH;
}

// https://github.com/regexhq/unc-path-regex/blob/master/index.js
const uncPathRegex = /^[\\\/]{2,}[^\\\/]+[\\\/]+[^\\\/]+/;
function isUncPath(filePath: string) {
  return uncPathRegex.test(filePath);
}
