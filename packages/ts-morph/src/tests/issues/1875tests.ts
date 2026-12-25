import { InMemoryFileSystemHost } from "@ts-morph/common";
import { expect } from "chai";
import { Project } from "../../Project";
import { getFileSystemHostWithFiles } from "../testHelpers";

describe("tests for issue #1875", () => {
  it("should not try to create the in-memory lib folder on saveSync() or save() for a tsconfig project", async () => {
    const initialFiles = [
      { filePath: "/project/tsconfig.json", text: "{\"include\":[\"src/**/*.ts\"]}" },
      { filePath: "/project/src/a.ts", text: "export const a = 1;\n" },
    ];

    {
      const fileSystem = createGuardedFileSystem(initialFiles);
      const project = new Project({ fileSystem, tsConfigFilePath: "/project/tsconfig.json" });
      project.saveSync();
      expect(fileSystem.directoryExistsSync("/node_modules")).to.be.false;
      expect(fileSystem.directoryExistsSync("/node_modules/typescript/lib")).to.be.false;
      expect(fileSystem.getCreatedDirectories()).to.deep.equal([]);
    }

    {
      const fileSystem = createGuardedFileSystem(initialFiles);
      const project = new Project({ fileSystem, tsConfigFilePath: "/project/tsconfig.json" });
      await project.save();
      expect(fileSystem.directoryExistsSync("/node_modules")).to.be.false;
      expect(fileSystem.directoryExistsSync("/node_modules/typescript/lib")).to.be.false;
      expect(fileSystem.getCreatedDirectories()).to.deep.equal([]);
    }
  });

  it("should save modified project files without creating the in-memory lib folder", async () => {
    const initialFiles = [
      { filePath: "/project/tsconfig.json", text: "{\"include\":[\"src/**/*.ts\"]}" },
      { filePath: "/project/src/a.ts", text: "export const a = 1;\n" },
    ];
    const fileSystem = createGuardedFileSystem(initialFiles);
    const project = new Project({ fileSystem, tsConfigFilePath: "/project/tsconfig.json" });
    project.getSourceFileOrThrow("/project/src/a.ts").addStatements("export const b = 2;");

    project.saveSync();
    expect(fileSystem.readFileSync("/project/src/a.ts")).to.equal("export const a = 1;\nexport const b = 2;\n");
    expect(fileSystem.directoryExistsSync("/node_modules")).to.be.false;

    project.getSourceFileOrThrow("/project/src/a.ts").addStatements("export const c = 3;");
    await project.save();
    expect(fileSystem.readFileSync("/project/src/a.ts")).to.equal("export const a = 1;\nexport const b = 2;\nexport const c = 3;\n");
    expect(fileSystem.directoryExistsSync("/node_modules")).to.be.false;
  });

  it("should not create in-memory lib or ancestor folders when root directory is already cached", async () => {
    const fileSystem = createGuardedFileSystem();
    const project = new Project({ fileSystem });
    project.createSourceFile("/a.ts", "const t: String = '';");
    expect(project.getPreEmitDiagnostics()).to.deep.equal([]);

    project.saveSync();
    await project.save();
    expect(fileSystem.directoryExistsSync("/node_modules")).to.be.false;
    expect(fileSystem.directoryExistsSync("/node_modules/typescript")).to.be.false;
    expect(fileSystem.directoryExistsSync("/node_modules/typescript/lib")).to.be.false;
  });

  it("should not create in-memory lib or ancestor folders when querying root or lib parent directories before saving", async () => {
    const fileSystem = createGuardedFileSystem([
      { filePath: "/project/tsconfig.json", text: "{\"include\":[\"src/**/*.ts\"]}" },
      { filePath: "/project/src/a.ts", text: "export const a: String = '';\n" },
    ]);
    const project = new Project({ fileSystem, tsConfigFilePath: "/project/tsconfig.json" });
    const libFile = project.getSourceFileOrThrow("/node_modules/typescript/lib/lib.es5.d.ts");

    expect(libFile.getDirectory().getParent()?.getPath()).to.equal("/node_modules/typescript");
    expect(project.getDirectory("/node_modules")?.getPath()).to.equal("/node_modules");
    const rootDir = project.getDirectory("/");
    expect(rootDir?.getPath()).to.equal("/");

    project.saveSync();
    await project.save();
    rootDir!.saveSync();
    await rootDir!.save();
    expect(fileSystem.directoryExistsSync("/node_modules")).to.be.false;
    expect(fileSystem.directoryExistsSync("/node_modules/typescript")).to.be.false;
    expect(fileSystem.directoryExistsSync("/node_modules/typescript/lib")).to.be.false;
  });

  it("should not create the in-memory lib folder when adding a lib file directly", () => {
    const fileSystem = createGuardedFileSystem();
    const project = new Project({ fileSystem });
    project.addSourceFileAtPath("/node_modules/typescript/lib/lib.es5.d.ts");

    project.saveSync();
    expect(fileSystem.directoryExistsSync("/node_modules")).to.be.false;
    expect(fileSystem.directoryExistsSync("/node_modules/typescript/lib")).to.be.false;
  });

  it("should still create explicitly created directories under /node_modules after in-memory lib files are loaded", () => {
    const fileSystem = new InMemoryFileSystemHost();
    const project = new Project({ fileSystem });
    project.createSourceFile("/a.ts", "const t: String = '';");
    expect(project.getPreEmitDiagnostics()).to.deep.equal([]);

    project.createDirectory("/node_modules");
    project.saveSync();
    expect(fileSystem.directoryExistsSync("/node_modules")).to.be.true;
    expect(fileSystem.directoryExistsSync("/node_modules/typescript")).to.be.false;
    expect(fileSystem.directoryExistsSync("/node_modules/typescript/lib")).to.be.false;

    const customFile = project.createSourceFile("/node_modules/typescript/custom.ts", "export const x = 1;");
    customFile.forget();
    project.saveSync();
    expect(fileSystem.directoryExistsSync("/node_modules/typescript")).to.be.true;
    expect(fileSystem.directoryExistsSync("/node_modules/typescript/lib")).to.be.false;
  });

  function createGuardedFileSystem(initialFiles: { filePath: string; text: string }[] = []) {
    const fileSystem = getFileSystemHostWithFiles(initialFiles);
    const originalMkdir = fileSystem.mkdir.bind(fileSystem);
    const originalMkdirSync = fileSystem.mkdirSync.bind(fileSystem);
    const assertNotInMemoryLibPath = (dirPath: string) => {
      if (dirPath === "/node_modules" || dirPath.startsWith("/node_modules/"))
        throw new Error(`EACCES: permission denied, mkdir '${dirPath}'`);
    };
    fileSystem.mkdir = async dirPath => {
      assertNotInMemoryLibPath(dirPath);
      return originalMkdir(dirPath);
    };
    fileSystem.mkdirSync = dirPath => {
      assertNotInMemoryLibPath(dirPath);
      return originalMkdirSync(dirPath);
    };
    return fileSystem;
  }
});
