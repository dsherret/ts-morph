import { expect } from "chai";
import { errors } from "../../errors";
import { FileSystemHost, InMemoryFileSystemHost, TransactionalFileSystem } from "../../fileSystem";
import { nameof } from "../../utils";

describe("TransactionalFileSystem", () => {
  interface SetupObjects {
    fileSystem: InMemoryFileSystemHost;
    wrapper: TransactionalFileSystem;
  }

  function setup(): SetupObjects {
    const fileSystem = new InMemoryFileSystemHost();
    return {
      fileSystem,
      wrapper: new TransactionalFileSystem({
        fileSystem,
        libFolderPath: undefined,
        skipLoadingLibFiles: false,
      }),
    };
  }

  function checkState(objs: SetupObjects, filePath: string, state: [boolean, boolean]) {
    expect(objs.wrapper.fileExistsSync(objs.wrapper.getStandardizedAbsolutePath(filePath))).to.equal(state[0], "wrapper");
    expect(objs.fileSystem.fileExistsSync(filePath)).to.equal(state[1], "file system");
  }

  function checkStateForDir(objs: SetupObjects, dirPath: string, state: [boolean, boolean]) {
    expect(objs.wrapper.directoryExistsSync(objs.wrapper.getStandardizedAbsolutePath(dirPath))).to.equal(state[0], "wrapper");
    expect(objs.fileSystem.directoryExistsSync(dirPath)).to.equal(state[1], "file system");
  }

  describe(nameof<TransactionalFileSystem>("queueFileDelete"), () => {
    it("should queue a file for delete", () => {
      const objs = setup();
      const { wrapper } = objs;
      const filePaths = ["/file.ts", "/file2.ts", "/file3.ts"].map(path => wrapper.getStandardizedAbsolutePath(path));
      for (const filePath of filePaths)
        wrapper.writeFileSync(filePath, "");
      wrapper.queueFileDelete(filePaths[0]);
      wrapper.queueFileDelete(filePaths[1]);

      checkState(objs, filePaths[0], [false, true]);
      checkState(objs, filePaths[1], [false, true]);
      checkState(objs, filePaths[2], [true, true]);
    });
  });

  describe(nameof<TransactionalFileSystem>("removeFileDelete"), () => {
    it("should remove a file from being deleted", async () => {
      const objs = setup();
      const { wrapper } = objs;
      const filePath = wrapper.getStandardizedAbsolutePath("/file.ts");
      wrapper.writeFileSync(filePath, "");
      wrapper.queueFileDelete(filePath);
      checkState(objs, filePath, [false, true]);
      wrapper.removeFileDelete(filePath);
      checkState(objs, filePath, [true, true]);
      await wrapper.flush();
      checkState(objs, filePath, [true, true]);
    });

    it("should not dequeue the parent folder from deletion when the file is dequeued", () => {
      const objs = setup();
      const { wrapper } = objs;
      const dirPath = wrapper.getStandardizedAbsolutePath("/dir");
      const filePath = wrapper.getStandardizedAbsolutePath("/dir/file.ts");
      const filePath2 = wrapper.getStandardizedAbsolutePath("/dir/file2.ts");

      wrapper.writeFileSync(filePath, "");
      wrapper.writeFileSync(filePath2, "");
      wrapper.queueFileDelete(filePath);
      wrapper.queueDirectoryDelete(dirPath);

      checkState(objs, filePath, [false, true]);
      checkState(objs, filePath2, [false, true]);
      checkStateForDir(objs, dirPath, [false, true]);

      wrapper.removeFileDelete(filePath);

      checkState(objs, filePath, [false, true]);
      checkStateForDir(objs, dirPath, [false, true]);
      checkState(objs, filePath2, [false, true]);
    });

    it("should handle repeated queue, dequeue, and re-queue for the same file", () => {
      const objs = setup();
      const { wrapper } = objs;
      const filePath = wrapper.getStandardizedAbsolutePath("/file.ts");
      wrapper.writeFileSync(filePath, "");

      wrapper.queueFileDelete(filePath);
      wrapper.queueFileDelete(filePath);
      checkState(objs, filePath, [false, true]);

      wrapper.removeFileDelete(filePath);
      checkState(objs, filePath, [true, true]);

      wrapper.queueFileDelete(filePath);
      checkState(objs, filePath, [false, true]);

      wrapper.flushSync();
      checkState(objs, filePath, [false, false]);
    });

    it("should not track non-existent directories when no file delete was queued", () => {
      const { wrapper } = setup();
      const filePath = wrapper.getStandardizedAbsolutePath("/dir/sub/file.ts");

      wrapper.removeFileDelete(filePath);

      expect(wrapper.directoryExistsSync(wrapper.getStandardizedAbsolutePath("/dir/sub"))).to.be.false;
      expect(wrapper.directoryExistsSync(wrapper.getStandardizedAbsolutePath("/dir"))).to.be.false;
      expect(wrapper.readDirSync(wrapper.getStandardizedAbsolutePath("/"))).to.deep.equal([]);
    });

    it("should not restore a deleted ancestor directory when dequeuing a file under an untracked descendant", () => {
      const { wrapper, fileSystem } = setup();
      const dirPath = wrapper.getStandardizedAbsolutePath("/dir");
      const filePath = wrapper.getStandardizedAbsolutePath("/dir/sub/file.ts");
      fileSystem.writeFileSync(filePath, "text");
      wrapper.queueDirectoryDelete(dirPath);

      wrapper.removeFileDelete(filePath);

      expect(wrapper.directoryExistsSync(dirPath)).to.be.false;
      expect(wrapper.directoryExistsSync(wrapper.getStandardizedAbsolutePath("/dir/sub"))).to.be.false;
    });
  });

  describe(nameof<TransactionalFileSystem>("queueDirectoryDelete"), () => {
    it("should queue a directory for delete", () => {
      const objs = setup();
      const { wrapper } = objs;
      wrapper.queueMkdir(wrapper.getStandardizedAbsolutePath("/dir"));
      wrapper.flushSync();
      wrapper.queueDirectoryDelete(wrapper.getStandardizedAbsolutePath("/dir"));

      checkStateForDir(objs, "/dir", [false, true]);
    });
  });

  describe(nameof<TransactionalFileSystem>("queueMoveDirectory"), () => {
    it("should queue a directory for moving", () => {
      const objs = setup();
      const { wrapper } = objs;
      wrapper.queueMkdir(wrapper.getStandardizedAbsolutePath("/dir"));
      wrapper.flushSync();
      wrapper.queueMoveDirectory(wrapper.getStandardizedAbsolutePath("/dir"), wrapper.getStandardizedAbsolutePath("/dir2"));

      checkStateForDir(objs, "/dir", [false, true]);
      checkStateForDir(objs, "/dir2", [true, false]);
    });
  });

  describe(nameof<TransactionalFileSystem>("queueCopyDirectory"), () => {
    it("should queue a directory for copying", () => {
      const objs = setup();
      const { wrapper } = objs;
      wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir/file.ts"), "");
      wrapper.flushSync();
      wrapper.queueCopyDirectory(wrapper.getStandardizedAbsolutePath("/dir"), wrapper.getStandardizedAbsolutePath("/dir2"));

      checkStateForDir(objs, "/dir", [true, true]);
      checkStateForDir(objs, "/dir2", [true, false]);
    });
  });

  describe(nameof<TransactionalFileSystem>("queueMkdir"), () => {
    it("should queue a directory for being made", () => {
      const objs = setup();
      const { wrapper } = objs;
      wrapper.queueMkdir(wrapper.getStandardizedAbsolutePath("/dir"));
      wrapper.getFileSystem().mkdirSync("/asdf");

      checkStateForDir(objs, "/dir", [true, false]);
      expect(wrapper.getDirectories(wrapper.getStandardizedAbsolutePath("/"))).to.deep.equal(["/asdf", "/dir"]);
    });
  });

  describe(nameof<TransactionalFileSystem>("flush"), () => {
    function doTests(flush: (wrapper: TransactionalFileSystem, runChecks: () => void) => void) {
      it("should queue files for delete then flush them", () => {
        const objs = setup();
        const { wrapper } = objs;
        const filePaths = ["/file.ts", "/file2.ts", "/file3.ts"].map(path => wrapper.getStandardizedAbsolutePath(path));
        for (const filePath of filePaths)
          wrapper.writeFileSync(filePath, "");
        wrapper.queueFileDelete(filePaths[0]);
        wrapper.queueFileDelete(filePaths[1]);

        flush(wrapper, () => {
          checkState(objs, filePaths[0], [false, false]);
          checkState(objs, filePaths[1], [false, false]);
          checkState(objs, filePaths[2], [true, true]);
        });
      });

      it("should not error for queued files that don't exist", () => {
        const objs = setup();
        const { wrapper } = objs;
        const filePaths = ["/file.ts", "/file2.ts"].map(path => wrapper.getStandardizedAbsolutePath(path));
        wrapper.queueFileDelete(filePaths[0]);
        wrapper.queueFileDelete(filePaths[1]);

        flush(wrapper, () => {
          checkState(objs, filePaths[0], [false, false]);
          checkState(objs, filePaths[1], [false, false]);
        });
      });

      it("should move directories that were moved", () => {
        const objs = setup();
        const { wrapper } = objs;
        const filePaths = ["/dir/file.ts", "/dir/file2.ts", "/dir/file3.ts", "/dir2/file4.ts", "/dir2/file5.ts"]
          .map(path => wrapper.getStandardizedAbsolutePath(path));
        for (const filePath of filePaths)
          wrapper.writeFileSync(filePath, "");
        wrapper.queueMoveDirectory(wrapper.getStandardizedAbsolutePath("/dir"), wrapper.getStandardizedAbsolutePath("/newDir"));
        wrapper.queueMoveDirectory(wrapper.getStandardizedAbsolutePath("/dir2"), wrapper.getStandardizedAbsolutePath("/dir3"));
        wrapper.queueFileDelete(wrapper.getStandardizedAbsolutePath("/dir3/file4.ts"));
        wrapper.queueMkdir(wrapper.getStandardizedAbsolutePath("/dir3/dir4"));
        wrapper.queueMoveDirectory(wrapper.getStandardizedAbsolutePath("/dir3"), wrapper.getStandardizedAbsolutePath("/newDir"));

        flush(wrapper, () => {
          checkStateForDir(objs, "/dir", [false, false]);
          checkStateForDir(objs, "/dir2", [false, false]);
          checkStateForDir(objs, "/dir3", [false, false]);
          checkStateForDir(objs, "/newDir", [true, true]);
          checkStateForDir(objs, "/newDir/dir4", [true, true]);
          checkState(objs, "/newDir/file.ts", [true, true]);
          checkState(objs, "/newDir/file2.ts", [true, true]);
          checkState(objs, "/newDir/file3.ts", [true, true]);
          checkState(objs, "/newDir/file4.ts", [false, false]);
          checkState(objs, "/newDir/file5.ts", [true, true]);
        });
      });
    }

    describe("async", () => {
      doTests(async (wrapper, runChecks) => {
        await wrapper.flush();
        runChecks();
      });
    });

    describe("sync", () => {
      doTests((wrapper, runChecks) => {
        wrapper.flushSync();
        runChecks();
      });
    });
  });

  describe(nameof<TransactionalFileSystem>("moveFileImmediately"), () => {
    function doTests(
      moveFile: (wrapper: TransactionalFileSystem, fileFrom: string, fileTo: string, text: string, runChecks: (error?: any) => void) => void,
    ) {
      it("should move a file immediately to a new directory", () => {
        const objs = setup();
        const { wrapper } = objs;
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/file.ts"), "text");
        moveFile(wrapper, "/file.ts", "/newDir/newFile.ts", "newText", err => {
          expect(err).to.be.undefined;
          checkState(objs, "/file.ts", [false, false]);
          checkStateForDir(objs, "/newDir", [true, true]);
          checkState(objs, "/newDir/newFile.ts", [true, true]);
          expect(wrapper.readFileSync(wrapper.getStandardizedAbsolutePath("/newDir/newFile.ts"), "utf-8")).to.equal("newText");
        });
      });

      it("should throw when moving a file in a directory with external operations", () => {
        const objs = setup();
        const { wrapper } = objs;
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir/file.ts"), "text");
        wrapper.queueMoveDirectory(wrapper.getStandardizedAbsolutePath("/dir"), wrapper.getStandardizedAbsolutePath("/dir2"));
        moveFile(wrapper, "/dir2/file.ts", "/dir2/newFile.ts", "newText", err => {
          expect(err).to.be.instanceof(errors.InvalidOperationError);
        });
      });

      it("should throw when moving a file in a directory with external copy operations", () => {
        const objs = setup();
        const { wrapper } = objs;
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir/file.ts"), "text");
        wrapper.queueCopyDirectory(wrapper.getStandardizedAbsolutePath("/dir"), wrapper.getStandardizedAbsolutePath("/dir2"));
        moveFile(wrapper, "/dir2/file.ts", "/dir2/newFile.ts", "newText", err => {
          expect(err).to.be.instanceof(errors.InvalidOperationError);
        });
      });

      it("should throw when moving a file to a directory with external operations", () => {
        const objs = setup();
        const { wrapper } = objs;
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir/file.ts"), "text");
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir2/file.ts"), "text");
        wrapper.queueMoveDirectory(wrapper.getStandardizedAbsolutePath("/dir2"), wrapper.getStandardizedAbsolutePath("/dir3"));
        moveFile(wrapper, "/dir/file.ts", "/dir3/newFile.ts", "newText", err => {
          expect(err).to.be.instanceof(errors.InvalidOperationError);
        });
      });
    }

    describe("async", () => {
      doTests(async (wrapper, fileFrom, fileTo, text, runChecks) => {
        try {
          await wrapper.moveFileImmediately(wrapper.getStandardizedAbsolutePath(fileFrom), wrapper.getStandardizedAbsolutePath(fileTo), text);
          runChecks();
        } catch (err) {
          runChecks(err);
        }
      });
    });

    describe("sync", () => {
      doTests((wrapper, fileFrom, fileTo, text, runChecks) => {
        try {
          wrapper.moveFileImmediatelySync(wrapper.getStandardizedAbsolutePath(fileFrom), wrapper.getStandardizedAbsolutePath(fileTo), text);
          runChecks();
        } catch (err) {
          runChecks(err);
        }
      });
    });
  });

  describe(nameof<TransactionalFileSystem>("deleteFileImmediately"), () => {
    function doTests(deleteFile: (wrapper: TransactionalFileSystem, filePath: string, runChecks: (error?: any) => void) => void) {
      it("should delete a file immediately", async () => {
        const objs = setup();
        const { wrapper } = objs;
        const filePath = wrapper.getStandardizedAbsolutePath("/file.ts");
        wrapper.writeFileSync(filePath, "");
        deleteFile(wrapper, filePath, err => {
          expect(err).to.be.undefined;
          checkState(objs, filePath, [false, false]);
        });
      });

      it("should not error deleting a file that doesn't exist", async () => {
        const { wrapper } = setup();
        deleteFile(wrapper, "path.ts", err => {
          expect(err).to.be.undefined;
        });
      });

      it("should be able to delete a file immediately after it was queued for delete", async () => {
        const objs = setup();
        const { wrapper } = objs;
        const filePath = wrapper.getStandardizedAbsolutePath("/file.ts");
        wrapper.writeFileSync(filePath, "");
        wrapper.queueFileDelete(filePath);
        deleteFile(wrapper, filePath, err => {
          expect(err).to.be.undefined;
          checkState(objs, filePath, [false, false]);
        });
      });

      it("should throw when deleting a file in a directory with external operations", () => {
        const objs = setup();
        const { wrapper } = objs;
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir/file.ts"), "text");
        wrapper.queueMoveDirectory(wrapper.getStandardizedAbsolutePath("/dir"), wrapper.getStandardizedAbsolutePath("/dir2"));
        deleteFile(wrapper, "/dir2/file.ts", err => {
          expect(err).to.be.instanceof(errors.InvalidOperationError);
        });
      });
    }

    describe("async", () => {
      doTests(async (wrapper, filePath, runChecks) => {
        let thrownErr: any;
        try {
          await wrapper.deleteFileImmediately(wrapper.getStandardizedAbsolutePath(filePath));
        } catch (err) {
          thrownErr = err;
        }
        runChecks(thrownErr);
      });
    });

    describe("sync", () => {
      doTests((wrapper, filePath, runChecks) => {
        let thrownErr: any;
        try {
          wrapper.deleteFileImmediatelySync(wrapper.getStandardizedAbsolutePath(filePath));
        } catch (err) {
          thrownErr = err;
        }
        runChecks(thrownErr);
      });
    });
  });

  describe(nameof<TransactionalFileSystem>("copyDirectoryImmediately"), () => {
    function doTests(copyDirectory: (wrapper: TransactionalFileSystem, fileFrom: string, fileTo: string, runChecks: (error?: any) => void) => void) {
      it("should copy a directory immediately to a new directory", () => {
        const objs = setup();
        const { wrapper } = objs;
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir/file.ts"), "text");
        copyDirectory(wrapper, "/dir", "/newDir", err => {
          expect(err).to.be.undefined;
          checkStateForDir(objs, "/dir", [true, true]);
          checkState(objs, "/dir/file.ts", [true, true]);
          checkStateForDir(objs, "/newDir", [true, true]);
          checkState(objs, "/newDir/file.ts", [true, true]);
        });
      });

      it("should throw when copying a directory in a directory with external operations", () => {
        const objs = setup();
        const { wrapper } = objs;
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir/file.ts"), "text");
        wrapper.queueMoveDirectory(wrapper.getStandardizedAbsolutePath("/dir"), wrapper.getStandardizedAbsolutePath("/dir2"));
        copyDirectory(wrapper, "/dir2", "/dir3", err => {
          expect(err).to.be.instanceof(errors.InvalidOperationError);
        });
      });

      it("should throw when copyin a directory to a directory with external operations", () => {
        const objs = setup();
        const { wrapper } = objs;
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir/file.ts"), "text");
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir2/file2.ts"), "text");
        wrapper.queueMoveDirectory(wrapper.getStandardizedAbsolutePath("/dir2"), wrapper.getStandardizedAbsolutePath("/dir3"));
        copyDirectory(wrapper, "/dir", "/dir3", err => {
          expect(err).to.be.instanceof(errors.InvalidOperationError);
        });
      });
    }

    describe("async", () => {
      doTests(async (wrapper, dirFrom, dirTo, runChecks) => {
        let thrownErr: any;
        try {
          await wrapper.copyDirectoryImmediately(wrapper.getStandardizedAbsolutePath(dirFrom), wrapper.getStandardizedAbsolutePath(dirTo));
        } catch (err) {
          thrownErr = err;
        }
        runChecks(thrownErr);
      });
    });

    describe("sync", () => {
      doTests((wrapper, dirFrom, dirTo, runChecks) => {
        let thrownErr: any;
        try {
          wrapper.copyDirectoryImmediatelySync(wrapper.getStandardizedAbsolutePath(dirFrom), wrapper.getStandardizedAbsolutePath(dirTo));
        } catch (err) {
          thrownErr = err;
        }
        runChecks(thrownErr);
      });
    });
  });

  describe(nameof<TransactionalFileSystem>("moveDirectoryImmediately"), () => {
    function doTests(moveDirectory: (wrapper: TransactionalFileSystem, fileFrom: string, fileTo: string, runChecks: (error?: any) => void) => void) {
      it("should move a directory immediately to a new directory", () => {
        const objs = setup();
        const { wrapper } = objs;
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir/file.ts"), "text");
        moveDirectory(wrapper, "/dir", "/newDir", err => {
          expect(err).to.be.undefined;
          checkStateForDir(objs, "/dir", [false, false]);
          checkStateForDir(objs, "/newDir", [true, true]);
          checkState(objs, "/newDir/file.ts", [true, true]);
        });
      });

      it("should throw when moving a directory in a directory with external operations", () => {
        const objs = setup();
        const { wrapper } = objs;
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir/file.ts"), "text");
        wrapper.queueMoveDirectory(wrapper.getStandardizedAbsolutePath("/dir"), wrapper.getStandardizedAbsolutePath("/dir2"));
        moveDirectory(wrapper, "/dir2", "/dir3", err => {
          expect(err).to.be.instanceof(errors.InvalidOperationError);
        });
      });

      it("should throw when moving a directory to a directory with external operations", () => {
        const objs = setup();
        const { wrapper } = objs;
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir/file.ts"), "text");
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir2/file2.ts"), "text");
        wrapper.queueMoveDirectory(wrapper.getStandardizedAbsolutePath("/dir2"), wrapper.getStandardizedAbsolutePath("/dir3"));
        moveDirectory(wrapper, "/dir", "/dir3", err => {
          expect(err).to.be.instanceof(errors.InvalidOperationError);
        });
      });
    }

    describe("async", () => {
      doTests(async (wrapper, dirFrom, dirTo, runChecks) => {
        try {
          await wrapper.moveDirectoryImmediately(wrapper.getStandardizedAbsolutePath(dirFrom), wrapper.getStandardizedAbsolutePath(dirTo));
          runChecks();
        } catch (err) {
          runChecks(err);
        }
      });
    });

    describe("sync", () => {
      doTests((wrapper, dirFrom, dirTo, runChecks) => {
        try {
          wrapper.moveDirectoryImmediatelySync(wrapper.getStandardizedAbsolutePath(dirFrom), wrapper.getStandardizedAbsolutePath(dirTo));
          runChecks();
        } catch (err) {
          runChecks(err);
        }
      });
    });
  });

  describe(nameof<TransactionalFileSystem>("deleteDirectoryImmediately"), () => {
    function doTests(deleteDir: (wrapper: TransactionalFileSystem, dirPath: string, runChecks: (error?: any) => void) => void) {
      it("should delete a child file that was queued for delete when immediately deleting a parent dir", () => {
        const objs = setup();
        const { wrapper } = objs;
        const dirPath = "/dir";
        const filePath = wrapper.getStandardizedAbsolutePath("/dir/file.ts");
        wrapper.writeFileSync(filePath, "");
        wrapper.queueFileDelete(filePath);
        deleteDir(wrapper, dirPath, err => {
          expect(err).to.be.undefined;
          checkStateForDir(objs, dirPath, [false, false]);
          checkState(objs, filePath, [false, false]);
        });
      });

      it("should maintain the list of files to delete when there's an error deleting a directory", () => {
        const objs = setup();
        const { wrapper, fileSystem } = objs;
        const dirPath = "/dir";
        const filePath = wrapper.getStandardizedAbsolutePath("/dir/file.ts");
        wrapper.writeFileSync(filePath, "");
        wrapper.queueFileDelete(filePath);
        fileSystem.deleteSync = (path: string) => {
          throw new Error();
        };
        deleteDir(wrapper, dirPath, err => {
          expect(err).to.be.instanceof(Error);
          checkStateForDir(objs, dirPath, [false, true]);
          checkState(objs, filePath, [false, true]);
        });
      });

      it("should throw when deleting a directory in a directory with external operations", () => {
        const objs = setup();
        const { wrapper } = objs;
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir/subDir/file.ts"), "text");
        wrapper.queueMoveDirectory(wrapper.getStandardizedAbsolutePath("/dir"), wrapper.getStandardizedAbsolutePath("/dir2"));
        deleteDir(wrapper, "/dir2/subDir", err => {
          expect(err).to.be.instanceof(errors.InvalidOperationError);
        });
      });

      it("should throw when deleting a directory in a directory whose parent was once marked for deletion", () => {
        const objs = setup();
        const { wrapper } = objs;
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir/subDir/file.ts"), "text");
        wrapper.queueDirectoryDelete(wrapper.getStandardizedAbsolutePath("/dir"));
        wrapper.removeFileDelete(wrapper.getStandardizedAbsolutePath("/dir/subDir/file.ts"));
        deleteDir(wrapper, "/dir/subDir", err => {
          expect(err).to.be.instanceof(errors.InvalidOperationError);
        });
      });

      it("should not throw when deleting a directory that contains queued moves that are internal", () => {
        const objs = setup();
        const { wrapper } = objs;
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir/subDir/file.ts"), "");
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir/subDir2/file.ts"), "");
        wrapper.queueMoveDirectory(wrapper.getStandardizedAbsolutePath("/dir/subDir"), wrapper.getStandardizedAbsolutePath("/dir/newDir"));
        wrapper.queueMoveDirectory(wrapper.getStandardizedAbsolutePath("/dir/subDir2"), wrapper.getStandardizedAbsolutePath("/dir/newDir/subSub"));
        deleteDir(wrapper, "/dir", err => {
          expect(err).to.be.undefined;
        });
      });

      it("should not throw when deleting a directory that contains queued deletes that are internal", () => {
        const objs = setup();
        const { wrapper } = objs;
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir/subDir/file.ts"), "");
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir/subDir2/file.ts"), "");
        wrapper.queueDirectoryDelete(wrapper.getStandardizedAbsolutePath("/dir/subDir"));
        wrapper.queueFileDelete(wrapper.getStandardizedAbsolutePath("/dir/subDir2/file.ts"));
        deleteDir(wrapper, "/dir", err => {
          expect(err).to.be.undefined;
        });
      });
    }

    describe("async", () => {
      doTests(async (wrapper, filePath, runChecks) => {
        try {
          await wrapper.deleteDirectoryImmediately(wrapper.getStandardizedAbsolutePath(filePath));
          runChecks();
        } catch (err) {
          runChecks(err);
        }
      });

      it("should dequeue queued mkdir for the deleted directory without removing ancestor mkdir", async () => {
        const objs = setup();
        const { wrapper } = objs;
        const parentPath = wrapper.getStandardizedAbsolutePath("/a");
        const childPath = wrapper.getStandardizedAbsolutePath("/a/b");
        wrapper.queueMkdir(parentPath);
        wrapper.queueMkdir(childPath);

        await wrapper.deleteDirectoryImmediately(childPath);
        await wrapper.flush();

        checkStateForDir(objs, parentPath, [true, true]);
        checkStateForDir(objs, childPath, [false, false]);
      });
    });

    describe("sync", () => {
      doTests((wrapper, filePath, runChecks) => {
        try {
          wrapper.deleteDirectoryImmediatelySync(wrapper.getStandardizedAbsolutePath(filePath));
          runChecks();
        } catch (err) {
          runChecks(err);
        }
      });

      it("should dequeue queued mkdir for the deleted directory without removing ancestor mkdir", () => {
        const objs = setup();
        const { wrapper } = objs;
        const parentPath = wrapper.getStandardizedAbsolutePath("/a");
        const childPath = wrapper.getStandardizedAbsolutePath("/a/b");
        wrapper.queueMkdir(parentPath);
        wrapper.queueMkdir(childPath);

        wrapper.deleteDirectoryImmediatelySync(childPath);
        wrapper.flushSync();

        checkStateForDir(objs, parentPath, [true, true]);
        checkStateForDir(objs, childPath, [false, false]);
      });
    });
  });

  describe(nameof<TransactionalFileSystem>("clearDirectoryImmediately"), () => {
    function doTests(clearDir: (wrapper: TransactionalFileSystem, dirPath: string, runChecks: (error?: any) => void) => void) {
      it("should delete a child file that was queued for delete when immediately clearing a parent dir", () => {
        const objs = setup();
        const { wrapper } = objs;
        const dirPath = "/dir";
        const filePath = wrapper.getStandardizedAbsolutePath("/dir/file.ts");
        wrapper.writeFileSync(filePath, "");
        wrapper.queueFileDelete(filePath);
        clearDir(wrapper, dirPath, err => {
          expect(err).to.be.undefined;
          checkStateForDir(objs, dirPath, [true, true]);
          checkState(objs, filePath, [false, false]);
        });
      });

      it("should maintain the list of files to delete when there's an error deleting a directory", () => {
        const objs = setup();
        const { wrapper, fileSystem } = objs;
        const dirPath = "/dir";
        const filePath = wrapper.getStandardizedAbsolutePath("/dir/file.ts");
        wrapper.writeFileSync(filePath, "");
        wrapper.queueFileDelete(filePath);
        fileSystem.deleteSync = (path: string) => {
          throw new Error();
        };
        clearDir(wrapper, dirPath, err => {
          expect(err).to.be.instanceof(Error);
          checkStateForDir(objs, dirPath, [true, true]);
          checkState(objs, filePath, [false, true]);
        });
      });

      it("should throw when clearing a directory in a directory with external operations", () => {
        const objs = setup();
        const { wrapper } = objs;
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir/subDir/file.ts"), "text");
        wrapper.queueMoveDirectory(wrapper.getStandardizedAbsolutePath("/dir"), wrapper.getStandardizedAbsolutePath("/dir2"));
        clearDir(wrapper, "/dir2/subDir", err => {
          expect(err).to.be.instanceof(errors.InvalidOperationError);
        });
      });

      it("should throw when clearing a directory in a directory whose parent was once marked for deletion", () => {
        const objs = setup();
        const { wrapper } = objs;
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir/subDir/file.ts"), "text");
        wrapper.queueDirectoryDelete(wrapper.getStandardizedAbsolutePath("/dir"));
        wrapper.removeFileDelete(wrapper.getStandardizedAbsolutePath("/dir/subDir/file.ts"));
        clearDir(wrapper, "/dir/subDir", err => {
          expect(err).to.be.instanceof(errors.InvalidOperationError);
        });
      });

      it("should not throw when clearing a directory that contains queued moves that are internal", () => {
        const objs = setup();
        const { wrapper } = objs;
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir/subDir/file.ts"), "");
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir/subDir2/file.ts"), "");
        wrapper.queueMoveDirectory(wrapper.getStandardizedAbsolutePath("/dir/subDir"), wrapper.getStandardizedAbsolutePath("/dir/newDir"));
        wrapper.queueMoveDirectory(wrapper.getStandardizedAbsolutePath("/dir/subDir2"), wrapper.getStandardizedAbsolutePath("/dir/newDir/subSub"));
        clearDir(wrapper, "/dir", err => {
          expect(err).to.be.undefined;
        });
      });

      it("should not throw when clearing a directory that contains queued deletes that are internal", () => {
        const objs = setup();
        const { wrapper } = objs;
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir/subDir/file.ts"), "");
        wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath("/dir/subDir2/file.ts"), "");
        wrapper.queueDirectoryDelete(wrapper.getStandardizedAbsolutePath("/dir/subDir"));
        wrapper.queueFileDelete(wrapper.getStandardizedAbsolutePath("/dir/subDir2/file.ts"));
        clearDir(wrapper, "/dir", err => {
          expect(err).to.be.undefined;
        });
      });
    }

    describe("async", () => {
      doTests(async (wrapper, filePath, runChecks) => {
        try {
          await wrapper.clearDirectoryImmediately(wrapper.getStandardizedAbsolutePath(filePath));
          runChecks();
        } catch (err) {
          runChecks(err);
        }
      });
    });

    describe("sync", () => {
      doTests((wrapper, filePath, runChecks) => {
        try {
          wrapper.clearDirectoryImmediatelySync(wrapper.getStandardizedAbsolutePath(filePath));
          runChecks();
        } catch (err) {
          runChecks(err);
        }
      });
    });
  });

  describe(nameof<TransactionalFileSystem>("fileExistsSync"), () => {
    it("should not exist after queued for delete", () => {
      const { wrapper } = setup();
      const filePath = wrapper.getStandardizedAbsolutePath("/file.ts");
      expect(wrapper.fileExistsSync(filePath)).to.equal(false);
      wrapper.writeFileSync(filePath, "");
      expect(wrapper.fileExistsSync(filePath)).to.equal(true);
      wrapper.queueFileDelete(filePath);
      expect(wrapper.fileExistsSync(filePath)).to.equal(false);
      wrapper.flushSync();
      expect(wrapper.fileExistsSync(filePath)).to.equal(false);
    });

    it("should not exist after a dequeued for delete when originally existed", () => {
      const { wrapper } = setup();
      const filePath = wrapper.getStandardizedAbsolutePath("/file.ts");
      wrapper.writeFileSync(filePath, "");
      wrapper.queueFileDelete(filePath);
      wrapper.removeFileDelete(filePath);
      expect(wrapper.fileExistsSync(filePath)).to.equal(true);
    });

    it("should not exist after a dequeued for delete when not originally existed", () => {
      const { wrapper } = setup();
      const filePath = wrapper.getStandardizedAbsolutePath("/file.ts");
      wrapper.queueFileDelete(filePath);
      wrapper.removeFileDelete(filePath);
      expect(wrapper.fileExistsSync(filePath)).to.equal(false);
    });

    it("should not exist if the parent directory was queued for delete", () => {
      const { wrapper } = setup();
      const dirPath = wrapper.getStandardizedAbsolutePath("/dir");
      const filePath = wrapper.getStandardizedAbsolutePath("/dir/file.ts");
      wrapper.writeFileSync(filePath, "");
      wrapper.queueDirectoryDelete(dirPath);
      expect(wrapper.fileExistsSync(filePath)).to.equal(false);
    });

    it("should not exist after its parent directory moved", () => {
      const objs = setup();
      const { wrapper } = objs;
      const filePath = wrapper.getStandardizedAbsolutePath("/dir/file.ts");
      wrapper.writeFileSync(filePath, "");
      wrapper.queueMoveDirectory(wrapper.getStandardizedAbsolutePath("/dir"), wrapper.getStandardizedAbsolutePath("/dir2"));
      checkState(objs, filePath, [false, true]);
    });

    it("should not exist after its parent directory was once moved", () => {
      const objs = setup();
      const { wrapper } = objs;
      const filePath = wrapper.getStandardizedAbsolutePath("/dir/file.ts");
      const filePath2 = wrapper.getStandardizedAbsolutePath("/dir/sub/file.ts");
      wrapper.writeFileSync(filePath, "");
      wrapper.writeFileSync(filePath2, "");
      wrapper.queueMoveDirectory(wrapper.getStandardizedAbsolutePath("/dir"), wrapper.getStandardizedAbsolutePath("/dir2"));
      wrapper.queueMkdir(wrapper.getStandardizedAbsolutePath("/dir"));
      wrapper.queueMkdir(wrapper.getStandardizedAbsolutePath("/dir/sub"));
      checkState(objs, filePath, [false, true]);
      checkState(objs, filePath2, [false, true]);
    });

    it("should not exist after its parent directory was once removed", () => {
      const objs = setup();
      const { wrapper } = objs;
      const filePath = wrapper.getStandardizedAbsolutePath("/dir/file.ts");
      const filePath2 = wrapper.getStandardizedAbsolutePath("/dir/sub/file.ts");
      wrapper.writeFileSync(filePath, "");
      wrapper.writeFileSync(filePath2, "");
      wrapper.queueDirectoryDelete(wrapper.getStandardizedAbsolutePath("/dir"));
      wrapper.queueMkdir(wrapper.getStandardizedAbsolutePath("/dir"));
      wrapper.queueMkdir(wrapper.getStandardizedAbsolutePath("/dir/sub"));
      checkState(objs, filePath, [false, true]);
      checkState(objs, filePath2, [false, true]);
    });
  });

  describe(nameof<TransactionalFileSystem>("directoryExistsSync"), () => {
    it("should not exist after queued for delete", () => {
      const { wrapper } = setup();
      const dirPath = wrapper.getStandardizedAbsolutePath("/dir");
      expect(wrapper.directoryExistsSync(dirPath)).to.equal(false);
      wrapper.queueMkdir(dirPath);
      expect(wrapper.directoryExistsSync(dirPath)).to.equal(true);
      wrapper.queueDirectoryDelete(dirPath);
      expect(wrapper.directoryExistsSync(dirPath)).to.equal(false);
      wrapper.flushSync();
      expect(wrapper.directoryExistsSync(dirPath)).to.equal(false);
    });

    it("should exist after a queued for mkdir", () => {
      const { wrapper } = setup();
      const dirPath = wrapper.getStandardizedAbsolutePath("/dir");
      wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath(dirPath + "/file.ts"), "");
      wrapper.queueDirectoryDelete(dirPath);
      wrapper.queueMkdir(dirPath);
      expect(wrapper.directoryExistsSync(dirPath)).to.equal(true);
    });

    it("should not exist if the parent directory was queued for delete", () => {
      const { wrapper } = setup();
      const dirPath = wrapper.getStandardizedAbsolutePath("/dir");
      const subDirPath = wrapper.getStandardizedAbsolutePath("/dir/sub");
      wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath(subDirPath + "/file.ts"), "");
      wrapper.queueDirectoryDelete(dirPath);
      expect(wrapper.directoryExistsSync(subDirPath)).to.equal(false);
    });

    it("should not exist for an untracked deep descendant when an ancestor was queued for delete", () => {
      const { wrapper, fileSystem } = setup();
      const dirPath = wrapper.getStandardizedAbsolutePath("/dir");
      const deepDirPath = wrapper.getStandardizedAbsolutePath("/dir/sub/deep");
      fileSystem.mkdirSync(deepDirPath);
      wrapper.queueDirectoryDelete(dirPath);
      expect(wrapper.directoryExistsSync(deepDirPath)).to.equal(false);
    });

    it("should not exist for an untracked descendant when an ancestor was deleted and recreated", () => {
      const { wrapper, fileSystem } = setup();
      const dirPath = wrapper.getStandardizedAbsolutePath("/dir");
      const subDirPath = wrapper.getStandardizedAbsolutePath("/dir/sub");
      fileSystem.mkdirSync(subDirPath);
      wrapper.queueDirectoryDelete(dirPath);
      wrapper.queueMkdir(dirPath);
      expect(wrapper.directoryExistsSync(dirPath)).to.equal(true);
      expect(wrapper.directoryExistsSync(subDirPath)).to.equal(false);
    });
  });

  describe(nameof<TransactionalFileSystem>("readFileSync"), () => {
    it("should not remember missing directories when reading a file", () => {
      const { wrapper } = setup();
      const filePath = wrapper.getStandardizedAbsolutePath("/dir/sub/file.ts");

      expect(() => wrapper.readFileSync(filePath, "utf-8")).to.throw(errors.FileNotFoundError);
      expect(wrapper.directoryExistsSync(wrapper.getStandardizedAbsolutePath("/dir/sub"))).to.be.false;
      expect(wrapper.directoryExistsSync(wrapper.getStandardizedAbsolutePath("/dir"))).to.be.false;
      expect(wrapper.readDirSync(wrapper.getStandardizedAbsolutePath("/"))).to.deep.equal([]);
    });

    it("should not restore a deleted ancestor when reading an untracked descendant", () => {
      const { wrapper, fileSystem } = setup();
      const dirPath = wrapper.getStandardizedAbsolutePath("/dir");
      const filePath = wrapper.getStandardizedAbsolutePath("/dir/sub/file.ts");
      fileSystem.writeFileSync(filePath, "text");
      wrapper.queueDirectoryDelete(dirPath);

      expect(() => wrapper.readFileSync(filePath, "utf-8")).to.throw(errors.InvalidOperationError);
      expect(wrapper.directoryExistsSync(dirPath)).to.be.false;
    });

    it("should not read the file after it was deleted", () => {
      const { wrapper } = setup();
      const filePath = wrapper.getStandardizedAbsolutePath("/file.ts");
      const fileText = wrapper.getStandardizedAbsolutePath("test");
      wrapper.writeFileSync(filePath, fileText);
      expect(wrapper.readFileSync(filePath, "utf-8")).to.equal(fileText);
      wrapper.queueFileDelete(filePath);
      expect(() => wrapper.readFileSync(filePath, "utf-8")).to.throw(errors.InvalidOperationError);
      wrapper.flushSync();
      expect(() => wrapper.readFileSync(filePath, "utf-8")).to.throw(errors.FileNotFoundError);
    });

    it("should not read the file after its parent was once deleted", () => {
      const { wrapper } = setup();
      const filePath = wrapper.getStandardizedAbsolutePath("/dir/sub/file.ts");
      const fileText = wrapper.getStandardizedAbsolutePath("test");
      wrapper.writeFileSync(filePath, fileText);
      wrapper.queueDirectoryDelete(wrapper.getStandardizedAbsolutePath("/dir"));
      wrapper.queueMkdir(wrapper.getStandardizedAbsolutePath("/dir/sub"));
      expect(() => wrapper.readFileSync(filePath, "utf-8")).to.throw(errors.InvalidOperationError);
      wrapper.flushSync();
      expect(() => wrapper.readFileSync(filePath, "utf-8")).to.throw(errors.FileNotFoundError);
    });
  });

  describe(nameof<TransactionalFileSystem>("readFile"), () => {
    it("should not remember missing directories when reading a file", async () => {
      const { wrapper } = setup();
      const filePath = wrapper.getStandardizedAbsolutePath("/dir/sub/file.ts");

      try {
        await wrapper.readFile(filePath, "utf-8");
        expect.fail("Expected the file read to fail.");
      } catch (err) {
        expect(err).to.be.instanceOf(errors.FileNotFoundError);
      }
      expect(wrapper.directoryExistsSync(wrapper.getStandardizedAbsolutePath("/dir/sub"))).to.be.false;
      expect(wrapper.directoryExistsSync(wrapper.getStandardizedAbsolutePath("/dir"))).to.be.false;
      expect(wrapper.readDirSync(wrapper.getStandardizedAbsolutePath("/"))).to.deep.equal([]);
    });
    it("should treat previously read files under a deleted ancestor as nonexistent", async () => {
      const { wrapper, fileSystem } = setup();
      const dirPath = wrapper.getStandardizedAbsolutePath("/dir");
      const filePath = wrapper.getStandardizedAbsolutePath("/dir/sub/file.ts");
      fileSystem.writeFileSync(filePath, "text");

      expect(wrapper.readFileSync(filePath, "utf-8")).to.equal("text");
      wrapper.queueDirectoryDelete(dirPath);

      expect(wrapper.fileExistsSync(filePath)).to.be.false;
      expect(await wrapper.fileExists(filePath)).to.be.false;
      expect(wrapper.readFileIfExistsSync(filePath, "utf-8")).to.be.undefined;
      expect(await wrapper.readFileIfExists(filePath, "utf-8")).to.be.undefined;
      expect(wrapper.readFileOrNotExistsSync(filePath, "utf-8")).to.equal(false);
      expect(await wrapper.readFileOrNotExists(filePath, "utf-8")).to.equal(false);
      expect(Array.from(wrapper.globSync(["/dir/**/*.ts"]))).to.deep.equal([]);
    });

    it("should treat untracked files under a deleted-then-recreated ancestor as nonexistent", async () => {
      const { wrapper, fileSystem } = setup();
      const dirPath = wrapper.getStandardizedAbsolutePath("/dir");
      const filePath = wrapper.getStandardizedAbsolutePath("/dir/sub/file.ts");
      fileSystem.writeFileSync(filePath, "text");

      wrapper.queueDirectoryDelete(dirPath);
      wrapper.queueMkdir(dirPath);

      expect(wrapper.fileExistsSync(filePath)).to.be.false;
      expect(await wrapper.fileExists(filePath)).to.be.false;
      expect(wrapper.readFileIfExistsSync(filePath, "utf-8")).to.be.undefined;
      expect(await wrapper.readFileIfExists(filePath, "utf-8")).to.be.undefined;
      expect(wrapper.readFileOrNotExistsSync(filePath, "utf-8")).to.equal(false);
      expect(await wrapper.readFileOrNotExists(filePath, "utf-8")).to.equal(false);
      expect(() => wrapper.readFileSync(filePath, "utf-8")).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<TransactionalFileSystem>("readDirSync"), () => {
    it("should not remember missing directories when reading a directory", () => {
      const { wrapper } = setup();
      const subDirPath = wrapper.getStandardizedAbsolutePath("/dir/sub");

      expect(() => wrapper.readDirSync(subDirPath)).to.throw(errors.DirectoryNotFoundError);
      expect(wrapper.directoryExistsSync(subDirPath)).to.be.false;
      expect(wrapper.directoryExistsSync(wrapper.getStandardizedAbsolutePath("/dir"))).to.be.false;
      expect(wrapper.readDirSync(wrapper.getStandardizedAbsolutePath("/"))).to.deep.equal([]);
    });

    it("should not restore a deleted ancestor when reading an untracked descendant directory", () => {
      const { wrapper, fileSystem } = setup();
      const dirPath = wrapper.getStandardizedAbsolutePath("/dir");
      const subDirPath = wrapper.getStandardizedAbsolutePath("/dir/sub");
      fileSystem.mkdirSync(subDirPath);
      wrapper.queueDirectoryDelete(dirPath);

      expect(() => wrapper.readDirSync(subDirPath)).to.throw(errors.InvalidOperationError);
      expect(wrapper.directoryExistsSync(dirPath)).to.be.false;
      expect(wrapper.directoryExistsSync(subDirPath)).to.be.false;
    });

    it("should throw and not track an untracked descendant when reading after ancestor delete and recreate", () => {
      const { wrapper, fileSystem } = setup();
      const dirPath = wrapper.getStandardizedAbsolutePath("/dir");
      const subDirPath = wrapper.getStandardizedAbsolutePath("/dir/sub");
      fileSystem.mkdirSync(subDirPath);
      wrapper.queueDirectoryDelete(dirPath);
      wrapper.queueMkdir(dirPath);

      expect(() => wrapper.readDirSync(subDirPath)).to.throw(errors.InvalidOperationError);
      expect(wrapper.directoryExistsSync(subDirPath)).to.be.false;
    });
    it("should not read the dir after it was deleted", () => {
      const { wrapper } = setup();
      const dirPath = wrapper.getStandardizedAbsolutePath("/dir");
      const filePathEntries = ["/dir/file.ts", "/dir/file2.ts"].map(path => ({
        path: wrapper.getStandardizedAbsolutePath(path),
        isDirectory: false,
        isFile: true,
        isSymlink: false,
      }));
      for (const entry of filePathEntries)
        wrapper.writeFileSync(entry.path, "");
      expect(wrapper.readDirSync(dirPath)).to.deep.equal(filePathEntries);
      wrapper.queueFileDelete(filePathEntries[0].path);
      expect(wrapper.readDirSync(dirPath)).to.deep.equal([filePathEntries[1]]);
      wrapper.flushSync();
      expect(wrapper.readDirSync(dirPath)).to.deep.equal([filePathEntries[1]]);
      wrapper.queueDirectoryDelete(dirPath);
      expect(() => wrapper.readDirSync(dirPath)).to.throw(errors.InvalidOperationError);
      wrapper.flushSync();
      expect(() => wrapper.readDirSync(dirPath)).to.throw(errors.DirectoryNotFoundError);
    });

    it("should not read a directory after its parent was once deleted", () => {
      const { wrapper } = setup();
      const dirPath = wrapper.getStandardizedAbsolutePath("/dir/sub");
      const filePath = wrapper.getStandardizedAbsolutePath(`${dirPath}/file.ts`);
      wrapper.writeFileSync(filePath, "");
      wrapper.queueDirectoryDelete(wrapper.getStandardizedAbsolutePath("/dir"));
      wrapper.queueMkdir(dirPath);
      expect(() => wrapper.readDirSync(dirPath)).to.throw(errors.InvalidOperationError);
      wrapper.flushSync();
      expect(() => wrapper.readDirSync(dirPath)).to.not.throw();
    });

    it("should read unsaved nested directories queued for mkdir without throwing", () => {
      const { wrapper } = setup();
      const nodeModulesPath = wrapper.getStandardizedAbsolutePath("/node_modules");
      const typesPath = wrapper.getStandardizedAbsolutePath("/node_modules/@types");
      const nodeTypesPath = wrapper.getStandardizedAbsolutePath("/node_modules/@types/node");
      wrapper.queueMkdir(nodeTypesPath);

      expect(wrapper.readDirSync(nodeModulesPath)).to.deep.equal([{
        path: typesPath,
        isDirectory: true,
        isFile: false,
        isSymlink: false,
      }]);
      expect(wrapper.readDirSync(typesPath)).to.deep.equal([{
        path: nodeTypesPath,
        isDirectory: true,
        isFile: false,
        isSymlink: false,
      }]);
      expect(wrapper.getDirectories(typesPath)).to.deep.equal([nodeTypesPath]);
      expect(wrapper.readDirSync(nodeTypesPath)).to.deep.equal([]);
      const missingPath = wrapper.getStandardizedAbsolutePath("/node_modules/@types/node/missing");
      expect(() => wrapper.readDirSync(missingPath)).to.throw(errors.DirectoryNotFoundError);
      expect(() => wrapper.getDirectories(missingPath)).to.throw(errors.DirectoryNotFoundError);
    });

    it("should merge tracked unsaved child directories with entries from the underlying file system", () => {
      const { wrapper, fileSystem } = setup();
      const typesPath = wrapper.getStandardizedAbsolutePath("/node_modules/@types");
      const existingPath = wrapper.getStandardizedAbsolutePath("/node_modules/@types/existing");
      const unsavedPath = wrapper.getStandardizedAbsolutePath("/node_modules/@types/unsaved");
      const filePath = wrapper.getStandardizedAbsolutePath("/node_modules/@types/readme.md");
      fileSystem.mkdirSync(existingPath);
      fileSystem.writeFileSync(filePath, "");
      wrapper.queueMkdir(unsavedPath);

      expect(wrapper.readDirSync(typesPath)).to.deep.equal([
        { path: existingPath, isDirectory: true, isFile: false, isSymlink: false },
        { path: filePath, isDirectory: false, isFile: true, isSymlink: false },
        { path: unsavedPath, isDirectory: true, isFile: false, isSymlink: false },
      ]);
      expect(wrapper.getDirectories(typesPath)).to.deep.equal([existingPath, unsavedPath]);
    });

    it("should exclude tracked child directories queued for deletion", () => {
      const { wrapper } = setup();
      const typesPath = wrapper.getStandardizedAbsolutePath("/node_modules/@types");
      const deletedPath = wrapper.getStandardizedAbsolutePath("/node_modules/@types/deleted");
      const keptPath = wrapper.getStandardizedAbsolutePath("/node_modules/@types/kept");
      wrapper.queueMkdir(deletedPath);
      wrapper.queueMkdir(keptPath);
      wrapper.queueDirectoryDelete(deletedPath);

      expect(wrapper.readDirSync(typesPath)).to.deep.equal([{
        path: keptPath,
        isDirectory: true,
        isFile: false,
        isSymlink: false,
      }]);
      expect(wrapper.getDirectories(typesPath)).to.deep.equal([keptPath]);
    });

    it("should rethrow non-not-exists errors from the underlying file system for tracked directories", () => {
      const { wrapper, fileSystem } = setup();
      const dirPath = wrapper.getStandardizedAbsolutePath("/dir/sub");
      wrapper.queueMkdir(dirPath);
      fileSystem.readDirSync = () => {
        throw new Error("permission denied");
      };

      expect(() => wrapper.readDirSync(dirPath)).to.throw("permission denied");
    });
  });

  describe(nameof<TransactionalFileSystem>("globSync"), () => {
    it("should not read the dir after it was deleted", () => {
      const { wrapper } = setup();
      const dirGlob = "/dir/**/*.ts";
      const filePaths = ["/dir/file.ts", "/dir/file2.ts"].map(path => wrapper.getStandardizedAbsolutePath(path));
      for (const filePath of filePaths)
        wrapper.writeFileSync(filePath, "");
      expect(Array.from(wrapper.globSync([dirGlob]))).to.deep.equal(filePaths);
      wrapper.queueFileDelete(filePaths[0]);
      expect(Array.from(wrapper.globSync([dirGlob]))).to.deep.equal([filePaths[1]]);
      wrapper.flushSync();
      expect(Array.from(wrapper.globSync([dirGlob]))).to.deep.equal([filePaths[1]]);
    });
  });

  describe(nameof<TransactionalFileSystem>("readFileOrNotExistsSync"), () => {
    it("should return false after it was deleted", () => {
      const { wrapper } = setup();
      const filePath = wrapper.getStandardizedAbsolutePath("/file.ts");
      const fileText = "test";
      wrapper.writeFileSync(filePath, fileText);
      expect(wrapper.readFileOrNotExistsSync(filePath, "utf-8")).to.equal(fileText);
      wrapper.queueFileDelete(filePath);
      expect(wrapper.readFileOrNotExistsSync(filePath, "utf-8")).to.equal(false);
      wrapper.flushSync();
      expect(wrapper.readFileOrNotExistsSync(filePath, "utf-8")).to.equal(false);
    });
  });

  describe(nameof<TransactionalFileSystem>("readFileOrNotExists"), () => {
    it("should return false after it was deleted", async () => {
      const { wrapper } = setup();
      const filePath = wrapper.getStandardizedAbsolutePath("/file.ts");
      const fileText = "test";
      wrapper.writeFileSync(filePath, fileText);
      expect(await wrapper.readFileOrNotExists(filePath, "utf-8")).to.equal(fileText);
      wrapper.queueFileDelete(filePath);
      expect(await wrapper.readFileOrNotExists(filePath, "utf-8")).to.equal(false);
      wrapper.flushSync();
      expect(await wrapper.readFileOrNotExists(filePath, "utf-8")).to.equal(false);
    });
  });

  describe(nameof<TransactionalFileSystem>("writeFile"), () => {
    function doTests(writeFile: (wrapper: TransactionalFileSystem, filePath: string, text: string, runChecks: (error?: any) => void) => void) {
      it("should undo the queued deletion when writing", () => {
        const objs = setup();
        const { wrapper } = objs;
        const filePath = wrapper.getStandardizedAbsolutePath("/file.ts");
        const fileText = "test";
        writeFile(wrapper, filePath, fileText, () => {
          wrapper.queueFileDelete(filePath);
          writeFile(wrapper, filePath, fileText, err => {
            expect(err).to.be.undefined;
            checkState(objs, filePath, [true, true]);
          });
        });
      });
    }

    describe("async", () => {
      doTests(async (wrapper, filePath, text, runChecks) => {
        try {
          await wrapper.writeFile(wrapper.getStandardizedAbsolutePath(filePath), text);
          runChecks();
        } catch (err) {
          runChecks(err);
        }
      });
    });

    describe("sync", () => {
      doTests((wrapper, filePath, text, runChecks) => {
        try {
          wrapper.writeFileSync(wrapper.getStandardizedAbsolutePath(filePath), text);
          runChecks();
        } catch (err) {
          runChecks(err);
        }
      });
    });
  });

  function createTransactionalFileSystem(fileSystem: FileSystemHost) {
    return new TransactionalFileSystem({
      fileSystem,
      skipLoadingLibFiles: true,
      libFolderPath: undefined,
    });
  }

  describe(nameof<TransactionalFileSystem>("getStandardizedAbsolutePath"), () => {
    it("should use the casing provided for case sensitive file systems", () => {
      const fileSystem = new InMemoryFileSystemHost();
      const wrapper = createTransactionalFileSystem(fileSystem);
      expect(wrapper.getStandardizedAbsolutePath("test.ts")).to.equal("/test.ts");
      expect(wrapper.getStandardizedAbsolutePath("tesT.ts")).to.equal("/tesT.ts");
    });

    it("should use the first casing found for case insensitive file systems", async () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.isCaseSensitive = () => false;
      const wrapper = createTransactionalFileSystem(fileSystem);
      expect(wrapper.getStandardizedAbsolutePath("test.ts")).to.equal("/test.ts");
      expect(wrapper.getStandardizedAbsolutePath("tesT.ts")).to.equal("/test.ts");
    });

    it("should use the first casing found for case insensitive file systems", async () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.isCaseSensitive = () => false;
      const wrapper = createTransactionalFileSystem(fileSystem);

      expect(wrapper.getStandardizedAbsolutePath("RANDOM")).to.equal("/RANDOM");
      expect(wrapper.getStandardizedAbsolutePath("randoM.ts")).to.equal("/randoM.ts");

      // ensure these scenarios will remove the stored standardized path
      wrapper.queueFileDelete(wrapper.getStandardizedAbsolutePath("test.ts"));
      expect(wrapper.getStandardizedAbsolutePath("Test.ts")).to.equal("/Test.ts");

      expect(wrapper.getStandardizedAbsolutePath("tesT.ts")).to.equal("/Test.ts");
      wrapper.deleteFileImmediatelySync(wrapper.getStandardizedAbsolutePath("Test.ts"));
      expect(wrapper.getStandardizedAbsolutePath("tesT.ts")).to.equal("/tesT.ts");

      expect(wrapper.getStandardizedAbsolutePath("TesT.ts")).to.equal("/tesT.ts");
      await wrapper.deleteFileImmediately(wrapper.getStandardizedAbsolutePath("test.ts"));
      expect(wrapper.getStandardizedAbsolutePath("TesT.ts")).to.equal("/TesT.ts");

      expect(wrapper.getStandardizedAbsolutePath("TesT")).to.equal("/TesT");
      expect(wrapper.getStandardizedAbsolutePath("TEst")).to.equal("/TesT");
      await wrapper.moveDirectoryImmediately(wrapper.getStandardizedAbsolutePath("test"), wrapper.getStandardizedAbsolutePath("other"));
      expect(wrapper.getStandardizedAbsolutePath("TEst")).to.equal("/TEst");

      expect(wrapper.getStandardizedAbsolutePath("teSt")).to.equal("/TEst");
      await wrapper.deleteDirectoryImmediately(wrapper.getStandardizedAbsolutePath("test"));
      expect(wrapper.getStandardizedAbsolutePath("teSt")).to.equal("/teSt");

      expect(wrapper.getStandardizedAbsolutePath("TeSt")).to.equal("/teSt");
      await wrapper.deleteDirectoryImmediatelySync(wrapper.getStandardizedAbsolutePath("test"));
      expect(wrapper.getStandardizedAbsolutePath("TeSt")).to.equal("/TeSt");

      expect(wrapper.getStandardizedAbsolutePath("TeST")).to.equal("/TeSt");
      wrapper.queueDirectoryDelete(wrapper.getStandardizedAbsolutePath("test"));
      expect(wrapper.getStandardizedAbsolutePath("tesT")).to.equal("/tesT");

      expect(wrapper.getStandardizedAbsolutePath("tEST")).to.equal("/tesT");
      wrapper.queueMoveDirectory(wrapper.getStandardizedAbsolutePath("test"), wrapper.getStandardizedAbsolutePath("other"));
      expect(wrapper.getStandardizedAbsolutePath("TEST")).to.equal("/TEST");

      // should have never forgotten these ones
      expect(wrapper.getStandardizedAbsolutePath("RANDOM")).to.equal("/RANDOM");
      expect(wrapper.getStandardizedAbsolutePath("randoM.ts")).to.equal("/randoM.ts");
    });
  });
});
