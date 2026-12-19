/**
 * Exposes a ts-morph file system to tsgo.
 *
 * tsgo reads through callbacks rather than touching the disk itself, so pointing
 * it at ts-morph's `TransactionalFileSystem` is enough to have it see in-memory
 * files, pending changes, and the real disk exactly as ts-morph does.
 *
 * No callback here may throw. A callback runs on the wasm host boundary, and an
 * exception crossing it unwinds Go's frames as a trap rather than a panic, which
 * leaves the module permanently dead. `TransactionalFileSystem` throws readily —
 * reading a directory queued for deletion, writing a lib file, or any raw node
 * error such as EACCES — so every entry point below converts a failure into the
 * "nothing there" answer tsgo expects.
 */
import { type FileSystemCallbacks, serverFS } from "../../../../submodules/typescript-go/packages/typescript/dist/api/fs.js";
import type { StandardizedFilePath, TransactionalFileSystem } from "../fileSystem";

export interface FileSystemEntries {
  files: string[];
  directories: string[];
  symlinks?: string[];
}

export interface FileSystem {
  fileExists?(path: string): boolean | undefined;
  directoryExists?(path: string): boolean | undefined;
  realpath?(path: string): string | undefined;
  readFile?(path: string): string | null | undefined;
  writeFile?(path: string, content: string): void;
  removeFile?(path: string): void;
  getAccessibleEntries?(path: string): FileSystemEntries | undefined;
}

export interface FileSystemAdapterOptions {
  /** Encoding used to read files. Defaults to "utf-8". */
  encoding?: string;
}

const NO_ENTRIES: FileSystemEntries = { files: [], directories: [] };

export interface VirtualFileSystemOptions {
  useCaseSensitiveFileNames?: boolean;
}

interface VDirectory {
  type: "directory";
  children: Map<string, { name: string; node: VNode }>;
}

interface VFile {
  type: "file";
}

type VNode = VDirectory | VFile;

/** Creates an in-memory {@link FileSystem} backed by a directory tree. */
export function createVirtualFileSystem(
  initialFiles: Record<string, string> = {},
  options: VirtualFileSystemOptions = {},
): FileSystem {
  const caseSensitive = options.useCaseSensitiveFileNames ?? true;
  const toKey = caseSensitive ? (value: string) => value : (value: string) => value.toLowerCase();

  const root: VDirectory = {
    type: "directory",
    children: new Map([["", { name: "", node: { type: "directory", children: new Map() } }]]),
  };
  const files = new Map<string, string>();

  const pathKey = (rawPath: string) => toKey(splitVirtualPath(rawPath).join("/"));

  const getNode = (rawPath: string): VNode | undefined => {
    const segments = splitVirtualPath(rawPath);
    let current: VNode = root;
    for (const segment of segments) {
      if (current.type !== "directory")
        return undefined;
      const entry = current.children.get(toKey(segment));
      if (entry == null)
        return undefined;
      current = entry.node;
    }
    return current;
  };

  const addFile = (rawPath: string, content: string): void => {
    const segments = splitVirtualPath(rawPath);
    const fileName = segments.pop()!;
    let current: VDirectory = root;
    for (const segment of segments) {
      const key = toKey(segment);
      const existing = current.children.get(key);
      if (existing == null) {
        const next: VDirectory = { type: "directory", children: new Map() };
        current.children.set(key, { name: segment, node: next });
        current = next;
      } else if (existing.node.type === "directory")
        current = existing.node;
      else
        return;
    }
    current.children.set(toKey(fileName), { name: fileName, node: { type: "file" } });
    files.set(pathKey(rawPath), content);
  };

  const deleteFile = (rawPath: string): void => {
    files.delete(pathKey(rawPath));
    const segments = splitVirtualPath(rawPath);
    const fileName = segments.pop()!;
    let current: VNode = root;
    for (const segment of segments) {
      if (current.type !== "directory")
        return;
      const entry = current.children.get(toKey(segment));
      if (entry == null)
        return;
      current = entry.node;
    }
    if (current.type === "directory")
      current.children.delete(toKey(fileName));
  };

  for (const [rawPath, content] of Object.entries(initialFiles))
    addFile(rawPath, content);

  return {
    fileExists: path => isCompilerOwnedPath(path) ? undefined : files.has(pathKey(path)),
    directoryExists: path => {
      if (isCompilerOwnedPath(path))
        return undefined;
      const node = getNode(path);
      return node != null && node.type === "directory";
    },
    realpath: path => isCompilerOwnedPath(path) ? undefined : path,
    readFile: path => {
      if (isCompilerOwnedPath(path))
        return undefined;
      const content = files.get(pathKey(path));
      return content === undefined ? null : content;
    },
    writeFile: (path, content) => {
      if (!isCompilerOwnedPath(path))
        addFile(path, content);
    },
    removeFile: path => {
      if (!isCompilerOwnedPath(path))
        deleteFile(path);
    },
    getAccessibleEntries: dirPath => {
      if (isCompilerOwnedPath(dirPath))
        return undefined;
      const node = getNode(dirPath);
      if (node == null || node.type !== "directory")
        return undefined;
      const childFiles: string[] = [];
      const childDirs: string[] = [];
      for (const { name, node: child } of node.children.values()) {
        if (child.type === "file")
          childFiles.push(name);
        else
          childDirs.push(name);
      }
      return { files: childFiles, directories: childDirs };
    },
  };
}

