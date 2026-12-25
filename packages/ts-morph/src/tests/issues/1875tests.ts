import { FileSystemHost, InMemoryFileSystemHost } from "@ts-morph/common";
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

  it("should not create virtual or ancestor folders when querying root or parent directories before saving", async () => {
    const fileSystem = createGuardedFileSystem(
      [
        { filePath: "/project/tsconfig.json", text: "{\"include\":[\"src/**/*.ts\"]}" },
        { filePath: "/project/src/a.ts", text: "export const a: String = '';\n" },
      ],
      [
        { filePath: "/node_modules/typescript/lib/lib.es5.d.ts", text: "" },
      ],
    );
    const project = new Project({ fileSystem, tsConfigFilePath: "/project/tsconfig.json" });
    const libFile = project.addSourceFileAtPath("/node_modules/typescript/lib/lib.es5.d.ts");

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

  it("should not create the folder when adding a virtual file directly", () => {
    const fileSystem = createGuardedFileSystem(
      [],
      [{ filePath: "/node_modules/typescript/lib/lib.es5.d.ts", text: "" }],
    );
    const project = new Project({ fileSystem });
    project.addSourceFileAtPath("/node_modules/typescript/lib/lib.es5.d.ts");

    project.saveSync();
    expect(fileSystem.directoryExistsSync("/node_modules")).to.be.false;
    expect(fileSystem.directoryExistsSync("/node_modules/typescript/lib")).to.be.false;
  });

  it("should still create explicitly created directories under /node_modules after virtual files are loaded", () => {
    const fileSystem = createVirtualFileSystem([{ filePath: "/node_modules/typescript/lib/lib.es5.d.ts", text: "" }]);
    const project = new Project({ fileSystem });
    project.createSourceFile("/a.ts", "const t: String = '';");
    project.addSourceFileAtPath("/node_modules/typescript/lib/lib.es5.d.ts");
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

  function createVirtualFileSystem(virtualFiles: { filePath: string; text: string }[]) {
    const fileSystem = new InMemoryFileSystemHost();
    attachVirtualFiles(fileSystem, virtualFiles);
    return fileSystem;
  }

  function createGuardedFileSystem(
    initialFiles: { filePath: string; text: string }[] = [],
    virtualFiles: { filePath: string; text: string }[] = [],
  ) {
    const fileSystem = getFileSystemHostWithFiles(initialFiles);
    attachVirtualFiles(fileSystem, virtualFiles);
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

  function attachVirtualFiles(
    fileSystem: FileSystemHost,
    virtualFiles: { filePath: string; text: string }[],
  ) {
    if (virtualFiles.length === 0)
      return;
    const filesByPath = new Map(virtualFiles.map(f => [f.filePath, f.text]));
    const originalFileExists = fileSystem.fileExists.bind(fileSystem);
    const originalFileExistsSync = fileSystem.fileExistsSync.bind(fileSystem);
    const originalReadFile = fileSystem.readFile.bind(fileSystem);
    const originalReadFileSync = fileSystem.readFileSync.bind(fileSystem);
    fileSystem.fileExists = async filePath => filesByPath.has(filePath) || originalFileExists(filePath);
    fileSystem.fileExistsSync = filePath => filesByPath.has(filePath) || originalFileExistsSync(filePath);
    fileSystem.readFile = async (filePath, encoding) => filesByPath.get(filePath) ?? originalReadFile(filePath, encoding);
    fileSystem.readFileSync = (filePath, encoding) => filesByPath.get(filePath) ?? originalReadFileSync(filePath, encoding);
  }
});
