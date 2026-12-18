import { expect } from "chai";
import { createHosts, createModuleResolutionHost, TsSourceFileContainer } from "../../compiler";
import { errors } from "../../errors";
import { InMemoryFileSystemHost, StandardizedFilePath, TransactionalFileSystem } from "../../fileSystem";
import { CompilerOptionsContainer } from "../../options";
import { ts } from "../../typescript";

describe("createHosts", () => {
  function setup(options: {
    files?: Record<string, string>;
    compilerOptions?: ts.CompilerOptions;
    projectReferences?: ReadonlyArray<ts.ProjectReference>;
    containerDirs?: Record<string, string[]>;
  } = {}) {
    const fileSystem = new InMemoryFileSystemHost();
    for (const [filePath, text] of Object.entries(options.files ?? {}))
      fileSystem.writeFileSync(filePath, text);
    const transactionalFileSystem = new TransactionalFileSystem({
      fileSystem,
      libFolderPath: undefined,
      skipLoadingLibFiles: true,
    });
    const compilerOptions = new CompilerOptionsContainer();
    if (options.compilerOptions != null)
      compilerOptions.set(options.compilerOptions);

    const childDirsMap = new Map<StandardizedFilePath, StandardizedFilePath[]>();
    const allContainerDirs = new Set<StandardizedFilePath>();
    for (const [parent, children] of Object.entries(options.containerDirs ?? {})) {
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

    const sourceFiles = new Map<StandardizedFilePath, ts.SourceFile>();
    const sourceFileContainer: TsSourceFileContainer = {
      containsSourceFileAtPath: path => sourceFiles.has(path),
      getSourceFilePaths: () => sourceFiles.keys(),
      getSourceFileVersion: () => "0",
      getSourceFileFromCacheFromFilePath: path => sourceFiles.get(path),
      addOrGetSourceFileFromFilePath: async path => sourceFiles.get(path),
      addOrGetSourceFileFromFilePathSync: path => sourceFiles.get(path),
      containsDirectoryAtPath: dirPath => allContainerDirs.has(dirPath),
      getChildDirectoriesOfDirectory: dirPath => childDirsMap.get(dirPath) ?? [],
    };

    const hosts = createHosts({
      transactionalFileSystem,
      sourceFileContainer,
      compilerOptions,
      getNewLine: () => "\n",
      resolutionHost: {},
      getProjectReferences: options.projectReferences != null ? () => options.projectReferences : undefined,
      skipLoadingLibFiles: true,
    });
    const moduleResolutionHost = createModuleResolutionHost({
      transactionalFileSystem,
      sourceFileContainer,
      getEncoding: () => "utf-8",
    });

    return { ...hosts, moduleResolutionHost, fileSystem, transactionalFileSystem, compilerOptions };
  }

  describe("getDirectories", () => {
    it("should return directories for unsaved nested directories tracked in TransactionalFileSystem", () => {
      const { transactionalFileSystem, compilerHost, moduleResolutionHost } = setup();
      transactionalFileSystem.queueMkdir(transactionalFileSystem.getStandardizedAbsolutePath("/node_modules/@types/node"));

      expect(compilerHost.directoryExists!("/node_modules/@types")).to.be.true;
      expect(compilerHost.getDirectories!("/node_modules/@types")).to.deep.equal(["/node_modules/@types/node"]);
      expect(moduleResolutionHost.directoryExists!("/node_modules/@types")).to.be.true;
      expect(moduleResolutionHost.getDirectories!("/node_modules/@types")).to.deep.equal(["/node_modules/@types/node"]);
    });

    it("should combine container directories with file system directories without including files", () => {
      const { fileSystem, compilerHost, moduleResolutionHost } = setup({
        containerDirs: {
          "/node_modules/@types": ["/node_modules/@types/container-only"],
        },
      });
      fileSystem.mkdirSync("/node_modules/@types/from-fs");
      fileSystem.writeFileSync("/node_modules/@types/readme.md", "");

      expect(compilerHost.getDirectories!("/node_modules/@types")).to.deep.equal([
        "/node_modules/@types/from-fs",
        "/node_modules/@types/container-only",
      ]);
      expect(moduleResolutionHost.getDirectories!("/node_modules/@types")).to.deep.equal([
        "/node_modules/@types/from-fs",
        "/node_modules/@types/container-only",
      ]);
    });

    it("should return container child directories even when the parent directory does not exist on the file system", () => {
      const { compilerHost, moduleResolutionHost } = setup({
        containerDirs: {
          "/virtual": ["/virtual/child"],
        },
      });

      expect(compilerHost.directoryExists!("/virtual")).to.be.true;
      expect(compilerHost.getDirectories!("/virtual")).to.deep.equal(["/virtual/child"]);
      expect(moduleResolutionHost.directoryExists!("/virtual")).to.be.true;
      expect(moduleResolutionHost.getDirectories!("/virtual")).to.deep.equal(["/virtual/child"]);
    });

    it("should return an empty array for non-existent directories", () => {
      const { compilerHost, moduleResolutionHost } = setup();

      expect(compilerHost.getDirectories!("/does-not-exist")).to.deep.equal([]);
      expect(moduleResolutionHost.getDirectories!("/does-not-exist")).to.deep.equal([]);
    });

    it("should propagate non-not-exists errors instead of returning an empty array", () => {
      const { fileSystem, transactionalFileSystem, compilerHost, moduleResolutionHost } = setup();
      const deletedDirPath = transactionalFileSystem.getStandardizedAbsolutePath("/deleted");
      fileSystem.mkdirSync(deletedDirPath);
      transactionalFileSystem.queueDirectoryDelete(deletedDirPath);

      expect(() => compilerHost.getDirectories!(deletedDirPath)).to.throw(errors.InvalidOperationError);
      expect(() => moduleResolutionHost.getDirectories!(deletedDirPath)).to.throw(errors.InvalidOperationError);

      fileSystem.readDirSync = () => {
        throw new Error("permission denied");
      };
      expect(() => compilerHost.getDirectories!("/other")).to.throw("permission denied");
      expect(() => moduleResolutionHost.getDirectories!("/other")).to.throw("permission denied");
    });
  });

  it("should expose getProjectReferences, readDirectory, and getParsedCommandLine on the hosts", () => {
    const projectReferences: ts.ProjectReference[] = [{ path: "/lib", originalPath: "../lib" }];
    const { languageServiceHost, compilerHost } = setup({
      files: {
        "/app/tsconfig.json": JSON.stringify({ compilerOptions: { outDir: "dist" }, references: [{ path: "../lib" }] }),
        "/lib/tsconfig.json": JSON.stringify({ compilerOptions: { composite: true, outDir: "dist" } }),
        "/lib/index.ts": "export const x = 1;",
      },
      compilerOptions: { outDir: "/app/dist", configFilePath: "/app/tsconfig.json" },
      projectReferences,
    });

    expect(languageServiceHost.getProjectReferences?.()).to.equal(projectReferences);
    expect(compilerHost.readDirectory?.("/lib", [".ts"], undefined, ["**/*"])).to.deep.equal(["/lib/index.ts"]);
    expect(languageServiceHost.readDirectory?.("/lib", [".ts"], undefined, ["**/*"])).to.deep.equal(["/lib/index.ts"]);

    const parsed = compilerHost.getParsedCommandLine?.("/lib/tsconfig.json");
    expect(parsed).to.not.be.undefined;
    expect(parsed!.fileNames).to.deep.equal(["/lib/index.ts"]);
    expect(parsed!.options.composite).to.be.true;
    expect(parsed!.options.configFile).to.not.be.undefined;
    expect(compilerHost.getParsedCommandLine?.("/missing/tsconfig.json")).to.be.undefined;
    expect(languageServiceHost.readFile("/missing/file.ts")).to.be.undefined;
  });

  it("should attach configFile on languageServiceHost compilation settings when project references are present and refresh on compilerOptions change", () => {
    const projectReferences: ts.ProjectReference[] = [{ path: "/lib", originalPath: "../lib" }];
    const { languageServiceHost, compilerOptions } = setup({
      files: {
        "/app/tsconfig.json": JSON.stringify({ compilerOptions: { strict: false }, references: [{ path: "../lib" }] }),
      },
      compilerOptions: { strict: false, configFilePath: "/app/tsconfig.json" },
      projectReferences,
    });

    const firstSettings = languageServiceHost.getCompilationSettings();
    const secondSettings = languageServiceHost.getCompilationSettings();
    const parsedFromHost = languageServiceHost.getParsedCommandLine?.("/app/tsconfig.json");
    expect(firstSettings.configFile).to.not.be.undefined;
    expect(firstSettings.configFile).to.equal(secondSettings.configFile);
    expect(firstSettings.configFile).to.equal(parsedFromHost?.options.configFile);

    compilerOptions.set({ strict: true });
    const updatedSettings = languageServiceHost.getCompilationSettings();
    const updatedParsedFromHost = languageServiceHost.getParsedCommandLine?.("/app/tsconfig.json");
    expect(updatedSettings.configFile).to.not.equal(firstSettings.configFile);
    expect(updatedSettings.configFile).to.equal(updatedParsedFromHost?.options.configFile);
  });

  it("should preserve an existing configFile on languageServiceHost compilation settings", () => {
    const projectReferences: ts.ProjectReference[] = [{ path: "/lib", originalPath: "../lib" }];
    const existingConfigFile = ts.parseJsonText("/app/tsconfig.json", `{}`) as ts.TsConfigSourceFile;
    const { languageServiceHost } = setup({
      files: {
        "/app/tsconfig.json": JSON.stringify({ compilerOptions: { strict: true }, references: [{ path: "../lib" }] }),
      },
      compilerOptions: { strict: true, configFilePath: "/app/tsconfig.json", configFile: existingConfigFile },
      projectReferences,
    });

    expect(languageServiceHost.getCompilationSettings().configFile).to.equal(existingConfigFile);
  });

  it("should invalidate cached TsConfigSourceFile synchronously on compilerOptions change without subscribing to onModified", () => {
    const projectReferences: ts.ProjectReference[] = [{ path: "/lib", originalPath: "../lib" }];
    const { languageServiceHost, compilerOptions } = setup({
      files: {
        "/app/tsconfig.json": JSON.stringify({ compilerOptions: { strict: false }, references: [{ path: "../lib" }] }),
      },
      compilerOptions: { strict: false, configFilePath: "/app/tsconfig.json" },
      projectReferences,
    });

    const firstConfigFile = languageServiceHost.getCompilationSettings().configFile;
    let configFileDuringCallback: unknown;
    // listener registered after createHosts still sees the refreshed configFile immediately
    compilerOptions.onModified(() => {
      configFileDuringCallback = languageServiceHost.getCompilationSettings().configFile;
    });
    compilerOptions.set({ strict: true });
    expect(configFileDuringCallback).to.not.be.undefined;
    expect(configFileDuringCallback).to.not.equal(firstConfigFile);
  });

  it("should invalidate cached TsConfigSourceFile when an extended base config changes or appears", () => {
    const { compilerHost, fileSystem } = setup({
      files: {
        "/base.json": JSON.stringify({ compilerOptions: { composite: false, outDir: "dist" } }),
        "/mid.json": JSON.stringify({ extends: "./base.json" }),
        "/lib/tsconfig.json": JSON.stringify({ extends: "../mid.json" }),
        "/lib/index.ts": "export const value = 1;",
        "/missing-ext/tsconfig.json": JSON.stringify({ extends: "./later.json" }),
        "/missing-ext/index.ts": "export const other = 2;",
      },
    });

    const initial = compilerHost.getParsedCommandLine?.("/lib/tsconfig.json")!;
    expect(initial.options.composite).to.be.false;
    expect(initial.options.outDir).to.equal("/dist");
    expect(compilerHost.getParsedCommandLine?.("/lib/tsconfig.json")?.options.configFile).to.equal(initial.options.configFile);

    // updating a transitive extended base config invalidates the leaf config's TsConfigSourceFile
    fileSystem.writeFileSync("/base.json", JSON.stringify({ compilerOptions: { composite: true, outDir: "build" } }));
    const updated = compilerHost.getParsedCommandLine?.("/lib/tsconfig.json")!;
    expect(updated.options.composite).to.be.true;
    expect(updated.options.outDir).to.equal("/build");
    expect(updated.options.configFile).to.not.equal(initial.options.configFile);

    // creating an initially missing extended config invalidates the cached TsConfigSourceFile
    const beforeAppear = compilerHost.getParsedCommandLine?.("/missing-ext/tsconfig.json")!;
    expect(beforeAppear.options.composite).to.be.undefined;
    fileSystem.writeFileSync("/missing-ext/later.json", JSON.stringify({ compilerOptions: { composite: true } }));
    const afterAppear = compilerHost.getParsedCommandLine?.("/missing-ext/tsconfig.json")!;
    expect(afterAppear.options.composite).to.be.true;
    expect(afterAppear.options.configFile).to.not.equal(beforeAppear.options.configFile);
  });

  it("should handle differently-cased project references on a case-insensitive file system in languageServiceHost", () => {
    const fileSystem = createCaseInsensitiveFileSystem({
      "/lib/tsconfig.json": JSON.stringify({ compilerOptions: { composite: true, outDir: "dist", declaration: true } }),
      "/lib/index.ts": "export const x: number = 1;",
      "/lib/dist/index.d.ts": "export declare const x: number;\n",
      "/mid/tsconfig.json": JSON.stringify({ compilerOptions: { composite: true, outDir: "dist", declaration: true }, references: [{ path: "../lib" }] }),
      "/mid/index.ts": `import { x } from "../lib";\nexport const y = x + 1;\n`,
      "/mid/dist/index.d.ts": "export declare const y: number;\n",
      "/app/tsconfig.json": JSON.stringify({
        compilerOptions: { strict: true, outDir: "dist" },
        references: [{ path: "../Lib" }, { path: "../mid" }],
      }),
      "/app/index.ts": `import { x } from "../lib";\nimport { y } from "../mid";\nexport const z: number = x + y;\n`,
    });

    const transactionalFileSystem = new TransactionalFileSystem({
      fileSystem,
      libFolderPath: undefined,
      skipLoadingLibFiles: true,
    });
    const compilerOptions = new CompilerOptionsContainer();
    compilerOptions.set({ strict: true, outDir: "/app/dist", noLib: true, configFilePath: "/app/tsconfig.json" });

    const appFile = ts.createSourceFile("/app/index.ts", fileSystem.readFileSync("/app/index.ts"), ts.ScriptTarget.Latest);
    const sourceFiles = new Map<StandardizedFilePath, ts.SourceFile>([
      [transactionalFileSystem.getStandardizedAbsolutePath("/app/index.ts"), appFile],
    ]);
    const sourceFileContainer: TsSourceFileContainer = {
      containsSourceFileAtPath: path => sourceFiles.has(path),
      getSourceFilePaths: () => sourceFiles.keys(),
      getSourceFileVersion: () => "0",
      getSourceFileFromCacheFromFilePath: path => sourceFiles.get(path),
      addOrGetSourceFileFromFilePath: async path => {
        const text = transactionalFileSystem.readFileIfExistsSync(path, "utf-8");
        return text == null ? undefined : ts.createSourceFile(path, text, ts.ScriptTarget.Latest);
      },
      addOrGetSourceFileFromFilePathSync: path => {
        const text = transactionalFileSystem.readFileIfExistsSync(path, "utf-8");
        return text == null ? undefined : ts.createSourceFile(path, text, ts.ScriptTarget.Latest);
      },
      containsDirectoryAtPath: () => false,
      getChildDirectoriesOfDirectory: () => [],
    };
    const projectReferences: ts.ProjectReference[] = [
      { path: "/Lib", originalPath: "../Lib" },
      { path: "/mid", originalPath: "../mid" },
    ];
    const { languageServiceHost } = createHosts({
      transactionalFileSystem,
      sourceFileContainer,
      compilerOptions,
      getNewLine: () => "\n",
      resolutionHost: {},
      getProjectReferences: () => projectReferences,
      skipLoadingLibFiles: true,
    });

    const upperParsed = languageServiceHost.getParsedCommandLine?.("/Lib/tsconfig.json")!;
    const lowerParsed = languageServiceHost.getParsedCommandLine?.("/lib/tsconfig.json")!;
    expect(upperParsed.fileNames).to.deep.equal(["/Lib/index.ts"]);
    expect(lowerParsed.fileNames).to.deep.equal(["/lib/index.ts"]);
    expect(upperParsed.options.configFile).to.not.equal(lowerParsed.options.configFile);

    const ls = ts.createLanguageService(languageServiceHost);
    try {
      const program = ls.getProgram()!;
      expect(program.getResolvedProjectReferences()?.map(r => r?.sourceFile.fileName)).to.deep.equal(["/Lib/tsconfig.json", "/mid/tsconfig.json"]);
      expect(ls.getSemanticDiagnostics("/app/index.ts").filter(d => d.code !== 2318)).to.deep.equal([]);
    } finally {
      ls.dispose();
    }
  });
});

function createCaseInsensitiveFileSystem(files: Record<string, string>) {
  const fileSystem = new InMemoryFileSystemHost();
  const realPaths = new Map<string, string>();
  for (const [filePath, text] of Object.entries(files)) {
    fileSystem.writeFileSync(filePath, text);
    let current = filePath;
    while (true) {
      realPaths.set(current.toLowerCase(), current);
      const next = current.slice(0, current.lastIndexOf("/")) || "/";
      if (next === current)
        break;
      current = next;
    }
  }
  const resolve = (p: string) => realPaths.get(p.toLowerCase()) ?? p;
  const origFileExistsSync = fileSystem.fileExistsSync.bind(fileSystem);
  const origReadFileSync = fileSystem.readFileSync.bind(fileSystem);
  const origDirectoryExistsSync = fileSystem.directoryExistsSync.bind(fileSystem);
  const origReadDirSync = fileSystem.readDirSync.bind(fileSystem);
  fileSystem.isCaseSensitive = () => false;
  fileSystem.fileExistsSync = p => origFileExistsSync(resolve(p));
  fileSystem.readFileSync = (p, enc) => origReadFileSync(resolve(p), enc);
  fileSystem.directoryExistsSync = p => origDirectoryExistsSync(resolve(p));
  fileSystem.readDirSync = p => origReadDirSync(resolve(p));
  return fileSystem;
}