/** Converts our {@link FileSystem} into the callback table upstream `WasmTransport` expects. */
export function toFileSystemCallbacks(fs: FileSystem): FileSystemCallbacks {
  return {
    fileExists: fs.fileExists
      ? path => {
        if (isCompilerOwnedPath(path))
          return serverFS.useOS;
        const res = fs.fileExists!(path);
        return res === undefined ? serverFS.useOS : res;
      }
      : serverFS.useOS,
    directoryExists: fs.directoryExists
      ? path => {
        if (isCompilerOwnedPath(path))
          return serverFS.useOS;
        const res = fs.directoryExists!(path);
        return res === undefined ? serverFS.useOS : res;
      }
      : serverFS.useOS,
    readFile: fs.readFile
      ? path => {
        if (isCompilerOwnedPath(path))
          return serverFS.useOS;
        const res = fs.readFile!(path);
        if (res === undefined)
          return serverFS.useOS;
        return res === null ? undefined : res;
      }
      : serverFS.useOS,
    getAccessibleEntries: fs.getAccessibleEntries
      ? dirPath => {
        if (isCompilerOwnedPath(dirPath))
          return serverFS.useOS;
        const res = fs.getAccessibleEntries!(dirPath);
        if (res === undefined)
          return serverFS.useOS;
        return { files: res.files, directories: res.directories, symlinks: res.symlinks };
      }
      : serverFS.useOS,
    realpath: fs.realpath
      ? path => {
        if (isCompilerOwnedPath(path))
          return serverFS.useOS;
        const res = fs.realpath!(path);
        return res === undefined ? serverFS.identity : res;
      }
      : serverFS.identity,
    stat: serverFS.fakeStat,
    writeFile: fs.writeFile
      ? (path, content) => {
        if (!isCompilerOwnedPath(path))
          fs.writeFile!(path, content);
      }
      : serverFS.noop,
    removeFile: fs.removeFile
      ? path => {
        if (!isCompilerOwnedPath(path))
          fs.removeFile!(path);
      }
      : serverFS.noop,
  };
}

/** Adapts a {@link TransactionalFileSystem} to the file system tsgo expects. */
export function createFileSystemAdapter(
  fileSystem: TransactionalFileSystem,
  options: FileSystemAdapterOptions = {},
): FileSystem {
  const encoding = options.encoding ?? "utf-8";
  const toPath = (path: string) => fileSystem.getStandardizedAbsolutePath(path);

  return {
    fileExists: path => isCompilerOwnedPath(path) ? undefined : tryDo(() => fileSystem.fileExistsSync(toPath(path)), false),
    directoryExists: path => isCompilerOwnedPath(path) ? undefined : tryDo(() => fileSystem.directoryExistsSync(toPath(path)), false),
    realpath: path => isCompilerOwnedPath(path) ? undefined : tryDo(() => fileSystem.realpathSync(toPath(path)), path),
    // `null` means "does not exist"; `undefined` delegates to the compiler's bundled files.
    readFile: path => isCompilerOwnedPath(path) ? undefined : (tryDo(() => fileSystem.readFileIfExistsSync(toPath(path), encoding), undefined) ?? null),
    writeFile: (path, content) => {
      if (!isCompilerOwnedPath(path))
        tryDo(() => fileSystem.writeFileSync(toPath(path), content), undefined);
    },
    getAccessibleEntries: dirPath =>
      isCompilerOwnedPath(dirPath) ? undefined : tryDo(() => {
        const files: string[] = [];
        const directories: string[] = [];
        for (const entry of fileSystem.readDirSync(toPath(dirPath))) {
          const name = getEntryName(entry.path);
          if (entry.isDirectory)
            directories.push(name);
          else
            files.push(name);
        }
        return { files, directories };
      }, NO_ENTRIES),
  };
}

/**
 * Whether the path names a file the compiler carries rather than one on a file system.
 */
export function isCompilerOwnedPath(path: string) {
  return path.startsWith("bundled:///");
}

function splitVirtualPath(rawPath: string): string[] {
  const normalized = rawPath.replace(/\\/g, "/");
  if (normalized === "" || normalized === "/")
    return [""];
  const trimmed = normalized.endsWith("/") ? normalized.slice(0, -1) : normalized;
  return trimmed === "" ? [""] : trimmed.split("/");
}

function tryDo<T>(action: () => T, fallback: T): T {
  try {
    return action();
  } catch {
    return fallback;
  }
}

function getEntryName(path: StandardizedFilePath): string {
  const index = path.lastIndexOf("/");
  return index === -1 ? path : path.substring(index + 1);
}
