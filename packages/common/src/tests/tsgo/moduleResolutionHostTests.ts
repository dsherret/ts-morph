import { expect } from "chai";
import { errors } from "../../errors";
import { InMemoryFileSystemHost, StandardizedFilePath, TransactionalFileSystem } from "../../fileSystem";
import { createModuleResolutionHost, ModuleResolutionSourceFileContainer } from "../../tsgo/moduleResolutionHost";

describe("createModuleResolutionHost", () => {
  function setup(containerDirs: Record<string, string[]> = {}) {
    const fileSystem = new InMemoryFileSystemHost();
    const transactionalFileSystem = new TransactionalFileSystem({
      fileSystem,
      libFolderPath: undefined,
      skipLoadingLibFiles: true,
    });
    const childDirsMap = new Map<StandardizedFilePath, StandardizedFilePath[]>();
    const allContainerDirs = new Set<StandardizedFilePath>();
    for (const [parent, children] of Object.entries(containerDirs)) {
      const standardizedParent = transactionalFileSystem.getStandardizedAbsolutePath(parent);
      allContainerDirs.add(standardizedParent);
      childDirsMap.set(
        standardizedParent,
        children.map(c => {
          const standardizedChild = transactionalFileSystem.getStandardizedAbsolutePath(c);
          allContainerDirs.add(standardizedChild);
          return standardizedChild;
        }),
      );
    }

    const sourceFileContainer: ModuleResolutionSourceFileContainer = {
      containsSourceFileAtPath: () => false,
      getSourceFileFromCacheFromFilePath: () => undefined,
      containsDirectoryAtPath: dirPath => allContainerDirs.has(dirPath),
      getChildDirectoriesOfDirectory: dirPath => childDirsMap.get(dirPath) ?? [],
    };

    const moduleResolutionHost = createModuleResolutionHost({
      transactionalFileSystem,
      sourceFileContainer,
      getEncoding: () => "utf-8",
    });

    return { fileSystem, transactionalFileSystem, moduleResolutionHost };
  }

  describe("getDirectories", () => {
    it("should return directories for unsaved nested directories tracked in TransactionalFileSystem", () => {
      const { transactionalFileSystem, moduleResolutionHost } = setup();
      transactionalFileSystem.queueMkdir(transactionalFileSystem.getStandardizedAbsolutePath("/node_modules/@types/node"));

      expect(moduleResolutionHost.directoryExists!("/node_modules/@types")).to.be.true;
      expect(moduleResolutionHost.getDirectories!("/node_modules/@types")).to.deep.equal(["/node_modules/@types/node"]);
    });

    it("should combine container directories with file system directories without including files", () => {
      const { fileSystem, moduleResolutionHost } = setup({
        "/node_modules/@types": ["/node_modules/@types/container-only"],
      });
      fileSystem.mkdirSync("/node_modules/@types/from-fs");
      fileSystem.writeFileSync("/node_modules/@types/readme.md", "");

      expect(moduleResolutionHost.getDirectories!("/node_modules/@types")).to.deep.equal([
        "/node_modules/@types/from-fs",
        "/node_modules/@types/container-only",
      ]);
    });

    it("should return container child directories even when the parent directory does not exist on the file system", () => {
      const { moduleResolutionHost } = setup({
        "/virtual": ["/virtual/child"],
      });

      expect(moduleResolutionHost.directoryExists!("/virtual")).to.be.true;
      expect(moduleResolutionHost.getDirectories!("/virtual")).to.deep.equal(["/virtual/child"]);
    });

    it("should return an empty array for non-existent directories", () => {
      const { moduleResolutionHost } = setup();

      expect(moduleResolutionHost.getDirectories!("/does-not-exist")).to.deep.equal([]);
    });

    it("should propagate non-not-exists errors instead of returning an empty array", () => {
      const { fileSystem, transactionalFileSystem, moduleResolutionHost } = setup();
      const deletedDirPath = transactionalFileSystem.getStandardizedAbsolutePath("/deleted");
      fileSystem.mkdirSync(deletedDirPath);
      transactionalFileSystem.queueDirectoryDelete(deletedDirPath);

      expect(() => moduleResolutionHost.getDirectories!(deletedDirPath)).to.throw(errors.InvalidOperationError);

      fileSystem.readDirSync = () => {
        throw new Error("permission denied");
      };
      expect(() => moduleResolutionHost.getDirectories!("/other")).to.throw("permission denied");
    });
  });
});
