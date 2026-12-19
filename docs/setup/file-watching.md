---
title: File Watching
---

## File Watching

ts-morph does not include a built-in file watcher. To keep a `Project` in sync with changes on disk, pair it with a file watching library such as [chokidar](https://github.com/paulmillr/chokidar).

### Helpful Methods

These methods update the in-memory `Project` without modifying files on disk:

- `project.addSourceFileAtPathIfExists(filePath)` — adds an existing source file to the project, returning `undefined` if it does not exist on disk (or the cached `SourceFile` if it is already in the project). Using `*IfExists` avoids throwing `FileNotFoundError` when a file is deleted or renamed before the watcher event runs.
- `await sourceFile.refreshFromFileSystem()` (or `sourceFile.refreshFromFileSystemSync()`) — reloads a source file from disk and returns a `FileSystemRefreshResult` (`NoChange`, `Updated`, or `Deleted`).
- `project.removeSourceFile(sourceFile)` or `sourceFile.forget()` — removes a source file from the project without deleting it from the file system.
- `project.addDirectoryAtPathIfExists(dirPath)` — adds an existing directory to the project, returning `undefined` if it does not exist on disk.
- `directory.forget()` — removes a directory and all its descendant source files and directories from the project without deleting them from the file system.

_Note:_ Do not call `sourceFile.delete()` or `directory.delete()` in watcher handlers—those methods queue deletions to the file system (and `deleteImmediately()` deletes from disk right away).

### Example with chokidar

File watcher events can arrive rapidly (for example, a `change` followed immediately by another `change` or `unlink`). Serialize async updates through a queue so an in-flight `refreshFromFileSystem()` call cannot race with a later refresh or removal, and resolve paths with `path.resolve()` so `project.getSourceFile()` always matches by full path rather than by file name suffix:

```ts
import chokidar from "chokidar";
import path from "node:path";
import { FileSystemRefreshResult, Project } from "ts-morph";

const project = new Project({
  tsConfigFilePath: "tsconfig.json",
});

// serialize async file system syncs so concurrent watcher events do not race
let updateQueue = Promise.resolve();
const watcher = chokidar.watch(path.resolve("src"), {
  ignoreInitial: true,
});

watcher
  .on("add", (filePath: string) => {
    if (!isSourceFilePath(filePath))
      return;

    const absPath = path.resolve(filePath);
    enqueue(async () => {
      const existing = project.getSourceFile(absPath);
      const sourceFile = project.addSourceFileAtPathIfExists(absPath);
      if (existing != null && sourceFile != null)
        await sourceFile.refreshFromFileSystem();
    });
  })
  .on("change", (filePath: string) => {
    const absPath = path.resolve(filePath);
    enqueue(async () => {
      const sourceFile = project.getSourceFile(absPath);
      if (sourceFile != null) {
        const result = await sourceFile.refreshFromFileSystem();
        if (result === FileSystemRefreshResult.Updated) {
          // file text changed; re-query AST nodes from sourceFile
        } else if (result === FileSystemRefreshResult.Deleted) {
          // file disappeared before the read finished and was forgotten from the project
        }
      } else if (isSourceFilePath(absPath)) {
        project.addSourceFileAtPathIfExists(absPath);
      }
    });
  })
  .on("unlink", (filePath: string) => {
    const absPath = path.resolve(filePath);
    enqueue(() => {
      const sourceFile = project.getSourceFile(absPath);
      if (sourceFile != null)
        project.removeSourceFile(sourceFile); // or sourceFile.forget()
    });
  })
  .on("addDir", (dirPath: string) => {
    const absPath = path.resolve(dirPath);
    enqueue(() => {
      project.addDirectoryAtPathIfExists(absPath);
    });
  })
  .on("unlinkDir", (dirPath: string) => {
    const absPath = path.resolve(dirPath);
    enqueue(() => {
      const directory = project.getDirectory(absPath);
      if (directory != null)
        directory.forget();
    });
  });

// stop watching when finished: await watcher.close();

function enqueue(task: () => Promise<void> | void) {
  updateQueue = updateQueue.then(task).catch(err => {
    console.error("Error syncing file system change:", err);
  });
}

function isSourceFilePath(filePath: string) {
  return /\.(ts|tsx|mts|cts)$/i.test(filePath);
}
```

### Handling `FileSystemRefreshResult`

`refreshFromFileSystem()` and `refreshFromFileSystemSync()` return a `FileSystemRefreshResult` enum value:

- `FileSystemRefreshResult.NoChange` — the file contents on disk match the in-memory text; existing AST nodes remain valid.
- `FileSystemRefreshResult.Updated` — the file text was replaced from disk and all navigated child nodes of that `SourceFile` were forgotten; re-query nodes from the `SourceFile` rather than reusing older node references.
- `FileSystemRefreshResult.Deleted` — the file does not exist on disk; the `SourceFile` and all of its nodes were forgotten from the project (`sourceFile.wasForgotten()` returns `true`).

### Working with Directories

If your code inspects directories (for example, via `project.getDirectories()` or `directory.getSourceFiles()`), handle `addDir` and `unlinkDir` events as well:

- `project.addDirectoryAtPathIfExists(dirPath)` (or with `{ recursive: true }` for nested directories) adds directory entries to the project without adding the source files inside them—files are added through `add` events (or `directory.addSourceFilesAtPaths(...)`).
- `directory.forget()` removes the directory and recursively forgets all descendant directories and source files from the project in one call, without touching the file system.

### Synchronous Alternative

If you prefer synchronous updates without an async queue, call `sourceFile.refreshFromFileSystemSync()` directly inside the event handler:

```ts
import path from "node:path";
import { FileSystemRefreshResult } from "ts-morph";

function handleFileChange(filePath: string) {
  const sourceFile = project.getSourceFile(path.resolve(filePath));
  if (sourceFile != null) {
    const result = sourceFile.refreshFromFileSystemSync();
    if (result === FileSystemRefreshResult.Updated) {
      // handle updated source file
    }
  }
}
```

### Related Pages

- [Adding Source Files](adding-source-files)
- [Source Files](../details/source-files)
- [Directories](../navigation/directories)
