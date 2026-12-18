import { expect } from "chai";
import { DocumentRegistry } from "../../compiler";
import { InMemoryFileSystemHost, TransactionalFileSystem } from "../../fileSystem";
import { ts } from "../../typescript";

describe("DocumentRegistry", () => {
  function setup() {
    const fileSystem = new TransactionalFileSystem({
      fileSystem: new InMemoryFileSystemHost(),
      libFolderPath: undefined,
      skipLoadingLibFiles: false,
    });
    return { fileSystem, registry: new DocumentRegistry(fileSystem), nativeRegistry: ts.createDocumentRegistry() };
  }

  const testCases = [
    { name: "forced module", fileName: "/file.ts", text: "const value = 1;", mode: ts.ModuleDetectionKind.Force, expectedModule: true },
    { name: "declaration-file global", fileName: "/file.d.ts", text: "interface Global {}", mode: ts.ModuleDetectionKind.Force, expectedModule: false },
    { name: "legacy script", fileName: "/file.ts", text: "const value = 1;", mode: ts.ModuleDetectionKind.Legacy, expectedModule: false },
    { name: "explicit legacy module", fileName: "/file.ts", text: "export const value = 1;", mode: ts.ModuleDetectionKind.Legacy, expectedModule: true },
  ];
  for (const testCase of testCases) {
    it(`should classify a ${testCase.name} like the native registry and preserve the default target`, () => {
      const { fileSystem, registry, nativeRegistry } = setup();
      const fileName = fileSystem.getStandardizedAbsolutePath(testCase.fileName);
      const options = { moduleDetection: testCase.mode };
      const snapshot = ts.ScriptSnapshot.fromString(testCase.text);
      const actual = registry.createOrUpdateSourceFile(fileName, options, snapshot, ts.ScriptKind.TS);
      const expected = nativeRegistry.acquireDocument(fileName, options, snapshot, "0", ts.ScriptKind.TS);

      expect(ts.isExternalModule(expected)).to.equal(testCase.expectedModule);
      expect(ts.isExternalModule(actual)).to.equal(ts.isExternalModule(expected));
      expect(actual.languageVersion).to.equal(ts.ScriptTarget.Latest);
      expect(registry.getSourceFileVersion(actual)).to.equal("0");
    });
  }

  it("should preserve an explicit target and script kind when creating a forced module", () => {
    const { fileSystem, registry } = setup();
    const fileName = fileSystem.getStandardizedAbsolutePath("/file.txt");
    const options = { target: ts.ScriptTarget.ES2015, moduleDetection: ts.ModuleDetectionKind.Force };
    const snapshot = ts.ScriptSnapshot.fromString("const element = <div />;");
    const sourceFile = registry.createOrUpdateSourceFile(fileName, options, snapshot, ts.ScriptKind.TSX);
    const statement = sourceFile.statements[0] as ts.VariableStatement;

    expect(ts.isExternalModule(sourceFile)).to.equal(true);
    expect(sourceFile.languageVersion).to.equal(ts.ScriptTarget.ES2015);
    expect(statement.declarationList.declarations[0].initializer!.kind).to.equal(ts.SyntaxKind.JsxSelfClosingElement);
  });

  it("should apply changed compilation settings when updating an acquired document", () => {
    const { registry, nativeRegistry } = setup();
    const snapshot = ts.ScriptSnapshot.fromString("const value = 1;");
    const legacy = { moduleDetection: ts.ModuleDetectionKind.Legacy };
    registry.acquireDocument("/file.ts", legacy, snapshot, "0", ts.ScriptKind.TS);
    nativeRegistry.acquireDocument("/file.ts", legacy, snapshot, "0", ts.ScriptKind.TS);
    const force = { moduleDetection: ts.ModuleDetectionKind.Force };
    const actual = registry.updateDocument("/file.ts", force, snapshot, "1", ts.ScriptKind.TS);
    const expected = nativeRegistry.updateDocument("/file.ts", force, snapshot, "1", ts.ScriptKind.TS);

    expect(ts.isExternalModule(expected)).to.equal(true);
    expect(ts.isExternalModule(actual)).to.equal(ts.isExternalModule(expected));
    expect(registry.getSourceFileVersion(actual)).to.equal("1");
  });

  it("should preserve forced classification through keyed acquisition and text updates", () => {
    const { registry } = setup();
    const options = { moduleDetection: ts.ModuleDetectionKind.Force };
    const fileName = "/file.ts";
    const filePath = fileName as ts.Path;
    const key = registry.getKeyForCompilationSettings(options);
    registry.acquireDocumentWithKey(fileName, filePath, options, key, ts.ScriptSnapshot.fromString("export const value = 1;"), "0", ts.ScriptKind.TS);
    const text = "const value = 2;";
    const actual = registry.updateDocumentWithKey(fileName, filePath, options, key, ts.ScriptSnapshot.fromString(text), "1", ts.ScriptKind.TS);

    expect(ts.isExternalModule(actual)).to.equal(true);
    expect(actual.text).to.equal(text);
    expect(registry.getSourceFileVersion(actual)).to.equal("1");
  });

  it("should unwrap compilation settings when passed a MinimalResolutionCacheHost", () => {
    const { registry } = setup();
    const options: ts.CompilerOptions = { target: ts.ScriptTarget.ES2015, moduleDetection: ts.ModuleDetectionKind.Force };
    const host: ts.MinimalResolutionCacheHost = {
      getCompilationSettings: () => options,
      getCompilerHost: () => undefined,
      fileExists: () => false,
      readFile: () => undefined,
    };
    const fileName = "/file.ts";
    const filePath = fileName as ts.Path;
    const key = registry.getKeyForCompilationSettings(options);
    const snapshot = ts.ScriptSnapshot.fromString("const value = 1;");

    const acquired = registry.acquireDocument(fileName, host, snapshot, "0", ts.ScriptKind.TS);
    expect(ts.isExternalModule(acquired)).to.equal(true);
    expect(acquired.languageVersion).to.equal(ts.ScriptTarget.ES2015);

    const updated = registry.updateDocument(fileName, host, ts.ScriptSnapshot.fromString("const value = 2;"), "1", ts.ScriptKind.TS);
    expect(ts.isExternalModule(updated)).to.equal(true);
    expect(updated.languageVersion).to.equal(ts.ScriptTarget.ES2015);

    const acquiredKeyed = registry.acquireDocumentWithKey("/keyed.ts", "/keyed.ts" as ts.Path, host, key, snapshot, "0", ts.ScriptKind.TS);
    expect(ts.isExternalModule(acquiredKeyed)).to.equal(true);
    expect(acquiredKeyed.languageVersion).to.equal(ts.ScriptTarget.ES2015);

    const updatedKeyed = registry.updateDocumentWithKey("/keyed.ts", "/keyed.ts" as ts.Path, host, key, snapshot, "1", ts.ScriptKind.TS);
    expect(ts.isExternalModule(updatedKeyed)).to.equal(true);
    expect(updatedKeyed.languageVersion).to.equal(ts.ScriptTarget.ES2015);
  });

  it("should forward explicit sourceFileOptions when acquiring or updating documents", () => {
    const { registry } = setup();
    const options: ts.CompilerOptions = { target: ts.ScriptTarget.ES2020, moduleDetection: ts.ModuleDetectionKind.Force };
    const snapshot = ts.ScriptSnapshot.fromString("const value = 1;");

    const withTarget = registry.acquireDocument("/target.ts", options, snapshot, "0", ts.ScriptKind.TS, ts.ScriptTarget.ES2015);
    expect(withTarget.languageVersion).to.equal(ts.ScriptTarget.ES2015);
    expect(ts.isExternalModule(withTarget)).to.equal(true);

    const withCustomOptions = registry.updateDocument("/target.ts", options, snapshot, "1", ts.ScriptKind.TS, {
      languageVersion: ts.ScriptTarget.ES2018,
      impliedNodeFormat: ts.ModuleKind.ESNext,
      setExternalModuleIndicator: () => {},
    });
    expect(withCustomOptions.languageVersion).to.equal(ts.ScriptTarget.ES2018);
    expect(withCustomOptions.impliedNodeFormat).to.equal(ts.ModuleKind.ESNext);
    expect(ts.isExternalModule(withCustomOptions)).to.equal(false);
  });

  it("should handle Auto mode, NodeNext implicit force, and JSON files", () => {
    const { fileSystem, registry } = setup();

    const mts = registry.createOrUpdateSourceFile(
      fileSystem.getStandardizedAbsolutePath("/file.mts"),
      { moduleDetection: ts.ModuleDetectionKind.Auto },
      ts.ScriptSnapshot.fromString("const value = 1;"),
      ts.ScriptKind.TS,
    );
    expect(ts.isExternalModule(mts)).to.equal(true);

    const jsx = registry.createOrUpdateSourceFile(
      fileSystem.getStandardizedAbsolutePath("/file.tsx"),
      { moduleDetection: ts.ModuleDetectionKind.Auto, jsx: ts.JsxEmit.ReactJSX },
      ts.ScriptSnapshot.fromString("const el = <div />;"),
      ts.ScriptKind.TSX,
    );
    expect(ts.isExternalModule(jsx)).to.equal(true);

    const nodeNext = registry.createOrUpdateSourceFile(
      fileSystem.getStandardizedAbsolutePath("/nodeNext.ts"),
      { module: ts.ModuleKind.NodeNext },
      ts.ScriptSnapshot.fromString("const value = 1;"),
      ts.ScriptKind.TS,
    );
    expect(ts.isExternalModule(nodeNext)).to.equal(true);

    const json = registry.createOrUpdateSourceFile(
      fileSystem.getStandardizedAbsolutePath("/data.json"),
      { moduleDetection: ts.ModuleDetectionKind.Force },
      ts.ScriptSnapshot.fromString(`{"a": 1}`),
      ts.ScriptKind.JSON,
    );
    expect(ts.isExternalModule(json)).to.equal(false);
  });

  it("should clear cached source files", () => {
    const { fileSystem, registry } = setup();
    const fileName = fileSystem.getStandardizedAbsolutePath("/file.ts");
    const first = registry.createOrUpdateSourceFile(fileName, {}, ts.ScriptSnapshot.fromString("const a = 1;"), ts.ScriptKind.TS);
    const updated = registry.createOrUpdateSourceFile(fileName, {}, ts.ScriptSnapshot.fromString("const a = 2;"), ts.ScriptKind.TS);
    expect(registry.getSourceFileVersion(first)).to.equal("0");
    expect(registry.getSourceFileVersion(updated)).to.equal("1");

    registry.clear();

    const recreated = registry.createOrUpdateSourceFile(fileName, {}, ts.ScriptSnapshot.fromString("const a = 2;"), ts.ScriptKind.TS);
    expect(registry.getSourceFileVersion(recreated)).to.equal("0");
    expect(recreated).to.not.equal(updated);
  });

  describe("impliedNodeFormat", () => {
    for (const module of [ts.ModuleKind.Node16, ts.ModuleKind.Node18, ts.ModuleKind.Node20, ts.ModuleKind.NodeNext]) {
      it(`should infer impliedNodeFormat from package.json and file extensions under ${ts.ModuleKind[module]}`, () => {
        const { fileSystem, registry } = setup();
        fileSystem.writeFileSync(fileSystem.getStandardizedAbsolutePath("/esm/package.json"), JSON.stringify({ type: "module" }));
        fileSystem.writeFileSync(fileSystem.getStandardizedAbsolutePath("/cjs/package.json"), JSON.stringify({ type: "commonjs" }));
        const options: ts.CompilerOptions = { module };

        const cases: [string, ts.ScriptKind, ts.ResolutionMode][] = [
          ["/esm/file.ts", ts.ScriptKind.TS, ts.ModuleKind.ESNext],
          ["/cjs/file.ts", ts.ScriptKind.TS, ts.ModuleKind.CommonJS],
          ["/file.ts", ts.ScriptKind.TS, ts.ModuleKind.CommonJS],
          ["/file.mts", ts.ScriptKind.TS, ts.ModuleKind.ESNext],
          ["/file.d.mts", ts.ScriptKind.TS, ts.ModuleKind.ESNext],
          ["/esm/file.cts", ts.ScriptKind.TS, ts.ModuleKind.CommonJS],
          ["/esm/file.d.cts", ts.ScriptKind.TS, ts.ModuleKind.CommonJS],
          ["/esm/data.json", ts.ScriptKind.JSON, undefined],
        ];
        for (const [path, scriptKind, expectedFormat] of cases) {
          const text = scriptKind === ts.ScriptKind.JSON ? `{"a": 1}` : "export const value = 1;";
          const sf = registry.createOrUpdateSourceFile(
            fileSystem.getStandardizedAbsolutePath(path),
            options,
            ts.ScriptSnapshot.fromString(text),
            scriptKind,
          );
          expect(sf.impliedNodeFormat, path).to.equal(expectedFormat);
        }
      });
    }

    it("should infer impliedNodeFormat from an unsaved in-memory package.json in the registry", () => {
      const { fileSystem, registry } = setup();
      const options: ts.CompilerOptions = { module: ts.ModuleKind.NodeNext };
      const packageJsonPath = fileSystem.getStandardizedAbsolutePath("/esm/package.json");
      const filePath = fileSystem.getStandardizedAbsolutePath("/esm/file.ts");

      registry.createOrUpdateSourceFile(packageJsonPath, options, ts.ScriptSnapshot.fromString(`{"type": "module"}`), ts.ScriptKind.JSON);
      expect(fileSystem.fileExistsSync(packageJsonPath)).to.equal(false);

      const esmFile = registry.createOrUpdateSourceFile(filePath, options, ts.ScriptSnapshot.fromString("export const a = 1;"), ts.ScriptKind.TS);
      expect(esmFile.impliedNodeFormat).to.equal(ts.ModuleKind.ESNext);

      registry.createOrUpdateSourceFile(packageJsonPath, options, ts.ScriptSnapshot.fromString(`{"type": "commonjs"}`), ts.ScriptKind.JSON);
      const cjsFile = registry.createOrUpdateSourceFile(filePath, options, ts.ScriptSnapshot.fromString("export const a = 2;"), ts.ScriptKind.TS);
      expect(cjsFile.impliedNodeFormat).to.equal(ts.ModuleKind.CommonJS);
    });

    it("should use impliedNodeFormat for moduleDetection Auto under NodeNext", () => {
      const { fileSystem, registry } = setup();
      fileSystem.writeFileSync(fileSystem.getStandardizedAbsolutePath("/esm/package.json"), JSON.stringify({ type: "module" }));
      fileSystem.writeFileSync(fileSystem.getStandardizedAbsolutePath("/cjs/package.json"), JSON.stringify({ type: "commonjs" }));
      const options: ts.CompilerOptions = { module: ts.ModuleKind.NodeNext, moduleDetection: ts.ModuleDetectionKind.Auto };

      const esmFile = registry.createOrUpdateSourceFile(
        fileSystem.getStandardizedAbsolutePath("/esm/script.ts"),
        options,
        ts.ScriptSnapshot.fromString("const value = 1;"),
        ts.ScriptKind.TS,
      );
      expect(esmFile.impliedNodeFormat).to.equal(ts.ModuleKind.ESNext);
      expect(ts.isExternalModule(esmFile)).to.equal(true);

      const cjsFile = registry.createOrUpdateSourceFile(
        fileSystem.getStandardizedAbsolutePath("/cjs/script.ts"),
        options,
        ts.ScriptSnapshot.fromString("const value = 1;"),
        ts.ScriptKind.TS,
      );
      expect(cjsFile.impliedNodeFormat).to.equal(ts.ModuleKind.CommonJS);
      expect(ts.isExternalModule(cjsFile)).to.equal(false);
    });

    it("should use MinimalResolutionCacheHost and honor explicit impliedNodeFormat overrides", () => {
      const { fileSystem, registry } = setup();
      const options: ts.CompilerOptions = { module: ts.ModuleKind.NodeNext };
      let packageJsonCacheRequested = false;
      const resolutionCache = ts.createModuleResolutionCache("/", fileName => fileName, options);
      const host: ts.MinimalResolutionCacheHost = {
        getCompilationSettings: () => options,
        getCompilerHost: () => ({
          getModuleResolutionCache: () => ({
            ...resolutionCache,
            getPackageJsonInfoCache: () => {
              packageJsonCacheRequested = true;
              return resolutionCache.getPackageJsonInfoCache();
            },
          }),
        } as ts.CompilerHost),
        fileExists: path => path === "/host-esm/package.json",
        readFile: path => path === "/host-esm/package.json" ? `{"type": "module"}` : undefined,
      };
      const snapshot = ts.ScriptSnapshot.fromString("export const value = 1;");

      const acquired = registry.acquireDocument("/host-esm/file.ts", host, snapshot, "0", ts.ScriptKind.TS);
      expect(acquired.impliedNodeFormat).to.equal(ts.ModuleKind.ESNext);
      expect(packageJsonCacheRequested).to.equal(true);

      const updated = registry.updateDocument("/host-esm/file.ts", host, ts.ScriptSnapshot.fromString("export const value = 2;"), "1", ts.ScriptKind.TS);
      expect(updated.impliedNodeFormat).to.equal(ts.ModuleKind.ESNext);

      const explicitUndefined = registry.updateDocument("/host-esm/file.ts", host, snapshot, "2", ts.ScriptKind.TS, {
        languageVersion: ts.ScriptTarget.ES2020,
        impliedNodeFormat: undefined,
      });
      expect(explicitUndefined.impliedNodeFormat).to.equal(undefined);

      fileSystem.writeFileSync(fileSystem.getStandardizedAbsolutePath("/cjs/package.json"), JSON.stringify({ type: "commonjs" }));
      const explicitEsm = registry.acquireDocument("/cjs/file.ts", options, snapshot, "0", ts.ScriptKind.TS, {
        languageVersion: ts.ScriptTarget.ES2020,
        impliedNodeFormat: ts.ModuleKind.ESNext,
      });
      expect(explicitEsm.impliedNodeFormat).to.equal(ts.ModuleKind.ESNext);
    });

    it("should recreate acquired document with unchanged version when impliedNodeFormat changes", () => {
      const { fileSystem, registry } = setup();
      const options: ts.CompilerOptions = { module: ts.ModuleKind.NodeNext };
      const snapshot = ts.ScriptSnapshot.fromString("export const value = 1;");

      const initial = registry.acquireDocument("/esm/file.ts", options, snapshot, "0", ts.ScriptKind.TS);
      expect(initial.impliedNodeFormat).to.equal(ts.ModuleKind.CommonJS);

      fileSystem.writeFileSync(fileSystem.getStandardizedAbsolutePath("/esm/package.json"), JSON.stringify({ type: "module" }));
      const refreshed = registry.acquireDocument("/esm/file.ts", options, snapshot, "0", ts.ScriptKind.TS);
      expect(refreshed).to.not.equal(initial);
      expect(refreshed.impliedNodeFormat).to.equal(ts.ModuleKind.ESNext);

      const explicitCjs = registry.updateDocument("/esm/file.ts", options, snapshot, "0", ts.ScriptKind.TS, {
        languageVersion: ts.ScriptTarget.ES2020,
        impliedNodeFormat: ts.ModuleKind.CommonJS,
      });
      expect(explicitCjs).to.not.equal(refreshed);
      expect(explicitCjs.impliedNodeFormat).to.equal(ts.ModuleKind.CommonJS);

      const reused = registry.acquireDocument("/esm/file.ts", options, snapshot, "0", ts.ScriptKind.TS, {
        languageVersion: ts.ScriptTarget.ES2020,
        impliedNodeFormat: ts.ModuleKind.CommonJS,
      });
      expect(reused).to.equal(explicitCjs);
    });

    it("should default ambiguous modules in a nested package.json without type to CommonJS", () => {
      const { fileSystem, registry } = setup();
      fileSystem.writeFileSync(fileSystem.getStandardizedAbsolutePath("/package.json"), JSON.stringify({ type: "module" }));
      fileSystem.writeFileSync(fileSystem.getStandardizedAbsolutePath("/nested/package.json"), JSON.stringify({ name: "nested" }));

      const nested = registry.createOrUpdateSourceFile(
        fileSystem.getStandardizedAbsolutePath("/nested/file.ts"),
        { module: ts.ModuleKind.NodeNext },
        ts.ScriptSnapshot.fromString("export const value = 1;"),
        ts.ScriptKind.TS,
      );
      expect(nested.impliedNodeFormat).to.equal(ts.ModuleKind.CommonJS);
    });

    it("should use explicit impliedNodeFormat in createOrUpdateSourceFile without consulting the file system", () => {
      const { fileSystem, registry } = setup();
      let fileExistsCalls = 0;
      const originalFileExistsSync = fileSystem.fileExistsSync.bind(fileSystem);
      fileSystem.fileExistsSync = filePath => {
        fileExistsCalls++;
        return originalFileExistsSync(filePath);
      };

      const sf = registry.createOrUpdateSourceFile(
        fileSystem.getStandardizedAbsolutePath("/esm/file.ts"),
        { module: ts.ModuleKind.NodeNext },
        ts.ScriptSnapshot.fromString("export const value = 1;"),
        ts.ScriptKind.TS,
        {
          languageVersion: ts.ScriptTarget.Latest,
          impliedNodeFormat: ts.ModuleKind.ESNext,
        },
      );
      expect(sf.impliedNodeFormat).to.equal(ts.ModuleKind.ESNext);
      expect(fileExistsCalls).to.equal(0);
    });

    it("should handle null sourceFileOptions safely", () => {
      const { fileSystem, registry } = setup();
      fileSystem.writeFileSync(fileSystem.getStandardizedAbsolutePath("/esm/package.json"), JSON.stringify({ type: "module" }));
      const sf = registry.acquireDocument(
        "/esm/file.ts",
        { module: ts.ModuleKind.NodeNext },
        ts.ScriptSnapshot.fromString("export const value = 1;"),
        "0",
        ts.ScriptKind.TS,
        null as any,
      );
      expect(sf.impliedNodeFormat).to.equal(ts.ModuleKind.ESNext);
    });
  });
});
