import {
  CompilerOptions,
  errors,
  FileSystemHost,
  FileUtils,
  InMemoryFileSystemHost,
  ModuleKind,
  ModuleResolutionKind,
  nameof,
  ResolutionHosts,
  ScriptKind,
  ScriptTarget,
  StandardizedFilePath,
  SyntaxKind,
  ts,
} from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import { readdirSync, readFileSync } from "node:fs";
import { EOL } from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ClassDeclaration,
  CommentStatement,
  EmitResult,
  FunctionDeclaration,
  Identifier,
  InterfaceDeclaration,
  JSDoc,
  MemoryEmitResult,
  ModuleDeclaration,
  Node,
  NumericLiteral,
  SourceFile,
  SyntaxList,
  VariableDeclaration,
} from "../compiler";
import { ExtendedParser } from "../compiler/ast/utils";
import { IndentationText } from "../options";
import { Project, ProjectOptions } from "../Project";
import { SourceFileStructure, StructureKind } from "../structures";
import { MakeRequired } from "../typings";
import { OptionalKindAndTrivia } from "./compiler/testHelpers";
import * as testHelpers from "./testHelpers";

const { hasParsedTokens } = ExtendedParser;

console.log("");
console.log("TypeScript version: " + ts.getVersion());

describe("Project", () => {
  describe("constructor", () => {
    it("should set the manipulation settings if provided", () => {
      const project = new Project({
        manipulationSettings: {
          indentationText: IndentationText.EightSpaces,
        },
      });

      expect(project.manipulationSettings.getIndentationText()).to.equal(IndentationText.EightSpaces);
    });

    it("should add the files from tsconfig.json by default with the target in the tsconfig.json", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("tsconfig.json", `{ "compilerOptions": { "rootDir": "test", "target": "ES2015" }, "include": ["test"] }`);
      fileSystem.writeFileSync("/otherFile.ts", "");
      fileSystem.writeFileSync("/test/file.ts", "");
      fileSystem.writeFileSync("/test/test2/file2.ts", "");
      const project = new Project({ tsConfigFilePath: "tsconfig.json", fileSystem });
      expect(project.getSourceFiles().map(s => s.getFilePath()).sort()).to.deep.equal(["/test/file.ts", "/test/test2/file2.ts"].sort());
      expect(project.getSourceFiles().map(s => s.getLanguageVersion())).to.deep.equal([ScriptTarget.ES2015, ScriptTarget.ES2015]);
    });

    it("should add the files from tsconfig.json by default and also take into account the passed in compiler options", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("tsconfig.json", `{ "compilerOptions": { "target": "ES2015" } }`);
      fileSystem.writeFileSync("/otherFile.ts", "");
      fileSystem.writeFileSync("/test/file.ts", "");
      fileSystem.writeFileSync("/test/test2/file2.ts", "");
      const project = new Project({ tsConfigFilePath: "tsconfig.json", compilerOptions: { rootDir: "/test/test2" }, fileSystem });
      expect(project.getSourceFiles().map(s => s.getFilePath()).sort()).to.deep.equal(["/otherFile.ts", "/test/file.ts", "/test/test2/file2.ts"].sort());
    });

    it("should discover js and jsx files from tsconfig.json when compilerOptions enables allowJs", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("tsconfig.json", `{ "compilerOptions": { "target": "ES5" } }`);
      fileSystem.writeFileSync("/index.ts", "");
      fileSystem.writeFileSync("/helper.js", "");
      fileSystem.writeFileSync("/sub/component.jsx", "");
      const project = new Project({ tsConfigFilePath: "tsconfig.json", compilerOptions: { allowJs: true }, fileSystem });
      expect(project.getSourceFiles().map(s => s.getFilePath()).sort()).to.deep.equal(["/helper.js", "/index.ts", "/sub/component.jsx"]);
    });

    it("should exclude js files from tsconfig.json when compilerOptions disables allowJs", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("tsconfig.json", `{ "compilerOptions": { "allowJs": true } }`);
      fileSystem.writeFileSync("/index.ts", "");
      fileSystem.writeFileSync("/helper.js", "");
      const project = new Project({ tsConfigFilePath: "tsconfig.json", compilerOptions: { allowJs: false }, fileSystem });
      expect(project.getSourceFiles().map(s => s.getFilePath()).sort()).to.deep.equal(["/index.ts"]);
    });

    it("should take into account defaultCompilerOptions when discovering files from tsconfig.json", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("tsconfig.json", `{ "compilerOptions": { "target": "ES5" } }`);
      fileSystem.writeFileSync("/index.ts", "");
      fileSystem.writeFileSync("/helper.js", "");
      const project = new Project({ tsConfigFilePath: "tsconfig.json", defaultCompilerOptions: { allowJs: true }, fileSystem });
      expect(project.getSourceFiles().map(s => s.getFilePath()).sort()).to.deep.equal(["/helper.js", "/index.ts"]);
    });

    it("should exclude compilerOptions outDir when discovering files from tsconfig.json", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("tsconfig.json", `{ "compilerOptions": { "target": "ES5" } }`);
      fileSystem.writeFileSync("/src/index.ts", "");
      fileSystem.writeFileSync("/dist/out.ts", "");
      const project = new Project({ tsConfigFilePath: "tsconfig.json", compilerOptions: { outDir: "dist" }, fileSystem });
      expect(project.getSourceFiles().map(s => s.getFilePath()).sort()).to.deep.equal(["/src/index.ts"]);
    });

    it("should not add the files from tsconfig.json when specifying not to", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("tsconfig.json", `{ "compilerOptions": { "rootDir": "test", "target": "ES2015" } }`);
      fileSystem.writeFileSync("/test/file.ts", "");
      fileSystem.writeFileSync("/test/test2/file2.ts", "");
      const project = new Project({ tsConfigFilePath: "tsconfig.json", skipAddingFilesFromTsConfig: true, fileSystem });
      expect(project.getSourceFiles().map(s => s.getFilePath()).sort()).to.deep.equal([]);
    });

    it("should resolve dependencies by default", () => {
      const { project, initialFiles, resolvedFiles } = fileDependencyResolutionSetup();
      expect(project.getSourceFiles().map(s => s.getFilePath())).to.deep.equal([...initialFiles, ...resolvedFiles]);
    });

    describe(nameof<ProjectOptions>("skipFileDependencyResolution"), () => {
      it("should not skip dependency resolution when false", () => {
        const { project, initialFiles, resolvedFiles } = fileDependencyResolutionSetup({ skipFileDependencyResolution: false });
        expect(project.getSourceFiles().map(s => s.getFilePath())).to.deep.equal([...initialFiles, ...resolvedFiles]);
      });

      it("should skip dependency resolution when specified", () => {
        const { project, initialFiles } = fileDependencyResolutionSetup({ skipFileDependencyResolution: true });
        expect(project.getSourceFiles().map(s => s.getFilePath())).to.deep.equal(initialFiles);
      });
    });

    describe("custom module resolution", () => {
      it("should not throw when reading the compiler options outside a method", () => {
        expect(() =>
          new Project({
            useInMemoryFileSystem: true,
            resolutionHost: getCompilerOptions => {
              expect(getCompilerOptions()).to.deep.equal({ allowJs: true });
              return {};
            },
            compilerOptions: {
              allowJs: true,
            },
          })
        ).to.not.throw();
      });

      // The host is asked about one specifier at a time and answers where it
      // points, so a Deno-style host rewrites rather than resolving: dropping the
      // `.ts` says where to look and the compiler still decides how. It no longer
      // receives a module resolution host, because it no longer resolves itself.
      function setup(resolutionHost: ProjectOptions["resolutionHost"] = ResolutionHosts.deno) {
        const project = new Project({ useInMemoryFileSystem: true, resolutionHost });

        const testFile = project.createSourceFile("/Test.ts", "export class Test {}");
        const mainFile = project.createSourceFile("/main.ts", `import { Test } from "./Test.ts";\n\nconst test = new Test();`);
        return { project, testFile, mainFile };
      }

      it("should support when the file exists only in the project", () => {
        const { mainFile } = setup();
        const importDec = mainFile.getImportDeclarationOrThrow("./Test.ts");
        expect(importDec.getModuleSpecifierSourceFile()).to.not.be.undefined;
      });

      // What the host is actually for. tsgo finds the file behind `./Test.ts`
      // either way — resolution is not the part that needs help — but it rejects
      // the specifier as written unless `allowImportingTsExtensions` is on, and
      // that option demands `noEmit`. Rewriting the specifier means the rule never
      // applies, so this is the assertion that fails with the host removed.
      it("should accept a .ts specifier that the compiler would reject", () => {
        const { project } = setup();
        expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([]);
      });

      it("should be the host doing that, not the compiler", () => {
        const project = new Project({ useInMemoryFileSystem: true });
        project.createSourceFile("/Test.ts", "export class Test {}");
        project.createSourceFile(
          "/main.ts",
          `import { Test } from "./Test.ts";

const test = new Test();`,
        );
        // 5097: an import path can only end with .ts when allowImportingTsExtensions is enabled
        expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([5097]);
      });

      it("should support when the file exists only on disk", () => {
        const { mainFile, testFile } = setup();
        testFile.saveSync();
        testFile.forget();
        const importDec = mainFile.getImportDeclarationOrThrow("./Test.ts");
        expect(importDec.getModuleSpecifierSourceFile()).to.not.be.undefined;
      });

      it("should support when renaming with the language service", () => {
        const { project, mainFile, testFile } = setup();
        testFile.getClassOrThrow("Test").rename("NewClass");
        expect(mainFile.getFullText()).to.equal(`import { NewClass } from "./Test.ts";\n\nconst test = new NewClass();`);
        // the language service resolved through the host too, or the rewritten
        // specifier would have been rejected here the way it is above
        expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([]);
      });

      it("should tell a host how the containing file imports", () => {
        // the compiler may ask about the same specifier more than once, so this
        // records the answer per specifier rather than a call log
        const seen = new Map<string, ModuleKind | undefined>();
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: { moduleResolution: ModuleResolutionKind.NodeNext, module: ModuleKind.NodeNext },
          resolutionHost: () => ({
            resolveModuleName: ({ moduleName, resolutionMode }) => {
              seen.set(moduleName, resolutionMode);
              return undefined;
            },
          }),
        });
        project.createSourceFile("/dep.mts", "export const a = 1;");
        project.createSourceFile("/dep2.cts", "export const b = 1;");
        project.createSourceFile("/esm.mts", `import { a } from "./dep.mjs";`);
        project.createSourceFile("/cjs.cts", `import { b } from "./dep2.cjs";`);
        project.getPreEmitDiagnostics();
        expect(seen.get("./dep.mjs")).to.equal(ModuleKind.ESNext);
        expect(seen.get("./dep2.cjs")).to.equal(ModuleKind.CommonJS);
      });

      it("should let a host resolve a specifier outright", () => {
        const { mainFile } = setup(() => ({
          resolveModuleName: ({ moduleName }) => moduleName === "alias" ? { resolvedFileName: "/Test.ts" } : undefined,
        }));
        const aliased = mainFile.getSourceFile().getProject().createSourceFile("/other.ts", `import { Test } from "alias";`);
        expect(aliased.getImportDeclarationOrThrow("alias").getModuleSpecifierSourceFile()?.getFilePath()).to.equal("/Test.ts");
      });
    });

    describe(nameof<ProjectOptions>("skipLoadingLibFiles"), () => {
      it("should not skip loading lib files when empty", () => {
        const project = new Project({ useInMemoryFileSystem: true });
        const sourceFile = project.createSourceFile("test.ts", "const t: String = '';");
        expect(project.getPreEmitDiagnostics().length).to.equal(0);

        const varDeclType = sourceFile.getVariableDeclarationOrThrow("t").getType();
        const stringDec = varDeclType.getSymbolOrThrow().getDeclarations()[0];
        // the compiler's own copy, which is inside the wasm module rather than on
        // the project's file system
        expect(stringDec.getSourceFile().getFilePath()).to.equal("bundled:///libs/lib.es5.d.ts");
      });

      it("should skip loading lib files when true", () => {
        const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
        const sourceFile = project.createSourceFile("test.ts", "const t: String = '';");
        expect(project.getPreEmitDiagnostics().length).to.equal(11);

        const varDeclType = sourceFile.getVariableDeclarationOrThrow("t").getType();
        expect(varDeclType.getSymbol()).to.be.undefined;
      });

      it("should throw when providing skipLoadingLibFiles and a libFolderPath", async () => {
        expect(() => new Project({ skipLoadingLibFiles: true, libFolderPath: "/" }))
          .to.throw("Cannot set skipLoadingLibFiles to true when libFolderPath is provided.");
      });
    });

    describe(nameof<ProjectOptions>("libFolderPath"), () => {
      it("should support specifying a different folder for the lib files", () => {
        const fileSystem = new InMemoryFileSystemHost();
        writeLibFiles(fileSystem, "/other");
        const project = new Project({ fileSystem, libFolderPath: "/other" });
        const sourceFile = project.createSourceFile("test.ts", "const t: String = '';");
        expect(project.getPreEmitDiagnostics().length).to.equal(0);

        const varDeclType = sourceFile.getVariableDeclarationOrThrow("t").getType();
        const stringDec = varDeclType.getSymbolOrThrow().getDeclarations()[0];
        expect(stringDec.getSourceFile().getFilePath()).to.equal("/other/lib.es5.d.ts");
      });
    });
  });

  describe("module detection", () => {
    const duplicateDeclarations = { "/a.ts": "const value = 1;", "/b.ts": "const value = 2;" };

    function setup(files: Record<string, string>, mode: ts.ModuleDetectionKind) {
      const options = { module: ts.ModuleKind.ESNext, moduleDetection: mode, types: [], skipLibCheck: true };
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: options });
      for (const [fileName, text] of Object.entries(files))
        project.createSourceFile(fileName, text);
      return { project, options };
    }

    for (const mode of [ts.ModuleDetectionKind.Force, ts.ModuleDetectionKind.Legacy]) {
      it(`should report duplicate declarations like native TypeScript in ${ts.ModuleDetectionKind[mode]} mode`, () => {
        const { project } = setup(duplicateDeclarations, mode);
        const expected = mode === ts.ModuleDetectionKind.Force ? [] : [2451, 2451];

        expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal(expected);
      });
    }

    it("should diagnose an unimported type from another forced module like native TypeScript", () => {
      const files = { "/a.ts": "interface Shared { value: number }", "/b.ts": "const item: Shared = { value: 1 };" };
      const { project } = setup(files, ts.ModuleDetectionKind.Force);

      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([2304]);
    });

    it("should preserve declaration-file globals in Force mode", () => {
      const files = { "/global.d.ts": "interface Global { value: number }", "/a.ts": "const item: Global = { value: 1 };" };
      const { project } = setup(files, ts.ModuleDetectionKind.Force);

      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([]);
      expect(ts.isExternalModule(project.getSourceFileOrThrow("global.d.ts").compilerNode)).to.equal(false);
    });

    it("should preserve forced module isolation after manipulating an already checked source file", () => {
      const { project } = setup(duplicateDeclarations, ts.ModuleDetectionKind.Force);
      project.getPreEmitDiagnostics(); // warm the program before reparsing
      const sourceFile = project.getSourceFileOrThrow("a.ts");
      const declaration = sourceFile.getVariableDeclarationOrThrow("value");
      declaration.setInitializer("3");

      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([]);
      expect(ts.isExternalModule(sourceFile.compilerNode)).to.equal(true);
      expect(declaration).to.equal(sourceFile.getVariableDeclarationOrThrow("value"));
    });

    const transitions = [
      [ts.ModuleDetectionKind.Legacy, ts.ModuleDetectionKind.Force],
      [ts.ModuleDetectionKind.Force, ts.ModuleDetectionKind.Legacy],
    ];
    for (const [from, to] of transitions) {
      it(`should reclassify warmed source files when changing from ${ts.ModuleDetectionKind[from]} to ${ts.ModuleDetectionKind[to]}`, () => {
        const { project } = setup(duplicateDeclarations, from);
        project.getPreEmitDiagnostics();
        const sourceFile = project.getSourceFileOrThrow("a.ts");
        project.getProgram().getSemanticDiagnostics(sourceFile);
        const declaration = sourceFile.getVariableDeclarationOrThrow("value");
        project.compilerOptions.set({ moduleDetection: to });
        const expected = to === ts.ModuleDetectionKind.Force ? [] : [2451, 2451];

        expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal(expected);
        expect(ts.isExternalModule(sourceFile.compilerNode)).to.equal(to === ts.ModuleDetectionKind.Force);
        expect(project.getProgram().getSemanticDiagnostics(sourceFile).map(d => d.getCode()))
          .to.deep.equal(to === ts.ModuleDetectionKind.Force ? [] : [2451]);
        expect(declaration).to.equal(sourceFile.getVariableDeclarationOrThrow("value"));
      });
    }

    it("should honor moduleDetection force loaded from tsconfig.json", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([
        {
          filePath: "/tsconfig.json",
          text: JSON.stringify({
            compilerOptions: {
              module: "esnext",
              moduleDetection: "force",
              skipLibCheck: true,
              types: [],
            },
          }),
        },
        { filePath: "/a.ts", text: "const value = 1;" },
        { filePath: "/b.ts", text: "const value = 2;" },
      ]);
      const project = new Project({ fileSystem, tsConfigFilePath: "/tsconfig.json" });

      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([]);
      expect(ts.isExternalModule(project.getSourceFileOrThrow("/a.ts").compilerNode)).to.equal(true);
    });

    it("should treat files as modules under module NodeNext when moduleDetection is omitted", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        compilerOptions: { module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext, types: [], skipLibCheck: true },
      });
      const sfA = project.createSourceFile("/a.ts", "const value = 1;");
      project.createSourceFile("/b.ts", "const value = 2;");

      expect(ts.isExternalModule(sfA.compilerNode)).to.equal(true);
      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([]);
    });

    it("should not crash when reclassifying top-level await with wrapped nodes", () => {
      {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: { module: ts.ModuleKind.ESNext, moduleDetection: ts.ModuleDetectionKind.Legacy, types: [], skipLibCheck: true },
        });
        const sourceFile = project.createSourceFile("/a.ts", "const x = await (1);\nawait !x;");
        const callExpr = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression);
        sourceFile.getDescendants();

        project.compilerOptions.set({ moduleDetection: ts.ModuleDetectionKind.Force });

        expect(callExpr.wasForgotten()).to.be.true;
        expect(sourceFile.getDescendantsOfKind(SyntaxKind.AwaitExpression).length).to.equal(2);
        expect(ts.isExternalModule(sourceFile.compilerNode)).to.equal(true);
      }
      {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: { module: ts.ModuleKind.ESNext, types: [], skipLibCheck: true },
        });
        const sourceFile = project.createSourceFile("/a.ts", "const x = await (1);");
        const callExpr = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression);
        sourceFile.getDescendants();

        sourceFile.move("/a.mts");

        expect(callExpr.wasForgotten()).to.be.true;
        expect(sourceFile.getDescendantsOfKind(SyntaxKind.AwaitExpression).length).to.equal(1);
        expect(ts.isExternalModule(sourceFile.compilerNode)).to.equal(true);
      }
    });
  });

  describe(nameof<Project>("resolveSourceFileDependencies"), () => {
    it("should resolve file dependencies once specified", () => {
      const { project, initialFiles, resolvedFiles } = fileDependencyResolutionSetup({ skipFileDependencyResolution: true });
      expect(project.getSourceFiles().map(s => s.getFilePath())).to.deep.equal([...initialFiles]);
      const result = project.resolveSourceFileDependencies();
      expect(result.map(s => s.getFilePath())).to.deep.equal(resolvedFiles);
      assertHasSourceFiles(project, [...initialFiles, ...resolvedFiles]);
    });

    // a resolved file is wrapped straight off the program rather than read back in,
    // and the compiler strips a byte order mark without reporting that it did
    it("should keep the byte order mark of a resolved file", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([
        { filePath: "/dep.ts", text: "﻿export const dep = 1;\n" },
        { filePath: "/main.ts", text: `import { dep } from "./dep";\nconst a = dep;\n` },
      ]);
      const project = new Project({ fileSystem, compilerOptions: { noLib: true } });
      project.addSourceFileAtPath("/main.ts");
      project.resolveSourceFileDependencies();

      const dep = project.getSourceFileOrThrow("/dep.ts");
      dep.addStatements("export const two = 2;");
      dep.saveSync();
      expect(fileSystem.readFileSync("/dep.ts").charCodeAt(0)).to.equal(0xFEFF);
    });

    it("should not resolve file dependencies until called", () => {
      const {
        project,
        initialFiles,
        resolvedFiles,
        initialDirectories,
        resolvedDirectories,
      } = fileDependencyResolutionSetup({ skipFileDependencyResolution: true });
      expect(project.getSourceFiles().map(s => s.getFilePath())).to.deep.equal([...initialFiles], "initial");
      project.getSourceFiles()[0].addStatements("console.log(5);");
      project.getProgram().compilerObject; // force the program to be created
      expect(project.getSourceFiles().map(s => s.getFilePath())).to.deep.equal([...initialFiles], "after add");
      const result = project.resolveSourceFileDependencies();
      expect(result.map(s => s.getFilePath())).to.deep.equal(resolvedFiles);
      assertHasSourceFiles(project, [...initialFiles, ...resolvedFiles]);
      assertHasDirectories(project, [...initialDirectories, ...resolvedDirectories]);
    });

    it("should resolve the files in node_modules if the node_modules folder is in the project", () => {
      const {
        project,
        initialFiles,
        resolvedFiles,
        nodeModuleFiles,
        initialDirectories,
        resolvedDirectories,
        nodeModuleDirectories,
      } = fileDependencyResolutionSetup({ skipFileDependencyResolution: true });

      expect(project.getSourceFiles().map(s => s.getFilePath())).to.deep.equal([...initialFiles], "initial");
      project.addDirectoryAtPath("/node_modules");
      const result = project.resolveSourceFileDependencies();
      expect(result.map(s => s.getFilePath())).to.deep.equal([...resolvedFiles, ...nodeModuleFiles]);
      assertHasSourceFiles(project, [...initialFiles, ...resolvedFiles, ...nodeModuleFiles]);
      assertHasDirectories(project, [...initialDirectories, ...resolvedDirectories, ...nodeModuleDirectories]);
    });

    it("should resolve the files in node_modules if a directory between the file and node_modules is in the project", () => {
      const {
        project,
        initialFiles,
        resolvedFiles,
        nodeModuleFiles,
        initialDirectories,
        resolvedDirectories,
      } = fileDependencyResolutionSetup({ skipFileDependencyResolution: true });
      project.addDirectoryAtPath("/node_modules/library");
      const result = project.resolveSourceFileDependencies();

      expect(result.map(s => s.getFilePath())).to.deep.equal([...resolvedFiles, ...nodeModuleFiles]);
      assertHasSourceFiles(project, [...initialFiles, ...resolvedFiles, ...nodeModuleFiles]);
      assertHasDirectories(project, [...initialDirectories, ...resolvedDirectories, "/node_modules/library"]);
    });

    it("should not promote dependency files when a glob matches an existing source beside node_modules", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/app/main.ts", "/// <reference path='node_modules/library/index.d.ts' />");
      fileSystem.writeFileSync("/app/node_modules/library/index.d.ts", "");
      fileSystem.mkdirSync("/app/ordinary");
      fileSystem.writeFileSync("/app/tsconfig.json", JSON.stringify({ files: ["main.ts"] }));
      const project = new Project({ fileSystem, tsConfigFilePath: "/app/tsconfig.json", skipLoadingLibFiles: true });

      const sourceFiles = project.addSourceFilesAtPaths("/app/*.ts");
      expect(sourceFiles.map(file => file.getFilePath())).to.deep.equal(["/app/main.ts"]);
      expect(project.resolveSourceFileDependencies().map(file => file.getFilePath())).to.deep.equal([]);
      assertHasSourceFiles(project, ["/app/main.ts"]);
      assertHasDirectories(project, ["/app", "/app/ordinary"]);
    });

    it("should ignore handle nested node_modules directories", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/node_modules/first.d.ts", "");
      fileSystem.writeFileSync("/node_modules/library/node_modules/second.d.ts", "");
      fileSystem.writeFileSync(
        "/main.ts",
        "/// <reference path='node_modules/first.d.ts' />\n/// <reference path='node_modules/library/node_modules/second.d.ts' />",
      );

      const project = new Project({ fileSystem, skipLoadingLibFiles: true });
      project.addSourceFileAtPath("/main.ts");
      project.resolveSourceFileDependencies();
      assertHasSourceFiles(project, ["/main.ts"]);
      assertHasDirectories(project, ["/"]);

      project.addDirectoryAtPath("node_modules");
      assertHasSourceFiles(project, ["/main.ts"]);
      assertHasDirectories(project, ["/", "/node_modules"]);

      project.resolveSourceFileDependencies();
      assertHasSourceFiles(project, ["/main.ts", "/node_modules/first.d.ts"]);
      assertHasDirectories(project, ["/", "/node_modules"]);

      project.addDirectoryAtPath("/node_modules/library/node_modules");
      project.resolveSourceFileDependencies();
      assertHasSourceFiles(project, ["/main.ts", "/node_modules/first.d.ts", "/node_modules/library/node_modules/second.d.ts"]);
      assertHasDirectories(project, ["/", "/node_modules", "/node_modules/library", "/node_modules/library/node_modules"]);
    });

    it("should not mark symlinked external library files outside node_modules as in project", () => {
      const { project } = symlinkMonorepoSetup();

      assertHasSourceFiles(project, ["/monorepo/package-b/index.ts", "/monorepo/package-b/local.ts"]);
      assertHasDirectories(project, ["/monorepo/package-b"]);

      const depFile = project.getSourceFileOrThrow("/monorepo/package-a/dependency.ts");
      const helperFile = project.getSourceFileOrThrow("/monorepo/package-a/sub/helper.ts");
      expect(depFile.isFromExternalLibrary()).to.be.true;
      expect(helperFile.isFromExternalLibrary()).to.be.true;
      expect(depFile.isInNodeModules()).to.be.false;
      expect(
        project.getSourceFileOrThrow("/monorepo/package-b/index.ts").getImportDeclarations()[0].getModuleSpecifierSourceFileOrThrow().getFilePath(),
      ).to.equal("/monorepo/package-a/dependency.ts");
    });

    it("should not mark symlinked external library files as in project after program reset before resolution", () => {
      const { project } = symlinkMonorepoSetup({ skipFileDependencyResolution: true });

      project.getProgram().compilerObject;
      project.getSourceFileOrThrow("/monorepo/package-b/index.ts").addStatements("export const extra = 2;");

      const resolved = project.resolveSourceFileDependencies();
      expect(resolved.map(f => f.getFilePath())).to.deep.equal(["/monorepo/package-b/local.ts"]);
      assertHasSourceFiles(project, ["/monorepo/package-b/index.ts", "/monorepo/package-b/local.ts"]);
      assertHasDirectories(project, ["/monorepo/package-b"]);
      expect(project.getSourceFileOrThrow("/monorepo/package-a/dependency.ts").isFromExternalLibrary()).to.be.true;
    });

    it("should not mark symlinked external library files as in project after language service discovery without a reset", () => {
      const { project } = symlinkMonorepoSetup({ skipFileDependencyResolution: true });
      const indexFile = project.getSourceFileOrThrow("/monorepo/package-b/index.ts");
      const depImportName = indexFile.getImportDeclarations()[0].getNamedImports()[0].getNameNode();

      project.getLanguageService().getDefinitions(depImportName);

      const resolved = project.resolveSourceFileDependencies();
      expect(resolved.map(f => f.getFilePath())).to.deep.equal(["/monorepo/package-b/local.ts"]);
      assertHasSourceFiles(project, ["/monorepo/package-b/index.ts", "/monorepo/package-b/local.ts"]);
      assertHasDirectories(project, ["/monorepo/package-b"]);
      expect(project.getSourceFileOrThrow("/monorepo/package-a/dependency.ts").isFromExternalLibrary()).to.be.true;
      expect(project.getSourceFileOrThrow("/monorepo/package-a/sub/helper.ts").isFromExternalLibrary()).to.be.true;
    });

    it("should not mark symlinked external library files as in project after language service discovery and reset", () => {
      const { project } = symlinkMonorepoSetup({ skipFileDependencyResolution: true });
      const indexFile = project.getSourceFileOrThrow("/monorepo/package-b/index.ts");
      const depImportName = indexFile.getImportDeclarations()[0].getNamedImports()[0].getNameNode();

      project.getLanguageService().getDefinitions(depImportName);
      indexFile.addStatements("export const extra = 2;");

      const resolved = project.resolveSourceFileDependencies();
      expect(resolved.map(f => f.getFilePath())).to.deep.equal(["/monorepo/package-b/local.ts"]);
      assertHasSourceFiles(project, ["/monorepo/package-b/index.ts", "/monorepo/package-b/local.ts"]);
      assertHasDirectories(project, ["/monorepo/package-b"]);
      expect(project.getSourceFileOrThrow("/monorepo/package-a/dependency.ts").isFromExternalLibrary()).to.be.true;
      expect(project.getSourceFileOrThrow("/monorepo/package-a/sub/helper.ts").isFromExternalLibrary()).to.be.true;
    });

    it("should not mark symlinked external library files as in project after language service discovery and adding a file", () => {
      const { project } = symlinkMonorepoSetup({ skipFileDependencyResolution: true });
      const indexFile = project.getSourceFileOrThrow("/monorepo/package-b/index.ts");
      const depImportName = indexFile.getImportDeclarations()[0].getNamedImports()[0].getNameNode();

      project.getLanguageService().getDefinitions(depImportName);
      project.createSourceFile("/monorepo/package-b/extra.ts", "export const extra = 3;\n");

      const resolved = project.resolveSourceFileDependencies();
      expect(resolved.map(f => f.getFilePath())).to.deep.equal(["/monorepo/package-b/local.ts"]);
      assertHasSourceFiles(project, [
        "/monorepo/package-b/extra.ts",
        "/monorepo/package-b/index.ts",
        "/monorepo/package-b/local.ts",
      ]);
      assertHasDirectories(project, ["/monorepo/package-b"]);
      expect(project.getSourceFileOrThrow("/monorepo/package-a/dependency.ts").isFromExternalLibrary()).to.be.true;
    });

    it("should not mark symlinked @types external library files outside node_modules as in project", () => {
      const fileSystem = createSymlinkFileSystem([
        { from: "/monorepo/node_modules/@types/my-types", to: "/monorepo/types-pkg" },
      ]);
      fileSystem.writeFileSync(
        "/monorepo/types-pkg/package.json",
        JSON.stringify({ name: "@types/my-types", version: "1.0.0", types: "index.d.ts" }),
      );
      fileSystem.writeFileSync("/monorepo/types-pkg/index.d.ts", "declare const MY_GLOBAL: number;\n");
      fileSystem.writeFileSync(
        "/monorepo/package-b/tsconfig.json",
        JSON.stringify({ compilerOptions: { moduleResolution: "bundler", module: "esnext" }, files: ["index.ts"] }),
      );
      fileSystem.writeFileSync(
        "/monorepo/package-b/index.ts",
        `/// <reference types="my-types" />\nexport const value = MY_GLOBAL;\n`,
      );

      const project = new Project({
        tsConfigFilePath: "/monorepo/package-b/tsconfig.json",
        fileSystem,
        skipLoadingLibFiles: true,
      });

      assertHasSourceFiles(project, ["/monorepo/package-b/index.ts"]);
      assertHasDirectories(project, ["/monorepo/package-b"]);
      expect(project.getSourceFileOrThrow("/monorepo/types-pkg/index.d.ts").isFromExternalLibrary()).to.be.true;
    });

    it("should include a symlinked workspace file when explicitly added or imported via relative path", () => {
      const { project } = symlinkMonorepoSetup();

      project.addSourceFileAtPath("/monorepo/package-a/dependency.ts");
      project.resolveSourceFileDependencies();
      assertHasSourceFiles(project, [
        "/monorepo/package-b/index.ts",
        "/monorepo/package-b/local.ts",
        "/monorepo/package-a/dependency.ts",
      ]);

      const { project: relativeProject } = symlinkMonorepoSetup({
        indexText: `import { dep } from "package-a";\nimport { dep as relDep } from "../package-a/dependency";\nexport const value = dep + relDep;\n`,
      });
      assertHasSourceFiles(relativeProject, [
        "/monorepo/package-b/index.ts",
        "/monorepo/package-a/dependency.ts",
        "/monorepo/package-a/sub/helper.ts",
      ]);
    });

    it("should not promote symlinked external library files when a glob matches an existing source beside the symlink target", () => {
      const fileSystem = createSymlinkFileSystem([
        { from: "/monorepo/node_modules/package-a", to: "/monorepo/package-a" },
      ]);
      fileSystem.writeFileSync(
        "/monorepo/package-a/package.json",
        JSON.stringify({ name: "package-a", version: "1.0.0", main: "dependency.ts" }),
      );
      fileSystem.writeFileSync("/monorepo/package-a/dependency.ts", "export const dep = 42;\n");
      fileSystem.writeFileSync("/monorepo/main.ts", `import { dep } from "package-a";\nexport const value = dep;\n`);
      fileSystem.writeFileSync(
        "/monorepo/tsconfig.json",
        JSON.stringify({ compilerOptions: { moduleResolution: "bundler", module: "esnext" }, files: ["main.ts"] }),
      );

      const project = new Project({ fileSystem, tsConfigFilePath: "/monorepo/tsconfig.json", skipLoadingLibFiles: true });
      const sourceFiles = project.addSourceFilesAtPaths("/monorepo/*.ts");
      expect(sourceFiles.map(file => file.getFilePath())).to.deep.equal(["/monorepo/main.ts"]);
      expect(project.resolveSourceFileDependencies().map(file => file.getFilePath())).to.deep.equal([]);
      assertHasSourceFiles(project, ["/monorepo/main.ts"]);
    });

    it("should reset the program and language service when promoting a cached file not in the current program", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      project.getFileSystem().writeFileSync("/orphan.ts", "export const x: number = 'bad';");
      const main = project.createSourceFile("/main.ts", "import { x } from './orphan'; export const y = x;");
      project.getSourceFile("/orphan.ts");
      main.replaceWithText("export const y = 1;");

      const resolved = project.resolveSourceFileDependencies();
      expect(resolved.map(f => f.getFilePath())).to.deep.equal(["/orphan.ts"]);
      assertHasSourceFiles(project, ["/main.ts", "/orphan.ts"]);

      const orphan = project.getSourceFileOrThrow("/orphan.ts");
      expect(project.getProgram().compilerObject.getSourceFile("/orphan.ts")).to.not.be.undefined;
      expect(project.getLanguageService().getProgram().compilerObject.getSourceFile("/orphan.ts")).to.not.be.undefined;
      expect(project.getProgram().getSemanticDiagnostics(orphan).map(d => d.getCode())).to.deep.equal([2322]);
      expect(orphan.getEmitOutput().getEmitSkipped()).to.be.false;
      expect(orphan.getEmitOutput().getOutputFiles().map(f => f.getFilePath())).to.deep.equal(["/orphan.js"]);
    });

    it("should refresh a stale synchronized language service without rebuilding the program when resolving dependencies", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      project.createSourceFile("/main.ts", "import { dep } from './dep'; export const x = dep;");

      expect(project.getLanguageService().getProgram().compilerObject.getSourceFile("/dep.ts")).to.be.undefined;

      project.getFileSystem().writeFileSync("/dep.ts", "export const dep = 42;");

      const resolved = project.resolveSourceFileDependencies();
      expect(resolved.map(f => f.getFilePath())).to.deep.equal(["/dep.ts"]);
      assertHasSourceFiles(project, ["/main.ts", "/dep.ts"]);
      expect(project._context.compilerFactory.documentRegistry.snapshotsOpened).to.equal(2);

      const programAfterResolve = project.getProgram().compilerObject;
      const dep = project.getSourceFileOrThrow("/dep.ts");
      expect(programAfterResolve.getSourceFile("/dep.ts")).to.not.be.undefined;
      expect(project.getLanguageService().getProgram().compilerObject.getSourceFile("/dep.ts")).to.not.be.undefined;
      expect(dep.getEmitOutput().getEmitSkipped()).to.be.false;
      expect(dep.getEmitOutput().getOutputFiles().map(f => f.getFilePath())).to.deep.equal(["/dep.js"]);
      expect(project.getProgram().compilerObject).to.equal(programAfterResolve);
    });

    it("should not rebuild the program or synchronize the language service when resolved dependencies are already in the program", () => {
      const { project } = fileDependencyResolutionSetup({ skipFileDependencyResolution: true });
      const { documentRegistry } = project._context.compilerFactory;
      expect(documentRegistry.snapshotsOpened).to.equal(0);

      project.resolveSourceFileDependencies();

      expect(documentRegistry.snapshotsOpened).to.equal(1);
    });
  });

  function symlinkMonorepoSetup(options: ProjectOptions & { indexText?: string } = {}) {
    const { indexText, ...projectOptions } = options;
    const fileSystem = createSymlinkFileSystem([
      { from: "/monorepo/node_modules/package-a", to: "/monorepo/package-a" },
    ]);
    fileSystem.writeFileSync(
      "/monorepo/package.json",
      JSON.stringify({ name: "monorepo", private: true, workspaces: ["package-a", "package-b"] }),
    );
    fileSystem.writeFileSync(
      "/monorepo/package-a/package.json",
      JSON.stringify({ name: "package-a", version: "1.0.0", main: "dependency.ts" }),
    );
    fileSystem.writeFileSync(
      "/monorepo/package-a/dependency.ts",
      `import { helper } from "./sub/helper";\nexport const dep = helper;\n`,
    );
    fileSystem.writeFileSync("/monorepo/package-a/sub/helper.ts", "export const helper = 42;\n");
    fileSystem.writeFileSync(
      "/monorepo/package-b/tsconfig.json",
      JSON.stringify({ compilerOptions: { moduleResolution: "bundler", module: "esnext" }, files: ["index.ts"] }),
    );
    fileSystem.writeFileSync(
      "/monorepo/package-b/index.ts",
      indexText ?? `import { dep } from "package-a";\nimport { local } from "./local";\nexport const value = dep + local;\n`,
    );
    fileSystem.writeFileSync("/monorepo/package-b/local.ts", "export const local = 1;\n");

    const project = new Project({
      tsConfigFilePath: "/monorepo/package-b/tsconfig.json",
      fileSystem,
      skipLoadingLibFiles: true,
      ...projectOptions,
    });
    return { project, fileSystem };
  }

  function createSymlinkFileSystem(symlinks: ReadonlyArray<{ from: string; to: string }>) {
    const fileSystem = new InMemoryFileSystemHost();
    for (const { from } of symlinks)
      fileSystem.mkdirSync(FileUtils.getDirPath(from as StandardizedFilePath));

    const resolveSymlinkPath = (path: string) => {
      const standardizedPath = FileUtils.getStandardizedAbsolutePath(fileSystem, path);
      for (const { from, to } of symlinks) {
        if (standardizedPath === from)
          return to;
        if (standardizedPath.startsWith(`${from}/`))
          return to + standardizedPath.slice(from.length);
      }
      return standardizedPath;
    };
    const origFileExistsSync = fileSystem.fileExistsSync.bind(fileSystem);
    const origDirectoryExistsSync = fileSystem.directoryExistsSync.bind(fileSystem);
    const origReadFileSync = fileSystem.readFileSync.bind(fileSystem);
    const origReadDirSync = fileSystem.readDirSync.bind(fileSystem);

    fileSystem.fileExistsSync = path => origFileExistsSync(resolveSymlinkPath(path));
    fileSystem.directoryExistsSync = path => origDirectoryExistsSync(resolveSymlinkPath(path));
    fileSystem.readFileSync = (path, encoding) => origReadFileSync(resolveSymlinkPath(path), encoding);
    fileSystem.readDirSync = path => origReadDirSync(resolveSymlinkPath(path));
    fileSystem.realpathSync = path => resolveSymlinkPath(path);
    return fileSystem;
  }

  function fileDependencyResolutionSetup(options: ProjectOptions = {}) {
    const fileSystem = new InMemoryFileSystemHost();

    fileSystem.writeFileSync("/package.json", `{ "name": "testing", "version": "0.0.1" }`);
    fileSystem.writeFileSync(
      "/node_modules/library/package.json",
      `{ "name": "library", "version": "0.0.1", "main": "index.js", "typings": "index.d.ts", "typescript": { "definition": "index.d.ts" } }`,
    );
    fileSystem.writeFileSync("/node_modules/library/index.js", "export class Test {}");
    fileSystem.writeFileSync("/node_modules/library/index.d.ts", "export class Test {}");
    fileSystem.mkdirSync("/node_modules/library/subDir");
    fileSystem.writeFileSync(
      "/node_modules/library2/package.json",
      `{ "name": "library2", "version": "0.0.1", "main": "index.js", "typings": "index.d.ts", "typescript": { "definition": "index.d.ts" } }`,
    );
    fileSystem.writeFileSync("/node_modules/library2/index.js", "export class Library2 {}");
    fileSystem.writeFileSync("/node_modules/library2/index.d.ts", "export class Library2 {}");
    fileSystem.writeFileSync("/src/main.ts", "/// <reference path='../other/referenced-file.d.ts' />\n\nimport { Test } from 'library'; nameof();");
    fileSystem.writeFileSync("/other/referenced-file.d.ts", "declare function nameof(): void;");
    fileSystem.writeFileSync("/tsconfig.json", `{ "files": ["src/main.ts"] }`);

    const project = new Project({
      tsConfigFilePath: "tsconfig.json",
      fileSystem,
      skipLoadingLibFiles: true,
      ...options,
    });
    return {
      project,
      initialFiles: ["/src/main.ts"],
      initialDirectories: ["/src"],
      resolvedFiles: ["/other/referenced-file.d.ts"],
      resolvedDirectories: ["/other"],
      nodeModuleFiles: ["/node_modules/library/index.d.ts"],
      nodeModuleDirectories: ["/node_modules", "/node_modules/library"],
    };
  }

  describe(nameof<Project>("getCompilerOptions"), () => {
    it(`should get the default compiler options when not providing anything and no tsconfig exists`, () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ fileSystem });
      expect(project.getCompilerOptions()).to.deep.equal({});
    });

    it(`should not get the compiler options from tsconfig.json when not providing anything and a tsconfig exists`, () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([{
        filePath: "tsconfig.json",
        text: `{ "compilerOptions": { "rootDir": "test", "target": "ES2015" } }`,
      }]);
      const project = new Project({ fileSystem });
      expect(project.getCompilerOptions()).to.deep.equal({});
    });

    it(`should get empty compiler options when providing an empty compiler options object`, () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ compilerOptions: {}, fileSystem });
      expect(project.getCompilerOptions()).to.deep.equal({});
    });

    function doTsConfigTest(skipAddingFilesFromTsConfig: boolean) {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([{
        filePath: "tsconfig.json",
        text: `{ "compilerOptions": { "rootDir": "test", "target": "ES2015" } }`,
      }]);
      const project = new Project({
        tsConfigFilePath: "tsconfig.json",
        compilerOptions: {
          target: 2,
        },
        defaultCompilerOptions: {
          // any target other than the one above, so it is visible that the
          // explicit compilerOptions win over the defaults
          target: 3,
          allowJs: true,
        },
        skipAddingFilesFromTsConfig, // the behaviour changes based on this value so it's good to test both of these
        fileSystem,
      });
      expect(project.getCompilerOptions()).to.deep.equal({ rootDir: "/test", target: 2, allowJs: true, configFilePath: "/tsconfig.json" });
    }

    it(`should override the tsconfig options when specifying to add files from tsconfig`, () => {
      doTsConfigTest(false);
    });

    it(`should override the tsconfig options when specifying to not skip adding files from tsconfig`, () => {
      doTsConfigTest(true);
    });
  });

  describe(nameof<Project>("addDirectoryAtPathIfExists"), () => {
    it("should return undefined repeatedly after attempting to add a missing source file", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const dirPath = "/some/path/that/doesnt/exist";

      expect(project.addDirectoryAtPathIfExists(dirPath, { recursive: true })).to.be.undefined;
      expect(project.addSourceFileAtPathIfExists(`${dirPath}/file.ts`)).to.be.undefined;
      expect(project.addDirectoryAtPathIfExists(dirPath, { recursive: true })).to.be.undefined;
      expect(project.addDirectoryAtPathIfExists("/some", { recursive: true })).to.be.undefined;
      expect(project.getDirectories()).to.deep.equal([]);

      project.getFileSystem().mkdirSync(dirPath);
      const directory = project.addDirectoryAtPathIfExists(dirPath, { recursive: true });
      expect(directory).to.not.be.undefined;
      expect(project.addDirectoryAtPathIfExists(dirPath, { recursive: true })).to.equal(directory);
    });

    it("should throw if the directory doesn't exist", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ fileSystem });
      expect(project.addDirectoryAtPathIfExists("someDir")).to.be.undefined;
    });

    it("should add the directory if it exists", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([], ["someDir"]);
      const project = new Project({ fileSystem });
      const dir = project.addDirectoryAtPathIfExists("someDir");
      expect(dir).to.not.be.undefined;
    });

    it("should add a directory and all its descendant directories when specifying the recursive option", () => {
      const directories = ["/", "dir", "dir/child1", "dir/child2", "dir/child1/grandChild1"];
      const project = new Project({ useInMemoryFileSystem: true });
      directories.forEach(d => project.getFileSystem().mkdirSync(d));
      expect(project.addDirectoryAtPathIfExists("dir", { recursive: true })).to.equal(project.getDirectoryOrThrow("dir"));

      testHelpers.testDirectoryTree(project.getDirectoryOrThrow("dir"), {
        directory: project.getDirectoryOrThrow("dir"),
        children: [{
          directory: project.getDirectoryOrThrow("dir/child1"),
          children: [{ directory: project.getDirectoryOrThrow("dir/child1/grandChild1") }],
        }, {
          directory: project.getDirectoryOrThrow("dir/child2"),
        }],
      }, project.getDirectoryOrThrow("/"));
    });

    it("should add the directory to the project", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([{ filePath: "/dir/file.ts", text: "" }]);
      const project = new Project({ fileSystem });
      const dir = project.addDirectoryAtPathIfExists("/dir")!;

      expect(dir._isInProject()).to.be.true;
    });

    it("should add the directory to the project if previously not in the project", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const dir = project.createDirectory("/dir");
      project._context.inProjectCoordinator.setDirectoryAndFilesAsNotInProjectForTesting(dir);
      expect(dir._isInProject()).to.be.false;
      project.addDirectoryAtPathIfExists("/dir");
      expect(dir._isInProject()).to.be.true;
    });
  });

  describe(nameof<Project>("addDirectoryAtPath"), () => {
    it("should throw if the directory doesn't exist", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ fileSystem });
      expect(() => {
        project.addDirectoryAtPath("someDir");
      }).to.throw(errors.DirectoryNotFoundError);
    });

    it("should add the directory if it exists", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([], ["someDir"]);
      const project = new Project({ fileSystem });
      const dir = project.addDirectoryAtPath("someDir");
      expect(dir).to.not.be.undefined;
    });

    it("should add a directory and all its descendant directories when specifying the recursive option", () => {
      const directories = ["/", "dir", "dir/child1", "dir/child2", "dir/child1/grandChild1"];
      const project = new Project({ useInMemoryFileSystem: true });
      directories.forEach(d => project.getFileSystem().mkdirSync(d));
      expect(project.addDirectoryAtPath("dir", { recursive: true })).to.equal(project.getDirectoryOrThrow("dir"));

      testHelpers.testDirectoryTree(project.getDirectoryOrThrow("dir"), {
        directory: project.getDirectoryOrThrow("dir"),
        children: [{
          directory: project.getDirectoryOrThrow("dir/child1"),
          children: [{ directory: project.getDirectoryOrThrow("dir/child1/grandChild1") }],
        }, {
          directory: project.getDirectoryOrThrow("dir/child2"),
        }],
      }, project.getDirectoryOrThrow("/"));
    });

    it("should add the directory to the project", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([{ filePath: "/dir/file.ts", text: "" }]);
      const project = new Project({ fileSystem });
      const dir = project.addDirectoryAtPath("/dir");

      expect(dir._isInProject()).to.be.true;
    });

    it("should add the directory to the project if previously not in the project", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const dir = project.createDirectory("/dir");
      project._context.inProjectCoordinator.setDirectoryAndFilesAsNotInProjectForTesting(dir);
      expect(dir._isInProject()).to.be.false;
      project.addDirectoryAtPath("/dir");
      expect(dir._isInProject()).to.be.true;
    });
  });

  describe(nameof<Project>("createDirectory"), () => {
    it("should create the directory when it doesn't exist", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ fileSystem });
      const createdDir = project.createDirectory("someDir");
      expect(createdDir).to.not.be.undefined;
      expect(project.getDirectoryOrThrow("someDir")).to.equal(createdDir);
    });

    it("should create the parent directory if it doesn't exist", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ fileSystem });
      project.createSourceFile("file.txt");
      const createdDir = project.createDirectory("someDir");
      expect(createdDir).to.not.be.undefined;
      expect(project.getDirectoryOrThrow("someDir")).to.equal(createdDir);
    });

    it("should not throw when a directory already exists at the specified path", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ fileSystem });
      const createdDir = project.createDirectory("someDir");
      expect(() => project.createDirectory("someDir")).to.not.throw();
      expect(project.createDirectory("someDir")).to.equal(createdDir);
    });

    it("should not throw when a directory already exists on the file system at the specified path", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([], ["childDir"]);
      const project = new Project({ fileSystem });
      expect(() => project.createDirectory("childDir")).to.not.throw();
    });

    it("should be added to the project", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const dir = project.createDirectory("/dir");

      expect(dir._isInProject()).to.be.true;
    });

    it("should be added to the project when creating a directory that's created, but not in the project", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const dir = project.createDirectory("/dir");
      project._context.inProjectCoordinator.setDirectoryAndFilesAsNotInProjectForTesting(dir);
      expect(dir._isInProject()).to.be.false;
      const newDir = project.createDirectory("/dir");

      expect(dir._isInProject()).to.be.true;
      expect(newDir._isInProject()).to.be.true;
    });
  });

  describe(nameof<Project>("getDirectory"), () => {
    const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
    const project = new Project({ fileSystem });
    project.createSourceFile("dir/file.ts");

    it("should get a directory if it exists", () => {
      expect(project.getDirectory("dir")).to.not.be.undefined;
    });

    it("should not get a directory that doesn't exist", () => {
      expect(project.getDirectory("otherDir")).to.be.undefined;
    });
  });

  describe(nameof<Project>("getDirectoryOrThrow"), () => {
    const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
    const project = new Project({ fileSystem });
    project.createSourceFile("dir/file.ts");

    it("should get a directory if it exists", () => {
      expect(project.getDirectoryOrThrow("dir")).to.not.be.undefined;
    });

    it("should throw when it doesn't exist", () => {
      expect(() => project.getDirectoryOrThrow("otherDir")).to.throw();
    });
  });

  describe(nameof<Project>("getRootDirectories"), () => {
    function getProject() {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ fileSystem });
      project.createSourceFile("/dir/sub/file.ts");
      project.createSourceFile("/dir/sub/child/file.ts");
      project.createSourceFile("/dir/sub2/file2.ts");
      project.createSourceFile("/dir/sub2/child/file2.ts");
      project.createSourceFile("/dir/sub3/child/file2.ts");
      return project;
    }

    it("should get all the directories without a parent", () => {
      const project = getProject();
      expect(project.getRootDirectories().map(d => d.getPath())).to.deep.equal([
        project.getDirectoryOrThrow("/dir/sub"),
        project.getDirectoryOrThrow("/dir/sub2"),
        project.getDirectoryOrThrow("/dir/sub3/child"),
      ].map(d => d.getPath()));
    });

    it("should not add an ancestor dir when requesting it", () => {
      const project = getProject();
      project.getDirectoryOrThrow("/dir");
      expect(project.getRootDirectories().map(d => d.getPath())).to.deep.equal([
        project.getDirectoryOrThrow("/dir/sub"),
        project.getDirectoryOrThrow("/dir/sub2"),
        project.getDirectoryOrThrow("/dir/sub3/child"),
      ].map(d => d.getPath()));
    });

    it("should not add the root directory when requesting it", () => {
      const project = getProject();
      expect(project.getDirectory("/otherDir")).to.be.undefined;
      project.getDirectoryOrThrow("/");
      expect(project.getRootDirectories().map(d => d.getPath())).to.deep.equal([
        project.getDirectoryOrThrow("/dir/sub"),
        project.getDirectoryOrThrow("/dir/sub2"),
        project.getDirectoryOrThrow("/dir/sub3/child"),
      ].map(d => d.getPath()));
    });
  });

  describe(nameof<Project>("getDirectories"), () => {
    it("should get all the directories in the order based on the directory structure", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ fileSystem });
      project.createSourceFile("dir/child/file.ts");
      project.createSourceFile("dir2/child/file2.ts");
      project.createSourceFile("dir3/child/file2.ts");
      project.createSourceFile("dir/file.ts");
      project.createSourceFile("dir2/file2.ts");

      assertHasDirectories(project, [
        "/dir",
        "/dir2",
        "/dir3/child", // sorted here because it's an orphan directory
        "/dir/child",
        "/dir2/child",
      ]);
    });

    it("should not return directories not in the project", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const rootDir = project.createDirectory("/");
      const subDir = project.createDirectory("/sub");
      project._context.inProjectCoordinator.setDirectoryAndFilesAsNotInProjectForTesting(subDir);

      assertHasDirectories(project, ["/"]);
    });

    it("should not return an ancestor directory that exists, but is not in the project", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const rootDir = project.createDirectory("/");
      project._context.inProjectCoordinator.setDirectoryAndFilesAsNotInProjectForTesting(rootDir);
      project.createDirectory("/subDir");
      expect(rootDir._isInProject()).to.be.false;

      assertHasDirectories(project, ["/subDir"]);
    });
  });

  describe(nameof<Project>("addSourceFilesFromTsConfig"), () => {
    it("should throw if the tsconfig doesn't exist", () => {
      const fileSystem = new InMemoryFileSystemHost();
      const project = new Project({ fileSystem, skipLoadingLibFiles: true });
      expect(() => project.addSourceFilesFromTsConfig("tsconfig.json")).to.throw(errors.FileNotFoundError);
    });

    it("should add the files from tsconfig.json", () => {
      const fileSystem = new InMemoryFileSystemHost();
      // todo: why did I need a slash at the start of `/test/exclude`?
      fileSystem.writeFileSync(
        "tsconfig.json",
        `{ "compilerOptions": { "rootDir": "test", "target": "ES2015" }, "include": ["test"], "exclude": ["/test/exclude"] }`,
      );
      fileSystem.writeFileSync("/otherFile.ts", "");
      fileSystem.writeFileSync("/test/file.ts", "");
      fileSystem.writeFileSync("/test/test2/file2.ts", "");
      fileSystem.writeFileSync("/test/exclude/file.ts", "");
      fileSystem.mkdirSync("/test/emptyDir");
      const project = new Project({ fileSystem, skipLoadingLibFiles: true });
      expect(project.getSourceFiles().map(s => s.getFilePath()).sort()).to.deep.equal([].sort());
      expect(project.getDirectories().map(s => s.getPath()).sort()).to.deep.equal([].sort());
      const returnedFiles = project.addSourceFilesFromTsConfig("tsconfig.json");
      const expectedFiles = ["/test/file.ts", "/test/test2/file2.ts"].sort();
      const expectedDirs = ["/test", "/test/test2", "/test/emptyDir"].sort();
      expect(project.getSourceFiles().map(s => s.getFilePath()).sort()).to.deep.equal(expectedFiles);
      expect(returnedFiles.map(s => s.getFilePath()).sort()).to.deep.equal(expectedFiles);
      expect(project.getDirectories().map(s => s.getPath()).sort()).to.deep.equal(expectedDirs);
      // uses the compiler options of the project
      expect(project.getSourceFiles().map(s => s.getLanguageVersion())).to.deep.equal([ScriptTarget.Latest, ScriptTarget.Latest]);
    });
  });

  describe(nameof<Project>("addSourceFileAtPath"), () => {
    it("should throw an exception if adding a source file at a non-existent path", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ fileSystem });
      expect(() => {
        project.addSourceFileAtPath("non-existent-file.ts");
      }).to.throw(errors.FileNotFoundError, `File not found: /non-existent-file.ts`);
    });

    it("should add a source file that exists", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([{ filePath: "file.ts", text: "" }]);
      const project = new Project({ fileSystem });
      const sourceFile = project.addSourceFileAtPath("file.ts");
      expect(sourceFile).to.not.be.undefined;
      expect(sourceFile.getLanguageVersion()).to.equal(ScriptTarget.Latest);
    });

    it("should include a cached not-in-project source file in the program and language service when added", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      project.getFileSystem().writeFileSync("/orphan.ts", "export const x: number = 'bad';");
      const main = project.createSourceFile("/main.ts", "import { x } from './orphan'; export const y = x;");
      project.getSourceFile("/orphan.ts");
      main.replaceWithText("export const y = 1;");
      expect(project.getProgram().compilerObject.getSourceFile("/orphan.ts")).to.be.undefined;
      expect(project.getLanguageService().getProgram().compilerObject.getSourceFile("/orphan.ts")).to.be.undefined;

      const orphan = project.addSourceFileAtPath("/orphan.ts");

      expect(project.getProgram().compilerObject.getSourceFile("/orphan.ts")).to.not.be.undefined;
      expect(project.getLanguageService().getProgram().compilerObject.getSourceFile("/orphan.ts")).to.not.be.undefined;
      expect(project.getProgram().getSemanticDiagnostics(orphan).map(d => d.getCode())).to.deep.equal([2322]);
    });
  });

  describe(nameof<Project>("addSourceFileAtPathIfExists"), () => {
    it("should return undefined if adding a source file at a non-existent path", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      expect(project.addSourceFileAtPathIfExists("non-existent-file.ts")).to.be.undefined;
    });

    it("should add a source file that exists", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([{ filePath: "file.ts", text: "" }]);
      const project = new Project({ fileSystem });
      const sourceFile = project.addSourceFileAtPathIfExists("file.ts");
      expect(sourceFile).to.not.be.undefined;
      expect(sourceFile!.getLanguageVersion()).to.equal(ScriptTarget.Latest);
    });

    it("should return undefined for an untracked descendant file after deleting its ancestor directory", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([{ filePath: "/dir/sub/file.ts", text: "const x = 1;" }]);
      const project = new Project({ fileSystem });
      const dir = project.addDirectoryAtPath("/dir");
      dir.delete();

      expect(project.addSourceFileAtPathIfExists("/dir/sub/file.ts")).to.be.undefined;
    });
  });

  describe(nameof<Project>("addSourceFilesAtPaths"), () => {
    it("should add descendant directories whose name differs from node_modules only by case", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const fs = project.getFileSystem();
      fs.writeFileSync("/p/main.ts", "");
      fs.mkdirSync("/p/Node_Modules/keep");
      fs.mkdirSync("/p/node_modules/skip");

      project.addSourceFilesAtPaths("/p/*.ts");
      expect(project.getDirectory("/p/Node_Modules/keep")).to.not.be.undefined;
      expect(project.getDirectory("/p/node_modules/skip")).to.be.undefined;
    });

    it("should add descendants of an explicitly matched node_modules directory", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const fs = project.getFileSystem();
      fs.writeFileSync("/app/main.ts", "");
      fs.writeFileSync("/app/node_modules/library/index.ts", "");
      fs.mkdirSync("/app/node_modules/library/ordinary");

      const sourceFiles = project.addSourceFilesAtPaths(["/app/*.ts", "/app/node_modules/library/*.ts"]);
      expect(sourceFiles.map(file => file.getFilePath())).to.deep.equal(["/app/main.ts", "/app/node_modules/library/index.ts"]);
      expect(project.getDirectory("/app/node_modules/library/ordinary")).to.not.be.undefined;
    });

    it("should add based on a string file glob", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const fs = project.getFileSystem();
      fs.writeFileSync("file1.ts", "");
      fs.writeFileSync("dir/file.ts", "");
      fs.writeFileSync("dir/subDir/file.ts", "");
      const result = project.addSourceFilesAtPaths("/dir/**/*.ts");
      const sourceFiles = project.getSourceFiles();
      expect(sourceFiles.length).to.equal(2);
      expect(result).to.deep.equal(sourceFiles);
      expect(sourceFiles[0].getFilePath()).to.equal("/dir/file.ts");
      expect(sourceFiles[0].getLanguageVersion()).to.equal(ScriptTarget.Latest);
      expect(sourceFiles[0].isSaved()).to.be.true; // should be saved because it was read from the disk
      expect(sourceFiles[1].getFilePath()).to.equal("/dir/subDir/file.ts");
    });

    it("should add based on multiple file globs", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const fs = project.getFileSystem();
      fs.writeFileSync("file1.ts", "");
      fs.writeFileSync("dir/file.ts", "");
      fs.writeFileSync("dir/file.d.ts", "");
      fs.writeFileSync("dir/subDir/file.ts", "");
      const result = project.addSourceFilesAtPaths(["/dir/**/*.ts", "!/dir/**/*.d.ts"]);
      const sourceFiles = project.getSourceFiles();
      expect(sourceFiles.length).to.equal(2);
      expect(result).to.deep.equal(sourceFiles);
      expect(sourceFiles[0].getFilePath()).to.equal("/dir/file.ts");
      expect(sourceFiles[0].getLanguageVersion()).to.equal(ScriptTarget.Latest);
      expect(sourceFiles[1].getFilePath()).to.equal("/dir/subDir/file.ts");
    });

    it("should add the directory's descendant directories specified in the glob and ignore negated globs", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const fs = project.getFileSystem();
      ["/dir", "/dir2", "/dir/child", "/dir/child/grandChild", "/dir3"].forEach(d => {
        fs.mkdirSync(d);
        fs.writeFileSync(d + "/test.ts", "");
      });
      const result = project.addSourceFilesAtPaths(["/dir/**/*.ts", "!/dir2", "/dir3/**/*.ts"]);
      testHelpers.testDirectoryTree(project.getDirectoryOrThrow("/dir"), {
        directory: project.getDirectoryOrThrow("/dir"),
        sourceFiles: [project.getSourceFileOrThrow("/dir/test.ts")],
        children: [{
          directory: project.getDirectoryOrThrow("/dir/child"),
          sourceFiles: [project.getSourceFileOrThrow("/dir/child/test.ts")],
          children: [{
            directory: project.getDirectoryOrThrow("/dir/child/grandChild"),
            sourceFiles: [project.getSourceFileOrThrow("/dir/child/grandChild/test.ts")],
          }],
        }],
      });
      testHelpers.testDirectoryTree(project.getDirectoryOrThrow("/dir3"), {
        directory: project.getDirectoryOrThrow("/dir3"),
        sourceFiles: [project.getSourceFileOrThrow("/dir3/test.ts")],
      });
    });

    it("should add the directory's descendant directories specified in the glob", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const fs = project.getFileSystem();
      ["/dir", "/dir/node_modules", "/dir/child", "/dir/child/grandChild"].forEach(d => {
        fs.mkdirSync(d);
        fs.writeFileSync(d + "/test.ts", "");
      });
      project.addSourceFilesAtPaths("/dir/*/grandChild/*.ts");
      expect(project.getRootDirectories().map(d => d.getPath())).to.deep.equal(["/dir/child/grandChild"]);
    });
  });

  describe(nameof<Project>("createSourceFile"), () => {
    it("should throw an exception if creating a source file at an existing path", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("file.ts", "");
      expect(() => {
        project.createSourceFile("file.ts", "");
      }).to.throw(
        errors.InvalidOperationError,
        `Did you mean to provide the overwrite option? A source file already exists at the provided file path: /file.ts`,
      );
    });

    it("should not throw an exception if creating a source file at an existing path when providing the overwrite option", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const file1 = project.createSourceFile("file.ts", "");
      const newFileText = "class Identifier {}";
      const file2 = project.createSourceFile("file.ts", newFileText, { overwrite: true });
      expect(file1.getFullText()).to.equal(newFileText);
      expect(file2.getFullText()).to.equal(newFileText);
      expect(file1).to.equal(file2);
    });

    it("should throw an exception if creating a source file at an existing path on the disk", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([{ filePath: "file.ts", text: "" }]);
      const project = new Project({ fileSystem });
      expect(() => project.createSourceFile("file.ts", "")).to.throw(errors.InvalidOperationError);
    });

    it("should mark the source file as having not been saved", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      expect(project.createSourceFile("file.ts", "").isSaved()).to.be.false;
    });

    it("should create a source file with the default target", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      expect(project.createSourceFile("file.ts", "").getLanguageVersion()).to.equal(ScriptTarget.Latest);
    });

    it("should create a source file with the compiler options' target", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.compilerOptions.set({ target: ScriptTarget.ES2015 });
      expect(project.createSourceFile("file.ts", "").getLanguageVersion()).to.equal(ScriptTarget.ES2015);
    });

    it("should add a source file based on a writer function", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("test.ts", writer => writer.writeLine("enum MyEnum {}"));
      expect(sourceFile.getFullText()).to.equal("enum MyEnum {}\n");
    });

    it("should add a source file based on a structure", () => {
      // basic test
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("MyFile.ts", {
        statements: [{
          kind: StructureKind.Enum,
          name: "MyEnum",
        }],
      });
      expect(sourceFile.getFullText()).to.equal(`enum MyEnum {\n}\n`);
    });

    it("should add for everything in the structure", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<SourceFileStructure>> = {
        statements: ["console.log('here');"],
      };
      const sourceFile = new Project({ useInMemoryFileSystem: true }).createSourceFile("MyFile.ts", structure);
      const expectedText = "console.log('here');\n";
      expect(sourceFile.getFullText()).to.equal(expectedText);
    });

    it("should be able to specify a script kind", () => {
      const sourceFile = new Project({ useInMemoryFileSystem: true }).createSourceFile("MyFile.json", "{}", { scriptKind: ScriptKind.JSON });
      expect(sourceFile.getScriptKind()).to.equal(ScriptKind.JSON);

      // should work after manipulation
      sourceFile.replaceWithText("5");
      expect(sourceFile.getScriptKind()).to.equal(ScriptKind.JSON);
    });

    it("should use the script kind rather than the extension when they disagree", () => {
      // .json above is what the extension derives anyway, so it says nothing about
      // whether the option was read. A .ts file parsed as TSX only works if it was.
      const sourceFile = new Project({ useInMemoryFileSystem: true })
        .createSourceFile("MyFile.ts", "const x = <div />;\n", { scriptKind: ScriptKind.TSX });
      expect(sourceFile.getScriptKind()).to.equal(ScriptKind.TSX);
      expect(sourceFile.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement).length).to.equal(1);

      // and without one the extension still decides
      const derived = new Project({ useInMemoryFileSystem: true }).createSourceFile("MyFile.ts", "const y = 1;\n");
      expect(derived.getScriptKind()).to.equal(ScriptKind.TS);
    });

    it("", () => {
      // todo: remove
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("MyFile.ts", "enum MyEnum {\n    myMember\n}\nlet myEnum: MyEnum;\nlet myOtherEnum: MyNewEnum;");
      const enumDef = sourceFile.getEnums()[0];
      enumDef.rename("NewName");
      const addedEnum = sourceFile.addEnum({
        name: "MyNewEnum",
      });
      addedEnum.rename("MyOtherNewName");
      const enumMember = enumDef.getMembers()[0];
      enumMember.rename("myNewMemberName");
      expect(enumMember.getValue()).to.equal(0);
      expect(sourceFile.getFullText())
        .to.equal("enum NewName {\n    myNewMemberName\n}\nlet myEnum: NewName;\nlet myOtherEnum: MyOtherNewName;\n\nenum MyOtherNewName {\n}\n");
    });

    // Parsing a file makes the compiler reopen its project, and a reopen costs time
    // proportional to how many files the project already holds — so a create that
    // parsed as it went would make this loop quadratic in the number of files, which
    // it was. A project eight times the size should cost about eight times as much,
    // no more.
    //
    // Per file the bigger project is the *cheaper* of the two, because the fixed
    // cost of standing a project up is spread over more files: the ratio measured
    // here is 0.24, steady to ±0.01 across runs, so the threshold leaves a loaded
    // machine six times the room it needs. The quadratic behaviour this replaced put
    // the ratio at 5.3.
    it("should cost about the same per file however many files the project holds", function() {
      this.timeout(90_000); // enough that a regression is reported rather than timing out
      createFiles(50); // the first project pays for warming the compiler up

      const small = createFiles(200);
      const large = createFiles(1600);
      expect(large).to.be.lessThan(small * 1.5);

      function createFiles(count: number) {
        const project = new Project({ useInMemoryFileSystem: true });
        const start = performance.now();
        const sourceFiles: SourceFile[] = [];
        for (let i = 0; i < count; i++)
          sourceFiles.push(project.createSourceFile(`/file${i}.ts`, `export const value${i} = ${i};`));
        // reading the files back is what opens the project, so what that costs
        // belongs in the measurement
        let declarationCount = 0;
        for (const sourceFile of sourceFiles)
          declarationCount += sourceFile.getVariableDeclarations().length;
        const perFile = (performance.now() - start) / count;
        expect(declarationCount).to.equal(count);
        return perFile;
      }
    });

    // Editing a file reopens the project too, and what the reopen costs used to grow
    // with how many files the project held: the compiler counted a reference on every
    // file in the new program and released one on every file in the old, once each per
    // edit, and described every project's whole root file list back to the client
    // along with it. None of that is about the file being edited, and none of it is
    // done per file any more.
    //
    // A project eight times the size costs an edit 1.45 to 2.2 times as much across
    // runs — what is left is mostly the reopen's own fixed cost — so the threshold
    // leaves some room over the worst of that. It is a guard against a return to
    // counting per file, which would put the ratio near 8, and not a guard against
    // the smaller regression it was written alongside: the behaviour this replaced
    // measured 1.9 to 2.0 and would still pass.
    it("should cost about the same to edit a file however many files the project holds", function() {
      this.timeout(120_000); // enough that a regression is reported rather than timing out
      editFiles(50, 10); // the first project pays for warming the compiler up

      const small = editFiles(200, 100);
      const large = editFiles(1600, 100);
      expect(large).to.be.lessThan(small * 3);

      function editFiles(count: number, edits: number) {
        const project = new Project({ useInMemoryFileSystem: true });
        const sourceFiles: SourceFile[] = [];
        for (let i = 0; i < count; i++)
          sourceFiles.push(project.createSourceFile(`/file${i}.ts`, `export const value${i} = ${i};`));
        project.getSourceFiles(); // opens the project, so only the edits are measured
        const start = performance.now();
        for (let i = 0; i < edits; i++)
          sourceFiles[i % count].addClass({ name: `Class${i}` });
        const perEdit = (performance.now() - start) / edits;
        expect(sourceFiles[0].getClasses().length).to.be.greaterThan(0);
        return perEdit;
      }
    });

    // The commonest codegen loop: create a file, then manipulate it before creating
    // the next. Neither half opens a snapshot any more — a manipulation is a text
    // edit and a re-parse of one file, and the write is held until something asks a
    // question that needs a program — so this loop opens none at all.
    //
    // It is a tripwire rather than a regression test for any one change: going
    // quadratic again would put the ratio below at 4, and four times the files
    // measures 1.2 to 1.5 times the cost per file across runs, on an idle machine
    // and a loaded one alike. It measured 1.6 before the snapshot costs were cut.
    it("should not cost four times as much per file for four times the files when each is manipulated as it is created", function() {
      this.timeout(120_000);
      createAndManipulate(50); // the first project pays for warming the compiler up

      const small = createAndManipulate(100);
      const large = createAndManipulate(400);
      expect(large).to.be.lessThan(small * 2.5);

      function createAndManipulate(count: number) {
        const project = new Project({ useInMemoryFileSystem: true });
        const start = performance.now();
        for (let i = 0; i < count; i++) {
          const sourceFile = project.createSourceFile(`/file${i}.ts`, `export const value${i} = ${i};`);
          sourceFile.addClass({ name: `Class${i}` });
        }
        const perFile = (performance.now() - start) / count;
        expect(project.getSourceFiles().length).to.equal(count);
        return perFile;
      }
    });
  });

  describe(nameof<Project>("createSourceFiles"), () => {
    it("should create the files and return them in the order they were given", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFiles = project.createSourceFiles([
        { filePath: "b.ts", text: "export const b = 2;" },
        { filePath: "a.ts", text: "export const a = 1;" },
      ]);
      expect(sourceFiles.map(f => f.getFilePath())).to.deep.equal(["/b.ts", "/a.ts"]);
      expect(sourceFiles.map(f => f.getFullText())).to.deep.equal(["export const b = 2;", "export const a = 1;"]);
      expect(project.getSourceFiles().map(f => f.getFilePath()).sort()).to.deep.equal(["/a.ts", "/b.ts"]);
    });

    it("should return an empty array when given no files", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      expect(project.createSourceFiles([])).to.deep.equal([]);
      expect(project.getSourceFiles().length).to.equal(0);
    });

    it("should create an empty file when given no text", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const [sourceFile] = project.createSourceFiles([{ filePath: "file.ts" }]);
      expect(sourceFile.getFullText()).to.equal("");
      expect(sourceFile.isSaved()).to.be.false;
    });

    it("should report every added file when a writer function creates files of its own", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const added: string[] = [];
      project._context.compilerFactory.onSourceFileAdded(sourceFile => added.push(sourceFile.getBaseName()));
      const created = project.createSourceFiles([
        { filePath: "outer1.ts", text: "export const o1 = 1;" },
        {
          filePath: "outer2.ts",
          text: writer => {
            project.createSourceFiles([{ filePath: "inner.ts", text: "export const i = 1;" }]);
            writer.writeLine("export const o2 = 2;");
          },
        },
        { filePath: "outer3.ts", text: "export const o3 = 3;" },
      ]);
      expect(created.map(f => f.getBaseName())).to.deep.equal(["outer1.ts", "outer2.ts", "outer3.ts"]);
      expect(added.sort()).to.deep.equal(["inner.ts", "outer1.ts", "outer2.ts", "outer3.ts"]);
    });

    it("should create files from writer functions and structures", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const [fromWriter, fromStructure] = project.createSourceFiles([
        { filePath: "writer.ts", text: writer => writer.writeLine("enum MyEnum {}") },
        { filePath: "structure.ts", text: { statements: [{ kind: StructureKind.Enum, name: "MyEnum" }] } },
      ]);
      expect(fromWriter.getFullText()).to.equal("enum MyEnum {}\n");
      expect(fromStructure.getFullText()).to.equal("enum MyEnum {\n}\n");
    });

    it("should throw when a file already exists and stop there", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("existing.ts", "");
      expect(() => {
        project.createSourceFiles([
          { filePath: "before.ts", text: "" },
          { filePath: "existing.ts", text: "" },
          { filePath: "after.ts", text: "" },
        ]);
      }).to.throw(
        errors.InvalidOperationError,
        `Did you mean to provide the overwrite option? A source file already exists at the provided file path: /existing.ts`,
      );
      // the files before the one that threw were created, as a loop would have left them
      expect(project.getSourceFiles().map(f => f.getFilePath()).sort()).to.deep.equal(["/before.ts", "/existing.ts"]);
    });

    it("should overwrite existing files when given the overwrite option", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const existing = project.createSourceFile("file.ts", "export const a = 1;");
      const [overwritten] = project.createSourceFiles([{ filePath: "file.ts", text: "class Identifier {}" }], { overwrite: true });
      expect(overwritten).to.equal(existing);
      expect(existing.getFullText()).to.equal("class Identifier {}");
    });

    it("should be able to specify a script kind", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const [sourceFile] = project.createSourceFiles([{ filePath: "MyFile.json", text: "{}" }], { scriptKind: ScriptKind.JSON });
      expect(sourceFile.getScriptKind()).to.equal(ScriptKind.JSON);
    });

    it("should report every file as added", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      // an unresolved import subscribes its file to the source file added event and
      // re-resolves on every one, so this sees the events rather than the files
      const seed = project.createSourceFile("/seed.ts", `import { a } from "./a";\nimport { b } from "./b";`);
      expect(seed.getLiteralsReferencingOtherSourceFiles().length).to.equal(0);

      const created = project.createSourceFiles([
        { filePath: "/a.ts", text: "export const a = 1;" },
        { filePath: "/b.ts", text: "export const b = 2;" },
      ]);
      expect(seed.getLiteralsReferencingOtherSourceFiles().map(l => l.getLiteralValue()).sort()).to.deep.equal(["./a", "./b"]);
      expect(created.map(f => f.getReferencingSourceFiles().map(r => r.getFilePath()))).to.deep.equal([["/seed.ts"], ["/seed.ts"]]);
    });

    // The batch is what the documented fast path for generating many files is, so the
    // thing to hold onto is that it stays linear where a create loop does not.
    //
    // A listener on the source-file-added event that asks the compiler a question
    // makes a createSourceFile loop quadratic: every single create reopens the
    // project, which costs time proportional to how many files it already holds.
    // The batch writes every file's text before the first event fires, so the first
    // handler's question opens the project once for the whole run.
    it("should cost about the same per file however many files the project holds, where a createSourceFile loop does not", function() {
      this.timeout(120_000); // enough that a regression is reported rather than timing out
      createFiles(50, true); // the first project pays for warming the compiler up

      const smallBatch = createFiles(100, true);
      const largeBatch = createFiles(400, true);
      expect(largeBatch).to.be.lessThan(smallBatch * 2);

      const largeLoop = createFiles(400, false);
      expect(largeBatch).to.be.lessThan(largeLoop / 5);

      function createFiles(count: number, batch: boolean) {
        const project = new Project({ useInMemoryFileSystem: true });
        // listener that asks the compiler a question whenever a source file is added
        project._context.compilerFactory.onSourceFileAdded(() => {
          project.getProgram().compilerObject;
        });

        const files = Array.from({ length: count }, (_, i) => ({ filePath: `/file${i}.ts`, text: `export const value${i} = ${i};` }));

        const start = performance.now();
        const created = batch ? project.createSourceFiles(files) : files.map(f => project.createSourceFile(f.filePath, f.text));
        const perFile = (performance.now() - start) / count;
        expect(created.length).to.equal(count);
        expect(project._context.compilerFactory.documentRegistry.snapshotsOpened).to.equal(batch ? 1 : count);
        return perFile;
      }
    });
  });

  describe("mixing real files with in-memory files", () => {
    function createProject() {
      // @ts-ignore
      const testFilesDirPath = path.join(import.meta.dirname, "../../src/tests/testFiles");
      const project = new Project();
      project.addSourceFilesAtPaths(`${testFilesDirPath}/**/*.ts`);
      project.createSourceFile(
        path.join(testFilesDirPath, "variableTestFile.ts"),
        `import * as testClasses from "./testClasses";\n\nlet myVar = new testClasses.TestClass().name;\n`,
      );
      return project;
    }

    it("should have 4 source files", () => {
      const project = createProject();
      expect(project.getSourceFiles().length).to.equal(4);
    });

    it("should rename a name appropriately", () => {
      const project = createProject();
      const interfaceFile = project.getSourceFileOrThrow("testInterfaces.ts");
      interfaceFile.getInterfaces()[0].getProperties()[0].rename("newName");
      const variableFile = project.getSourceFileOrThrow("variableTestFile.ts");
      expect(variableFile.getFullText()).to.equal(`import * as testClasses from "./testClasses";\n\nlet myVar = new testClasses.TestClass().newName;\n`);
    });
  });

  describe(nameof<Project>("removeSourceFile"), () => {
    it("should remove the source file", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("myFile.ts", ``);
      expect(project.removeSourceFile(sourceFile)).to.equal(true);
      expect(project.removeSourceFile(sourceFile)).to.equal(false);
      expect(project.getSourceFiles().length).to.equal(0);
      expect(() => sourceFile.getChildCount()).to.throw(); // should be forgotten
    });
  });

  describe(nameof<Project>("save"), () => {
    it("should save all the unsaved source files asynchronously", async () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ fileSystem });
      project.createSourceFile("file1.ts", "").saveSync();
      project.createSourceFile("file2.ts", "");
      project.createSourceFile("file3.ts", "");
      await project.save();
      expect(project.getSourceFiles().map(f => f.isSaved())).to.deep.equal([true, true, true]);
      expect(fileSystem.getWriteLog().length).to.equal(3);
    });

    it("should delete any deleted source files & directories and save unsaved source files", async () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ fileSystem });
      const sourceFileToDelete = project.createDirectory("dir").createSourceFile("file.ts");
      sourceFileToDelete.saveSync();
      sourceFileToDelete.delete();
      const dirToDelete = project.createDirectory("dir2");
      dirToDelete.createSourceFile("file.ts");
      dirToDelete.saveSync();
      dirToDelete.delete();
      let sourceFileToUndelete = project.createSourceFile("file.ts");
      sourceFileToUndelete.saveSync();
      sourceFileToUndelete.delete();
      sourceFileToUndelete = project.createSourceFile("file.ts");

      await project.save();
      expect(fileSystem.getFiles().map(f => f[0])).to.deep.equal(["/file.ts"]);
      expect(fileSystem.getCreatedDirectories().sort()).to.deep.equal(["/dir"].sort());
    });
  });

  describe(nameof<Project>("saveSync"), () => {
    it("should save all the unsaved source files synchronously", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ fileSystem });
      project.createSourceFile("file1.ts", "").saveSync();
      project.createSourceFile("file2.ts", "");
      project.createSourceFile("file3.ts", "");
      project.saveSync();

      expect(project.getSourceFiles().map(f => f.isSaved())).to.deep.equal([true, true, true]);
      expect(fileSystem.getWriteLog().length).to.equal(3);
    });
  });

  function emitSetup(compilerOptions: CompilerOptions) {
    const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
    const project = new Project({ compilerOptions, fileSystem });
    project.createSourceFile("file1.ts", "const num1 = 1;");
    project.createSourceFile("file2.ts", "const num2 = 2;");
    return { fileSystem, project };
  }

  describe(nameof<Project>("emit"), () => {
    it("should emit multiple files when not specifying any options", async () => {
      const { project, fileSystem } = emitSetup({ noLib: true, outDir: "dist" });
      const result = await project.emit();
      expect(result).to.be.instanceof(EmitResult);

      const writeLog = fileSystem.getWriteLog();
      expect(writeLog[0].filePath).to.equal("/dist/file1.js");
      expect(writeLog[0].fileText).to.equal("\"use strict\";\nconst num1 = 1;\n");
      expect(writeLog[1].filePath).to.equal("/dist/file2.js");
      expect(writeLog[1].fileText).to.equal("\"use strict\";\nconst num2 = 2;\n");
      expect(writeLog.length).to.equal(2);
    });

    it("should emit the source file when specified", async () => {
      const { project, fileSystem } = emitSetup({ noLib: true, outDir: "dist" });
      await project.emit({ targetSourceFile: project.getSourceFile("file1.ts") });

      const writeLog = fileSystem.getWriteLog();
      expect(writeLog[0].filePath).to.equal("/dist/file1.js");
      expect(writeLog[0].fileText).to.equal("\"use strict\";\nconst num1 = 1;\n");
      expect(writeLog.length).to.equal(1);
    });

    it("should emit with bom if specified", async () => {
      const { project, fileSystem } = emitSetup({ noLib: true, outDir: "dist", emitBOM: true });
      await project.emit({ targetSourceFile: project.getSourceFile("file1.ts") });
      expect(fileSystem.getWriteLog()[0].fileText).to.equal("\uFEFF\"use strict\";\nconst num1 = 1;\n");
    });

    it("should only emit the declaration file when specified", async () => {
      const { project, fileSystem } = emitSetup({ noLib: true, outDir: "dist", declaration: true });
      await project.emit({ emitOnlyDtsFiles: true });

      const writeLog = fileSystem.getWriteLog();
      expect(writeLog[0].filePath).to.equal("/dist/file1.d.ts");
      expect(writeLog[0].fileText).to.equal("declare const num1 = 1;\n");
      expect(writeLog[1].filePath).to.equal("/dist/file2.d.ts");
      expect(writeLog[1].fileText).to.equal("declare const num2 = 2;\n");
      expect(writeLog.length).to.equal(2);
    });

    // tsgo's per-file emit is a forced one, so a targeted emit has to answer
    // noEmit and noEmitOnError itself; these check it answers them the same way
    // a whole-project emit does.
    it("should not emit the specified source file when noEmit is on", async () => {
      const { project, fileSystem } = emitSetup({ noLib: true, outDir: "dist", noEmit: true });
      const result = await project.emit({ targetSourceFile: project.getSourceFile("file1.ts") });
      expect(result.getEmitSkipped()).to.be.true;
      expect(fileSystem.getWriteLog().length).to.equal(0);
    });

    it("should not emit the specified source file when noEmitOnError is on and it has an error", async () => {
      // no noLib here: without the lib files every file has global-type errors
      const { project, fileSystem } = emitSetup({ outDir: "dist", noEmitOnError: true });
      project.createSourceFile("file3.ts", "const num3: number = '';");
      const result = await project.emit({ targetSourceFile: project.getSourceFile("file3.ts") });
      expect(result.getEmitSkipped()).to.be.true;
      expect(result.getDiagnostics().map(d => d.getCode())).to.deep.equal([2322]);
      expect(fileSystem.getWriteLog().length).to.equal(0);
    });

    it("should emit the specified source file when noEmitOnError is on and it has no error", async () => {
      const { project, fileSystem } = emitSetup({ outDir: "dist", noEmitOnError: true });
      const result = await project.emit({ targetSourceFile: project.getSourceFile("file1.ts") });
      expect(result.getEmitSkipped()).to.be.false;
      expect(fileSystem.getWriteLog().map(l => l.filePath)).to.deep.equal(["/dist/file1.js"]);
    });

    it("should only emit the declaration file for the specified source file when emitDeclarationOnly is on", async () => {
      const { project, fileSystem } = emitSetup({ noLib: true, outDir: "dist", declaration: true, emitDeclarationOnly: true });
      const result = await project.emit({ targetSourceFile: project.getSourceFile("file1.ts") });
      expect(result.getEmitSkipped()).to.be.false;

      const writeLog = fileSystem.getWriteLog();
      expect(writeLog.map(l => l.filePath)).to.deep.equal(["/dist/file1.d.ts"]);
      expect(writeLog[0].fileText).to.equal("declare const num1 = 1;\n");
    });

    it("should not emit the specified source file when emitDeclarationOnly is on and no declarations are emitted", async () => {
      const { project, fileSystem } = emitSetup({ noLib: true, outDir: "dist", emitDeclarationOnly: true });
      const result = await project.emit({ targetSourceFile: project.getSourceFile("file1.ts") });
      expect(result.getEmitSkipped()).to.be.true;
      expect(fileSystem.getWriteLog().length).to.equal(0);
    });

    // custom transformers are gone: tsgo emits in Go, and a JavaScript transform
    // cannot take part in that pipeline. See the note on EmitOptionsBase.
  });

  describe(nameof<Project>("emitSync"), () => {
    it("should emit synchronously", () => {
      const { project, fileSystem } = emitSetup({ noLib: true, outDir: "dist" });
      const result = project.emitSync();
      expect(result).to.be.instanceof(EmitResult);

      const writeLog = fileSystem.getWriteLog();
      expect(writeLog[0].filePath).to.equal("/dist/file1.js");
      expect(writeLog[0].fileText).to.equal("\"use strict\";\nconst num1 = 1;\n");
      expect(writeLog[1].filePath).to.equal("/dist/file2.js");
      expect(writeLog[1].fileText).to.equal("\"use strict\";\nconst num2 = 2;\n");
      expect(writeLog.length).to.equal(2);
    });

    it("should emit with bom if specified", () => {
      const { project, fileSystem } = emitSetup({ noLib: true, outDir: "dist", emitBOM: true });
      project.emitSync({ targetSourceFile: project.getSourceFile("file1.ts") });
      expect(fileSystem.getWriteLog()[0].fileText).to.equal("\uFEFF\"use strict\";\nconst num1 = 1;\n");
    });
  });

  describe(nameof<Project>("emitToMemory"), () => {
    it("should emit multiple files to memory", () => {
      const { project, fileSystem } = emitSetup({ noLib: true, outDir: "dist" });
      const result = project.emitToMemory();
      expect(result).to.be.instanceof(MemoryEmitResult);

      const writeLog = fileSystem.getWriteLog();
      expect(writeLog.length).to.equal(0);

      const files = result.getFiles();
      expect(files[0].filePath).to.equal("/dist/file1.js");
      expect(files[0].text).to.equal("\"use strict\";\nconst num1 = 1;\n");
      expect(files[1].filePath).to.equal("/dist/file2.js");
      expect(files[1].text).to.equal("\"use strict\";\nconst num2 = 2;\n");
      expect(files.length).to.equal(2);
    });
  });

  describe(nameof<Project>("getSourceFile"), () => {
    it("should get the first match based on the directory structure", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("dir/file.ts");
      const expectedFile = project.createSourceFile("file.ts");
      expect(project.getSourceFile("file.ts")!.getFilePath()).to.equal(expectedFile.getFilePath());
    });

    it("should get the first match based on the directory structure when specifying a dot slash", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("dir/file.ts");
      const expectedFile = project.createSourceFile("file.ts");
      expect(project.getSourceFile("./file.ts")!.getFilePath()).to.equal(expectedFile.getFilePath());
    });

    it("should get the first match based on the directory structure when using ../", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const expectedFile = project.createSourceFile("dir/file.ts");
      project.createSourceFile("file.ts");
      expect(project.getSourceFile("dir/../dir/file.ts")!.getFilePath()).to.equal(expectedFile.getFilePath());
    });

    it("should get the first match based on a file name", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("file.ts");
      const expectedFile = project.createSourceFile("dir/file2.ts");
      expect(project.getSourceFile("file2.ts")!.getFilePath()).to.equal(expectedFile.getFilePath());
    });

    it("should get when specifying an absolute path", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("dir/file.ts");
      const expectedFile = project.createSourceFile("file.ts");
      expect(project.getSourceFile("/file.ts")!.getFilePath()).to.equal(expectedFile.getFilePath());
    });

    it("should get the first match based on the directory structure when swapping the order of what was created first", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const expectedFile = project.createSourceFile("file.ts");
      project.createSourceFile("dir/file.ts");
      expect(project.getSourceFile("file.ts")!.getFilePath()).to.equal(expectedFile.getFilePath());
    });
  });

  describe(nameof<Project>("getSourceFileOrThrow"), () => {
    it("should throw when it can't find the source file based on a provided file name", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      expect(() => project.getSourceFileOrThrow("fileName.ts")).to.throw(
        "Could not find source file in project with the provided file name: fileName.ts",
      );
    });

    it("should throw when it can't find the source file based on a provided relative path", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      // this should show the absolute path in the error message
      expect(() => project.getSourceFileOrThrow("src/fileName.ts")).to.throw(
        "Could not find source file in project at the provided path: /src/fileName.ts",
      );
    });

    it("should throw when it can't find the source file based on a provided absolute path", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      expect(() => project.getSourceFileOrThrow("/fileName.ts")).to.throw(
        "Could not find source file in project at the provided path: /fileName.ts",
      );
    });

    it("should throw when it can't find the source file based on a provided condition", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      expect(() => project.getSourceFileOrThrow(() => false)).to.throw(
        "Could not find source file in project based on the provided condition.",
      );
    });

    it("should not throw when it finds the file", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("myFile.ts", "");
      expect(project.getSourceFileOrThrow("myFile.ts").getFilePath()).to.contain("myFile.ts");
    });
  });

  describe(nameof<Project>("getSourceFiles"), () => {
    it("should get all the source files added to the project sorted by directory structure", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("dir/child/file.ts");
      project.createSourceFile("dir/file.ts");
      project.createSourceFile("file1.ts");
      project.createSourceFile("File1.ts");
      project.createSourceFile("file2.ts");
      expect(project.getSourceFiles().map(s => s.getFilePath())).to.deep.equal([
        "/File1.ts", // uppercase first
        "/file1.ts",
        "/file2.ts",
        "/dir/file.ts",
        "/dir/child/file.ts",
      ]);
    });

    describe("globbing", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("file.ts", "");
      project.createSourceFile("src/file.ts", "");
      project.createSourceFile("src/test/file1.ts", "");
      project.createSourceFile("src/test/file1.d.ts", "");
      project.createSourceFile("src/test/file2.ts", "");
      project.createSourceFile("src/test/file3.ts", "");
      project.createSourceFile("src/test/file3.js", "");
      project.createSourceFile("src/test/folder/file.ts", "");

      it("should be able to do a file glob", () => {
        expect(project.getSourceFiles("**/test/**/*.ts").map(s => s.getFilePath())).to.deep.equal([
          "/src/test/file1.d.ts",
          "/src/test/file1.ts",
          "/src/test/file2.ts",
          "/src/test/file3.ts",
          "/src/test/folder/file.ts",
        ]);
      });

      it("should be able to do a file glob with a relative path", () => {
        expect(project.getSourceFiles("src/test/folder/*.ts").map(s => s.getFilePath())).to.deep.equal([
          "/src/test/folder/file.ts",
        ]);
      });

      it("should be able to do a file glob with a relative path with a dot", () => {
        expect(project.getSourceFiles("./src/test/folder/*.ts").map(s => s.getFilePath())).to.deep.equal([
          "/src/test/folder/file.ts",
        ]);
      });

      it("should be able to do a file glob with an absolute path", () => {
        expect(project.getSourceFiles("/src/test/folder/*.ts").map(s => s.getFilePath())).to.deep.equal([
          "/src/test/folder/file.ts",
        ]);
      });

      it("should be able to do a file glob with multiple patterns", () => {
        expect(project.getSourceFiles(["**/src/**/*.ts", "!**/src/test/**/*.ts", "!**/*.d.ts"]).map(s => s.getFilePath())).to.deep.equal([
          "/src/file.ts",
        ]);
      });
    });

    it("should not return files not in the project", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const subDirFile = project.createSourceFile("/dir/other.ts");
      project.createSourceFile("main.ts");
      project._context.inProjectCoordinator.setDirectoryAndFilesAsNotInProjectForTesting(subDirFile.getDirectory());
      assertHasSourceFiles(project, ["/main.ts"]);
    });
  });

  describe(nameof<Project>("forgetNodesCreatedInBlock"), () => {
    it("should work for a synchronous block", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      let sourceFile: SourceFile;
      let sourceFileNotNavigated: SourceFile;
      let classNode: Node;
      let namespaceNode: ModuleDeclaration;
      let namespaceKeywordNode: Node;
      let interfaceNode1: Node;
      let interfaceNode2: Node;
      let interfaceNode3: Node;
      let interfaceNode4: Node;
      let interfaceNode5: Node;
      const returnedNode = project.forgetNodesCreatedInBlock(remember => {
        sourceFile = project.createSourceFile(
          "test.ts",
          "class MyClass {} namespace MyNamespace { interface Interface1 {} interface Interface2 {} "
            + "interface Interface3 {} interface Interface4 {} }",
        );
        sourceFileNotNavigated = project.createSourceFile("test2.ts", "class MyClass {}");
        classNode = sourceFile.getClassOrThrow("MyClass");
        namespaceNode = sourceFile.getModuleOrThrow("MyNamespace");

        project.forgetNodesCreatedInBlock(remember2 => {
          interfaceNode2 = namespaceNode.getInterfaceOrThrow("Interface2");
          interfaceNode3 = namespaceNode.getInterfaceOrThrow("Interface3");
          interfaceNode4 = namespaceNode.getInterfaceOrThrow("Interface4");
          interfaceNode5 = namespaceNode.addInterface({ name: "Interface5" });
          remember2(interfaceNode3, interfaceNode4);
        });

        namespaceKeywordNode = namespaceNode.getFirstChildByKindOrThrow(SyntaxKind.NamespaceKeyword);
        interfaceNode1 = namespaceNode.getInterfaceOrThrow("Interface1");
        remember(interfaceNode1);

        return namespaceNode.addInterface({ name: "Interface6" });
      });

      expect(sourceFile!.wasForgotten()).to.be.false;
      expect(sourceFileNotNavigated!.wasForgotten()).to.be.false;
      expect(classNode!.wasForgotten()).to.be.true;
      expect(namespaceNode!.wasForgotten()).to.be.false;
      expect(namespaceKeywordNode!.wasForgotten()).to.be.true;
      expect(interfaceNode1!.wasForgotten()).to.be.false;
      expect(interfaceNode2!.wasForgotten()).to.be.true;
      expect(interfaceNode3!.wasForgotten()).to.be.false;
      expect(interfaceNode4!.wasForgotten()).to.be.false;
      expect(interfaceNode5!.wasForgotten()).to.be.true;
      expect(returnedNode.wasForgotten()).to.be.false;

      const newSourceFile = project.createSourceFile("file3.ts", "class MyClass {}");
      project.forgetNodesCreatedInBlock(() => {
        const classDec = newSourceFile.getClassOrThrow("MyClass");
        classDec.remove();
      });

      const newSourceFile2 = project.createSourceFile("file4.ts");
      project.forgetNodesCreatedInBlock(remember => {
        const classDec = newSourceFile2.addClass({ name: "Class" });
        classDec.forget();
        expect(() => remember(classDec)).to.throw(errors.InvalidOperationError);
      });

      expect(() =>
        project.forgetNodesCreatedInBlock(() => {
          throw new Error("");
        })
      ).to.throw();
      const result = project.forgetNodesCreatedInBlock(() => 5);
      assert<IsExact<typeof result, number>>(true);
      expect(result).to.equal(5);
    });

    describe("asynchronous", () => {
      it("should have forgotten the class or interface", async () => {
        const project = new Project({ useInMemoryFileSystem: true });
        const sourceFile = project.createSourceFile("file.ts");
        let interfaceDec: InterfaceDeclaration;
        let classDec: ClassDeclaration;
        const returnedNode = await project.forgetNodesCreatedInBlock(async remember => {
          // do something to cause this code to be added to the end of the execution queue
          await new Promise<void>((resolve, reject) => resolve());

          classDec = sourceFile.addClass({ name: "Class" });
          interfaceDec = sourceFile.addInterface({ name: "Interface" });
          remember(interfaceDec);
          return sourceFile.addInterface({ name: "ReturnedInterface" });
        });

        expect(classDec!.wasForgotten()).to.be.true;
        expect(interfaceDec!.wasForgotten()).to.be.false;
        expect(returnedNode.wasForgotten()).to.be.false;
      });

      it("should get the return value", async () => {
        const project = new Project({ useInMemoryFileSystem: true });
        const resultPromise = project.forgetNodesCreatedInBlock(() => Promise.resolve(5));
        assert<IsExact<typeof resultPromise, Promise<number>>>(true);
        const result = await resultPromise;
        expect(result).to.equal(5);
      });

      it("should forget nodes and pop the forget point when the promise rejects", async () => {
        const project = new Project({ useInMemoryFileSystem: true });
        const sourceFile = project.createSourceFile("file.ts", "class A {} class B {}");
        let classA!: ClassDeclaration;
        let classB!: ClassDeclaration;
        let caughtError: unknown;

        try {
          await project.forgetNodesCreatedInBlock(async remember => {
            await Promise.resolve();
            classA = sourceFile.getClassOrThrow("A");
            classB = sourceFile.getClassOrThrow("B");
            remember(classB);
            throw new Error("boom");
          });
        } catch (err) {
          caughtError = err;
        }

        expect(caughtError).to.be.instanceOf(Error);
        expect((caughtError as Error).message).to.equal("boom");
        expect(classA.wasForgotten()).to.be.true;
        expect(classB.wasForgotten()).to.be.false;
      });

      it("should pop the inner forget point when a nested async block rejects", async () => {
        const project = new Project({ useInMemoryFileSystem: true });
        const sourceFileA = project.createSourceFile("a.ts", "class A {}");
        const sourceFileB = project.createSourceFile("b.ts", "class B {}");
        const sourceFileC = project.createSourceFile("c.ts", "class C {}");
        let classA!: ClassDeclaration;
        let classB!: ClassDeclaration;
        let classC!: ClassDeclaration;

        await project.forgetNodesCreatedInBlock(async () => {
          classA = sourceFileA.getClassOrThrow("A");
          try {
            await project.forgetNodesCreatedInBlock(async () => {
              await Promise.resolve();
              classB = sourceFileB.getClassOrThrow("B");
              throw new Error("inner boom");
            });
          } catch {
            // expected
          }
          expect(classA.wasForgotten()).to.be.false;
          expect(classB.wasForgotten()).to.be.true;
          classC = sourceFileC.getClassOrThrow("C");
        });

        expect(classA.wasForgotten()).to.be.true;
        expect(classC.wasForgotten()).to.be.true;
      });

      it("should forget nodes when a custom thenable without finally rejects", async () => {
        const project = new Project({ useInMemoryFileSystem: true });
        const sourceFile = project.createSourceFile("file.ts", "class A {}");
        let classA!: ClassDeclaration;
        let caughtError: unknown;

        try {
          await project.forgetNodesCreatedInBlock(() => {
            classA = sourceFile.getClassOrThrow("A");
            return {
              then(_onFulfilled?: any, onRejected?: any) {
                return Promise.resolve().then(() => onRejected(new Error("thenable boom")));
              },
            } as Promise<void>;
          });
        } catch (err) {
          caughtError = err;
        }

        expect(caughtError).to.be.instanceOf(Error);
        expect((caughtError as Error).message).to.equal("thenable boom");
        expect(classA.wasForgotten()).to.be.true;
      });

      it("should forget other nodes if the promise resolves to a forgotten node", async () => {
        const project = new Project({ useInMemoryFileSystem: true });
        const sourceFile = project.createSourceFile("file.ts", "class A {} class B {}");
        let classA!: ClassDeclaration;
        let caughtError: unknown;

        try {
          await project.forgetNodesCreatedInBlock(async () => {
            await Promise.resolve();
            classA = sourceFile.getClassOrThrow("A");
            const classB = sourceFile.getClassOrThrow("B");
            classB.forget();
            return classB;
          });
        } catch (err) {
          caughtError = err;
        }

        expect(caughtError).to.be.instanceOf(errors.InvalidOperationError);
        expect(classA.wasForgotten()).to.be.true;
      });
    });
  });

  describe(nameof<Project>("compilerOptions"), () => {
    it("should reparse after modifying the compiler options", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("myFile.ts", `function myFunction(param: string) {}`);
      expect(sourceFile.getLanguageVersion()).to.equal(ScriptTarget.Latest);
      project.compilerOptions.set({ target: ScriptTarget.ES2015 });
      expect(sourceFile.getLanguageVersion()).to.equal(ScriptTarget.ES2015);
    });

    // `lib` is typed as the library file names, which is the form the
    // `typescript` package produced; a tsconfig's `lib` is short names
    it("should accept a lib given as library file names", () => {
      function setup(lib: string[]) {
        const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { lib, target: ScriptTarget.Latest } });
        project.createSourceFile("/a.ts", "const p = Promise.resolve(1);");
        return project.getPreEmitDiagnostics().map(d => d.getCode());
      }

      expect(setup(["lib.es2015.d.ts"])).to.deep.equal([]);
      // and the list is honoured rather than every library being loaded anyway:
      // 2585, `Promise` needs a lib of es2015 or later
      expect(setup(["lib.es5.d.ts"])).to.deep.equal([2585]);
      // the short name a tsconfig would use goes through untouched, and means the same
      expect(setup(["es2015"])).to.deep.equal([]);
      expect(setup(["es5"])).to.deep.equal([2585]);
    });

    it("should reject a lib that names no library", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { lib: ["lib.not-a-lib.d.ts"], target: ScriptTarget.Latest } });
      project.createSourceFile("/a.ts", "const a = 1;");
      // 6046: the argument for --lib must be one of the known libraries
      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.contain(6046);
    });
  });

  describe("ambient modules", () => {
    function getProject() {
      const project = new Project({ useInMemoryFileSystem: true });
      const fileSystem = project.getFileSystem();

      fileSystem.writeFileSync(
        "/node_modules/@types/jquery/index.d.ts",
        `
    declare module 'jquery' {
        export = jQuery;
    }
    declare const jQuery: JQueryStatic;
    interface JQueryStatic {
        test: string;
    }`,
      );
      fileSystem.writeFileSync(
        "/node_modules/@types/jquery/package.json",
        `{ "name": "@types/jquery", "version": "1.0.0", "typeScriptVersion": "2.3" }`,
      );

      project.createSourceFile("test.ts", "import * as ts from 'jquery';");
      return project;
    }

    describe(nameof<Project>("getAmbientModules"), () => {
      it("should get when exist", () => {
        const project = getProject();
        expect(project.getAmbientModules().map(m => m.getName())).to.deep.equal([`"jquery"`]);
      });

      it("should get when doesn't exist", () => {
        const project = new Project({ useInMemoryFileSystem: true });
        expect(project.getAmbientModules().length).to.equal(0);
      });
    });

    describe(nameof<Project>("getAmbientModule"), () => {
      function doTest(moduleName: string, expectedName: string | undefined) {
        const project = getProject();
        const ambientModule = project.getAmbientModule(moduleName);
        expect(ambientModule?.getName()).to.equal(expectedName);
      }

      it("should find when using single quotes", () => doTest(`'jquery'`, `"jquery"`));
      it("should find when using double quotes", () => doTest(`"jquery"`, `"jquery"`));
      it("should find when using no quotes", () => doTest("jquery", `"jquery"`));
      it("should not find when does not exist", () => doTest("other-module", undefined));
    });

    describe(nameof<Project>("getAmbientModuleOrThrow"), () => {
      function doTest(moduleName: string, expectedName: string | undefined) {
        const project = getProject();

        if (expectedName != null)
          expect(project.getAmbientModuleOrThrow(moduleName).getName()).to.equal(expectedName);
        else
          expect(() => project.getAmbientModuleOrThrow(moduleName)).to.throw();
      }

      it("should find when using single quotes", () => doTest(`'jquery'`, `"jquery"`));
      it("should find when using double quotes", () => doTest(`"jquery"`, `"jquery"`));
      it("should find when using no quotes", () => doTest("jquery", `"jquery"`));
      it("should not find when does not exist", () => doTest("other-module", undefined));
    });
  });

  describe("manipulating then getting something from the type checker", () => {
    it("should not error after manipulation", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("myFile.ts", `function myFunction(param: string) {}`);
      const param = sourceFile.getFunctions()[0].getParameters()[0];
      expect(param.getType().getText()).to.equal("string");
      param.setType("number");
      expect(param.getType().getText()).to.equal("number");
    });
  });

  describe(nameof<Project>("getPreEmitDiagnostics"), () => {
    // tsgo reports an options diagnostic from both its program and its global
    // category, so the categories have to be deduplicated the way the
    // `typescript` package deduplicated them
    it("should report an options diagnostic once", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowJs: true } });
      project.createSourceFile("/a.js", "var x = 1;");
      // 5055: cannot write file because it would overwrite an input file
      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([5055]);
    });

    // the compiler is only opened on the document registry's own config, so a
    // complaint about the caller's tsconfig is not in any of its categories
    it("should report a diagnostic from the caller's own tsconfig", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([
        { filePath: "/tsconfig.json", text: `{ "compilerOptions": { "notARealOption": true } }` },
        { filePath: "/a.ts", text: "export const a = 1;\n" },
      ]);
      const project = new Project({ tsConfigFilePath: "/tsconfig.json", fileSystem });
      // 5023: unknown compiler option
      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([5023]);
      expect(project.getSourceFileOrThrow("/a.ts").getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([5023]);
    });

    it("should keep the message chain of a deduplicated diagnostic", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { outDir: "/dist", rootDir: "/nope" } });
      project.createSourceFile("/a.ts", "var x = 1;");
      const diagnostics = project.getPreEmitDiagnostics();
      // 6059: the file is not under the rootDir
      expect(diagnostics.map(d => d.getCode())).to.deep.equal([6059]);
      // 1430: the elaboration naming the rootDir the compiler inferred instead
      expect(diagnostics[0].getMessageChain()?.map(m => m.getCode())).to.deep.equal([1430]);
    });

    // ts-morph writes the config the compiler opens its project from, so the
    // project having no source files is not something to report to the caller
    it("should not report the synthetic config's file list being empty", () => {
      expect(new Project({ useInMemoryFileSystem: true }).getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([]);
    });

    it("should not report an empty file list after the last file is removed", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.removeSourceFile(project.createSourceFile("/a.ts", "var x = 1;"));
      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([]);
    });
  });

  describe(nameof<Project>("formatDiagnosticsWithColorAndContext"), () => {
    function setup() {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("test.ts", "const t; const u;");
      return project;
    }

    function testForLineFeed(text: string) {
      expect(text.indexOf("\r\n")).to.equal(-1);
    }

    function testForCarriageReturnLineFeed(text: string) {
      expect(text.split("\n").slice(0, -1).every(line => line[line.length - 1] === "\r")).to.be.true;
    }

    it("should get the text formatted based on the OS", () => {
      const project = setup();
      const text = project.formatDiagnosticsWithColorAndContext(project.getPreEmitDiagnostics());
      if (EOL === "\n")
        testForLineFeed(text);
      if (EOL === "\r\n")
        testForCarriageReturnLineFeed(text);
    });

    it("should use line feeds when passed in", () => {
      const project = setup();
      const text = project.formatDiagnosticsWithColorAndContext(project.getPreEmitDiagnostics(), { newLineChar: "\n" });
      testForLineFeed(text);
    });

    it("should use carriage return line feeds when passed in", () => {
      const project = setup();
      const text = project.formatDiagnosticsWithColorAndContext(project.getPreEmitDiagnostics(), { newLineChar: "\r\n" });
      testForCarriageReturnLineFeed(text);
    });

    it("should include ANSI colors, source context, and squiggle underline", () => {
      const project = setup();
      const text = project.formatDiagnosticsWithColorAndContext(project.getPreEmitDiagnostics(), { newLineChar: "\n" });
      expect(text).to.contain("\u001b[");
      expect(text).to.contain("const t; const u;");
      expect(text).to.contain("~");
    });
  });

  describe(nameof<ProjectOptions>("initialHeapSize"), () => {
    it("should accept initialHeapSize: 0 and explicit byte counts", () => {
      for (const initialHeapSize of [0, 32 * 1024 * 1024]) {
        const project = new Project({ useInMemoryFileSystem: true, initialHeapSize });
        project.createSourceFile("/a.ts", "export const x: number = 1;");
        expect(project.getPreEmitDiagnostics().length).to.equal(0);
      }
    });
  });

  describe(nameof<Project>("getModuleResolutionHost"), () => {
    function setup() {
      const project = new Project({ useInMemoryFileSystem: true });
      const moduleResolutionHost = project.getModuleResolutionHost();
      return {
        project,
        fileSystem: project.getFileSystem(),
        moduleResolutionHost,
      };
    }

    it("should get if a directory exists on the file system", () => {
      const { moduleResolutionHost, fileSystem } = setup();
      fileSystem.mkdirSync("/dir");
      expect(moduleResolutionHost.directoryExists!("/dir")).to.be.true;
      expect(moduleResolutionHost.directoryExists!("/dir2")).to.be.false;
    });

    it("should get if a directory exists in the project", () => {
      const { moduleResolutionHost, project } = setup();
      project.createDirectory("/dir");
      expect(moduleResolutionHost.directoryExists!("/dir")).to.be.true;
    });

    it("should get if a file exists on the file system", () => {
      const { moduleResolutionHost, fileSystem } = setup();
      fileSystem.writeFileSync("/file.ts", "");
      expect(moduleResolutionHost.fileExists!("/file.ts")).to.be.true;
      expect(moduleResolutionHost.fileExists!("/file2.ts")).to.be.false;
    });

    it("should get if a file exists in the project", () => {
      const { moduleResolutionHost, project } = setup();
      project.createSourceFile("/file.ts", "");
      expect(moduleResolutionHost.fileExists!("/file.ts")).to.be.true;
    });

    it("should read the contents of a file when it exists on the file system", () => {
      const { moduleResolutionHost, fileSystem } = setup();
      const contents = "test";
      fileSystem.writeFileSync("/file.ts", contents);
      expect(moduleResolutionHost.readFile!("/file.ts")).to.equal(contents);
    });

    it("should read the contents of a file when it exists in the project", () => {
      const { moduleResolutionHost, project } = setup();
      const contents = "test";
      project.createSourceFile("/file.ts", contents);
      expect(moduleResolutionHost.readFile!("/file.ts")).to.equal(contents);
    });

    it("should return undefined when reading a file that doesn't exist", () => {
      const { moduleResolutionHost } = setup();
      expect(moduleResolutionHost.readFile!("/file.ts")).to.be.undefined;
    });

    it("should get the current directory", () => {
      const { moduleResolutionHost } = setup();
      expect(moduleResolutionHost.getCurrentDirectory!()).to.equal("/");
    });

    it("should read the directories in a folder on the file system", () => {
      const { moduleResolutionHost, fileSystem } = setup();
      fileSystem.mkdirSync("/dir1");
      fileSystem.mkdirSync("/dir2");
      expect(moduleResolutionHost.getDirectories!("/")).to.deep.equal([
        "/dir1",
        "/dir2",
      ]);
    });

    it("should read the directories in a folder combining that with directores that exist in the project", () => {
      const { moduleResolutionHost, fileSystem, project } = setup();
      fileSystem.mkdirSync("/dir1");
      fileSystem.writeFileSync("/file.ts", "");
      project.createDirectory("/dir2").saveSync(); // exists on both file system and project
      project.createDirectory("/dir3");
      expect(moduleResolutionHost.getDirectories!("/")).to.deep.equal([
        "/dir1",
        "/dir2",
        "/dir3",
      ]);
    });

    it("should read directories inside an unsaved nested folder and return empty array for missing folders", () => {
      const { moduleResolutionHost, project } = setup();
      project.createSourceFile("/node_modules/@types/node/index.d.ts", "");
      expect(moduleResolutionHost.getDirectories!("/node_modules/@types")).to.deep.equal([
        "/node_modules/@types/node",
      ]);
      expect(moduleResolutionHost.getDirectories!("/does-not-exist")).to.deep.equal([]);
    });

    it("should get the real path", () => {
      const { moduleResolutionHost, fileSystem } = setup();
      fileSystem.realpathSync = p => p + "_RealPath";
      expect(moduleResolutionHost.realpath!("/test")).to.equal("/test_RealPath");
    });

    it("should not have a trace function", () => {
      const { moduleResolutionHost } = setup();
      // This hasn't been implemented and I'm not sure it will be.
      // Looking at the compiler API code, it seems this writes to
      // stdout. Probably best to let people implement this themselves
      // if they want it.
      expect(moduleResolutionHost.trace).to.be.undefined;
    });
  });

  describe(nameof<Project>("getConfigFileParsingDiagnostics"), () => {
    it("should get the diagnostics found when parsing the tsconfig.json file", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/tsconfig.json", `{ "fies": [] }`);
      const project = new Project({ fileSystem, tsConfigFilePath: "/tsconfig.json" });
      expect(project.getConfigFileParsingDiagnostics().map(d => d.getMessageText())).to.deep.equal([
        `No inputs were found in config file '/tsconfig.json'. Specified 'include' paths were '["**/*"]' and 'exclude' paths were '[]'.`,
      ]);
    });
  });

  describe("project references", () => {
    function createMultiProjectFileSystem(options: {
      buildLib?: boolean;
      explicitConfigFile?: boolean;
      libComposite?: boolean;
      useExtends?: boolean;
    } = {}) {
      const { buildLib = true, explicitConfigFile = false, libComposite = true, useExtends = false } = options;
      const fileSystem = new InMemoryFileSystemHost();
      if (useExtends) {
        fileSystem.writeFileSync(
          "/tsconfig.base.json",
          JSON.stringify({
            compilerOptions: { strict: true, declaration: true, composite: libComposite },
          }),
        );
      }
      const libConfigPath = explicitConfigFile ? "/nodeLib/tsconfig.lib.json" : "/nodeLib/tsconfig.json";
      fileSystem.writeFileSync(
        libConfigPath,
        JSON.stringify(
          useExtends
            ? { extends: "../tsconfig.base.json", compilerOptions: { outDir: "dist" } }
            : { compilerOptions: { strict: true, outDir: "dist", declaration: true, composite: libComposite } },
        ),
      );
      fileSystem.writeFileSync(
        "/nodeLib/index.ts",
        `export interface Greeting { message: string; }\nexport function greet(name: string): Greeting { let bad: string = 1; return { message: name }; }\n`,
      );
      if (buildLib) {
        fileSystem.writeFileSync(
          "/nodeLib/dist/index.d.ts",
          `export interface Greeting {\n    message: string;\n}\nexport declare function greet(name: string): Greeting;\n`,
        );
      }
      fileSystem.writeFileSync(
        "/nodeApp/tsconfig.json",
        JSON.stringify({
          compilerOptions: { strict: true, outDir: "dist" },
          references: [{ path: explicitConfigFile ? "../nodeLib/tsconfig.lib.json" : "../nodeLib" }],
        }),
      );
      fileSystem.writeFileSync(
        "/nodeApp/index.ts",
        `import { greet } from "../nodeLib";\nexport const greeting = greet("world");\nexport const msg = greeting.message;\n`,
      );
      return fileSystem;
    }

    it("should resolve built composite project references via declaration files and ignore errors in unreferenced lib source", () => {
      const fileSystem = createMultiProjectFileSystem({ buildLib: true });
      const project = new Project({ fileSystem, tsConfigFilePath: "/nodeApp/tsconfig.json" });

      assertHasSourceFiles(project, ["/nodeApp/index.ts", "/nodeLib/dist/index.d.ts"]);
      expect(project.getPreEmitDiagnostics()).to.deep.equal([]);

      const appFile = project.getSourceFileOrThrow("/nodeApp/index.ts");
      expect(appFile.getImportDeclarationOrThrow("../nodeLib").getModuleSpecifierSourceFile()?.getFilePath())
        .to.equal("/nodeLib/dist/index.d.ts");
      expect(appFile.getVariableDeclarationOrThrow("msg").getType().getText()).to.equal("string");

      const program = project.getProgram().compilerObject;
      expect(program.getProjectReferences()?.map(r => r.path)).to.deep.equal(["/nodeLib"]);

      const ls = project.getLanguageService();
      expect(ls.getProgram().compilerObject.getProjectReferences()?.map(r => r.path)).to.deep.equal(["/nodeLib"]);
      const callExpr = appFile.getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression);
      expect(ls.getDefinitions(callExpr.getExpression()).map(d => d.getSourceFile().getFilePath())).to.deep.equal(["/nodeLib/dist/index.d.ts"]);

      expect(project.emitToMemory().getFiles().map(f => f.filePath)).to.deep.equal(["/nodeApp/dist/index.js"]);

      // editing a source file re-runs type checking against the referenced declarations
      appFile.addStatements("export const wrong: number = greeting.message;");
      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([2322]);
    });

    it("should report TS6305 when a referenced composite project has not been built and recover after building", () => {
      const fileSystem = createMultiProjectFileSystem({ buildLib: false });
      const project = new Project({ fileSystem, tsConfigFilePath: "/nodeApp/tsconfig.json" });

      assertHasSourceFiles(project, ["/nodeApp/index.ts"]);
      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([6305]);

      project.getFileSystem().writeFileSync(
        "/nodeLib/dist/index.d.ts",
        `export interface Greeting {\n    message: string;\n}\nexport declare function greet(name: string): Greeting;\n`,
      );
      project.getSourceFileOrThrow("/nodeApp/index.ts").addStatements("export const ok = true;");
      expect(project.getPreEmitDiagnostics()).to.deep.equal([]);
    });

    it("should resolve project references specified by explicit config file path with extends", () => {
      const fileSystem = createMultiProjectFileSystem({ buildLib: true, explicitConfigFile: true, useExtends: true });
      const project = new Project({ fileSystem, tsConfigFilePath: "/nodeApp/tsconfig.json" });

      assertHasSourceFiles(project, ["/nodeApp/index.ts", "/nodeLib/dist/index.d.ts"]);
      expect(project.getPreEmitDiagnostics()).to.deep.equal([]);
      expect(project.getSourceFileOrThrow("/nodeApp/index.ts").getVariableDeclarationOrThrow("msg").getType().getText()).to.equal("string");
      expect(project.getProgram().compilerObject.getProjectReferences()?.map(r => r.path))
        .to.deep.equal(["/nodeLib/tsconfig.lib.json"]);
    });

    it("should report diagnostics for non-composite and missing project references without leaking tsconfig files into the project", () => {
      const nonCompositeFs = createMultiProjectFileSystem({ buildLib: true, libComposite: false });
      const nonCompositeProject = new Project({ fileSystem: nonCompositeFs, tsConfigFilePath: "/nodeApp/tsconfig.json" });
      const nonCompositeDiags = nonCompositeProject.getPreEmitDiagnostics();
      expect(nonCompositeDiags.map(d => d.getCode())).to.deep.equal([6306]);
      expect(nonCompositeDiags[0].getSourceFile()).to.be.undefined;
      expect(nonCompositeDiags[0].getLineNumber()).to.be.undefined;
      expect(nonCompositeProject.formatDiagnosticsWithColorAndContext(nonCompositeDiags)).to.contain("TS6306");
      nonCompositeProject.resolveSourceFileDependencies();
      assertHasSourceFiles(nonCompositeProject, ["/nodeApp/index.ts", "/nodeLib/dist/index.d.ts"]);
      expect(nonCompositeProject.getDirectoryOrThrow("/nodeApp").getSourceFiles().map(s => s.getFilePath())).to.deep.equal(["/nodeApp/index.ts"]);

      const missingFs = new InMemoryFileSystemHost();
      missingFs.writeFileSync("/app/tsconfig.json", JSON.stringify({ references: [{ path: "../missing" }] }));
      missingFs.writeFileSync("/app/index.ts", "export const x = 1;");
      const missingProject = new Project({ fileSystem: missingFs, tsConfigFilePath: "/app/tsconfig.json" });
      const missingDiags = missingProject.getPreEmitDiagnostics();
      expect(missingDiags.map(d => d.getCode())).to.deep.equal([6053]);
      expect(missingDiags[0].getSourceFile()).to.be.undefined;
      assertHasSourceFiles(missingProject, ["/app/index.ts"]);
    });

    it("should support transitive project references and transitive reference diagnostics", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/lib/tsconfig.json", JSON.stringify({ compilerOptions: { composite: true, outDir: "dist", declaration: true } }));
      fileSystem.writeFileSync("/lib/index.ts", "export interface Item { id: number; }");
      fileSystem.writeFileSync("/lib/dist/index.d.ts", "export interface Item { id: number; }\n");
      fileSystem.writeFileSync(
        "/mid/tsconfig.json",
        JSON.stringify({ compilerOptions: { composite: true, outDir: "dist", declaration: true }, references: [{ path: "../lib" }] }),
      );
      fileSystem.writeFileSync("/mid/index.ts", `import { Item } from "../lib";\nexport function getItem(): Item { return { id: 42 }; }\n`);
      fileSystem.writeFileSync("/mid/dist/index.d.ts", `import { Item } from "../lib";\nexport declare function getItem(): Item;\n`);
      fileSystem.writeFileSync(
        "/app/tsconfig.json",
        JSON.stringify({ compilerOptions: { strict: true, outDir: "dist" }, references: [{ path: "../mid" }] }),
      );
      fileSystem.writeFileSync("/app/index.ts", `import { getItem } from "../mid";\nexport const id = getItem().id;\n`);

      const project = new Project({ fileSystem, tsConfigFilePath: "/app/tsconfig.json" });
      expect(project.getPreEmitDiagnostics()).to.deep.equal([]);
      expect(project.getSourceFileOrThrow("/app/index.ts").getVariableDeclarationOrThrow("id").getType().getText()).to.equal("number");
      assertHasSourceFiles(project, ["/app/index.ts", "/lib/dist/index.d.ts", "/mid/dist/index.d.ts"]);
      expect(project.getProgram().compilerObject.getProjectReferences()?.map(r => r.path)).to.deep.equal(["/mid"]);

      // transitive missing reference diagnostic does not leak intermediate tsconfig into project
      const brokenFs = new InMemoryFileSystemHost();
      brokenFs.writeFileSync("/app/tsconfig.json", JSON.stringify({ compilerOptions: { outDir: "dist" }, references: [{ path: "../mid" }] }));
      brokenFs.writeFileSync("/app/index.ts", "export const x = 1;");
      brokenFs.writeFileSync(
        "/mid/tsconfig.json",
        JSON.stringify({ compilerOptions: { composite: true, outDir: "dist" }, references: [{ path: "../missing" }] }),
      );
      brokenFs.writeFileSync("/mid/index.ts", "export const y = 2;");

      const brokenProject = new Project({ fileSystem: brokenFs, tsConfigFilePath: "/app/tsconfig.json" });
      const diags = brokenProject.getPreEmitDiagnostics();
      expect(diags.map(d => d.getCode())).to.deep.equal([6053]);
      expect(diags[0].getSourceFile()).to.be.undefined;
      brokenProject.resolveSourceFileDependencies();
      assertHasSourceFiles(brokenProject, ["/app/index.ts"]);
    });

    it("should support circular project references including after compilerOptions.set", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/a/tsconfig.json",
        JSON.stringify({ compilerOptions: { composite: true, outDir: "dist", strict: false }, references: [{ path: "../b" }] }),
      );
      fileSystem.writeFileSync("/a/index.ts", `import { b } from "../b";\nexport function compute(x) { return b + x; }\nexport const a: number = b + 1;\n`);
      fileSystem.writeFileSync(
        "/b/tsconfig.json",
        JSON.stringify({ compilerOptions: { composite: true, outDir: "dist" }, references: [{ path: "../a" }] }),
      );
      fileSystem.writeFileSync("/b/index.ts", `import { a } from "../a";\nexport const b: number = a + 1;\n`);
      fileSystem.writeFileSync("/b/dist/index.d.ts", `export declare const b: number;\n`);

      const project = new Project({ fileSystem, tsConfigFilePath: "/a/tsconfig.json" });
      assertHasSourceFiles(project, ["/a/index.ts", "/b/dist/index.d.ts"]);
      expect(project.getPreEmitDiagnostics()).to.deep.equal([]);
      const fileA = project.getSourceFileOrThrow("/a/index.ts");
      expect(fileA.getVariableDeclarationOrThrow("a").getType().getText()).to.equal("number");
      expect(project.getProgram().getSemanticDiagnostics(fileA)).to.deep.equal([]);

      // changing compiler options invalidates cached configFile while preserving circular reference handling
      project.compilerOptions.set({ noImplicitAny: true });
      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([7006]);
      expect(project.getProgram().compilerObject.getSourceFile("/a/index.ts")).to.not.be.undefined;
      expect(project.getProgram().getSemanticDiagnostics(fileA).map(d => d.getCode())).to.deep.equal([7006]);
    });

    it("should respect skipAddingFilesFromTsConfig and skipFileDependencyResolution with project references", () => {
      const fileSystem = createMultiProjectFileSystem({ buildLib: true });

      const skippedAddProject = new Project({
        fileSystem,
        tsConfigFilePath: "/nodeApp/tsconfig.json",
        skipAddingFilesFromTsConfig: true,
      });
      assertHasSourceFiles(skippedAddProject, []);
      expect(skippedAddProject.getProgram().compilerObject.getProjectReferences()?.map(r => r.path)).to.deep.equal(["/nodeLib"]);
      skippedAddProject.addSourceFilesFromTsConfig("/nodeApp/tsconfig.json");
      expect(skippedAddProject.getPreEmitDiagnostics()).to.deep.equal([]);
      expect(skippedAddProject.getSourceFileOrThrow("/nodeApp/index.ts").getVariableDeclarationOrThrow("msg").getType().getText()).to.equal("string");

      const skippedDepsProject = new Project({
        fileSystem,
        tsConfigFilePath: "/nodeApp/tsconfig.json",
        skipFileDependencyResolution: true,
      });
      assertHasSourceFiles(skippedDepsProject, ["/nodeApp/index.ts"]);
      const resolved = skippedDepsProject.resolveSourceFileDependencies();
      expect(resolved.map(s => s.getFilePath())).to.deep.equal(["/nodeLib/dist/index.d.ts"]);
      assertHasSourceFiles(skippedDepsProject, ["/nodeApp/index.ts", "/nodeLib/dist/index.d.ts"]);
    });

    it("should support solution-style tsconfig.json files with empty files and references", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/tsconfig.json",
        JSON.stringify({
          files: [],
          references: [{ path: "./tsconfig.app.json" }, { path: "./tsconfig.node.json" }],
        }),
      );
      fileSystem.writeFileSync("/tsconfig.app.json", JSON.stringify({ compilerOptions: { composite: true }, files: ["src/app.ts"] }));
      fileSystem.writeFileSync("/tsconfig.node.json", JSON.stringify({ compilerOptions: { composite: true }, files: ["scripts/build.ts"] }));
      fileSystem.writeFileSync("/src/app.ts", "export const app = 1;");
      fileSystem.writeFileSync("/scripts/build.ts", "export const build = 2;");

      const project = new Project({ fileSystem, tsConfigFilePath: "/tsconfig.json" });
      assertHasSourceFiles(project, []);
      expect(project.getConfigFileParsingDiagnostics()).to.deep.equal([]);
      expect(project.getPreEmitDiagnostics()).to.deep.equal([]);
      expect(project.getProgram().compilerObject.getProjectReferences()?.map(r => r.path))
        .to.deep.equal(["/tsconfig.app.json", "/tsconfig.node.json"]);
    });

    it("should pick up changes to an extended base config of a referenced project", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/tsconfig.base.json",
        JSON.stringify({ compilerOptions: { composite: false, declaration: true, outDir: "${configDir}/dist" } }),
      );
      fileSystem.writeFileSync("/nodeLib/tsconfig.json", JSON.stringify({ extends: "../tsconfig.base.json" }));
      fileSystem.writeFileSync("/nodeLib/index.ts", "export function greet(): string { let bad: string = 1; return bad; }");
      fileSystem.writeFileSync("/nodeLib/dist/index.d.ts", "export declare function greet(): string;\n");
      fileSystem.writeFileSync(
        "/nodeApp/tsconfig.json",
        JSON.stringify({ compilerOptions: { strict: true, outDir: "dist" }, references: [{ path: "../nodeLib" }] }),
      );
      fileSystem.writeFileSync("/nodeApp/index.ts", `import { greet } from "../nodeLib";\nexport const msg: string = greet();\n`);

      const project = new Project({ fileSystem, tsConfigFilePath: "/nodeApp/tsconfig.json" });
      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([6306]);

      project.getFileSystem().writeFileSync(
        "/tsconfig.base.json",
        JSON.stringify({ compilerOptions: { composite: true, declaration: true, outDir: "${configDir}/build" } }),
      );
      project.getFileSystem().writeFileSync("/nodeLib/build/index.d.ts", "export declare function greet(): string;\n");
      const appFile = project.getSourceFileOrThrow("/nodeApp/index.ts");
      appFile.addStatements("export const updated = true;");

      expect(project.getPreEmitDiagnostics()).to.deep.equal([]);
      expect(project.getProgram().compilerObject.getSourceFile("/nodeLib/build/index.d.ts")).to.not.be.undefined;
      expect(project.getProgram().getSemanticDiagnostics(appFile)).to.deep.equal([]);
    });

    it("should handle differently-cased project references on a case-insensitive file system", () => {
      const fileSystem = createCaseInsensitiveFileSystem({
        "/lib/tsconfig.json": JSON.stringify({ compilerOptions: { composite: true, outDir: "dist", declaration: true } }),
        "/lib/index.ts": "export const x: number = 1;",
        "/lib/dist/index.d.ts": "export declare const x: number;\n",
        "/mid/tsconfig.json": JSON.stringify({
          compilerOptions: { composite: true, outDir: "dist", declaration: true },
          references: [{ path: "../lib" }],
        }),
        "/mid/index.ts": `import { x } from "../lib";\nexport const y = x + 1;\n`,
        "/mid/dist/index.d.ts": "export declare const y: number;\n",
        "/app/tsconfig.json": JSON.stringify({
          compilerOptions: { strict: true, outDir: "dist", forceConsistentCasingInFileNames: false },
          references: [{ path: "../Lib" }, { path: "../mid" }],
        }),
        "/app/index.ts": `import { x } from "../lib";\nimport { y } from "../mid";\nexport const z: number = x + y;\n`,
      });

      const project = new Project({ fileSystem, tsConfigFilePath: "/app/tsconfig.json" });
      expect(project.getPreEmitDiagnostics()).to.deep.equal([]);
      const appFile = project.getSourceFileOrThrow("/app/index.ts");
      expect(project.getProgram().getSemanticDiagnostics(appFile)).to.deep.equal([]);
      expect(project.getProgram().compilerObject.getProjectReferences()?.map(r => r.path)).to.deep.equal(["/Lib", "/mid"]);
      expect(appFile.getVariableDeclarationOrThrow("z").getType().getText()).to.equal("number");
    });

    it("should update lazy references when adding referenced declarations or moving files in a project with references", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/nodeLib/tsconfig.json",
        JSON.stringify({ compilerOptions: { composite: true, declaration: true, rootDir: "src", outDir: "dist" } }),
      );
      fileSystem.writeFileSync("/nodeLib/src/helper.ts", "export const helper = 1;\n");
      fileSystem.writeFileSync("/nodeLib/src/index.ts", "export const greeting = 'hi';\n");
      fileSystem.writeFileSync("/nodeLib/dist/index.d.ts", "export declare const greeting: string;\n");
      fileSystem.writeFileSync(
        "/nodeApp/tsconfig.json",
        JSON.stringify({ compilerOptions: { strict: true, outDir: "dist" }, references: [{ path: "../nodeLib" }] }),
      );
      fileSystem.writeFileSync("/nodeApp/index.ts", `import { helper } from "../nodeLib/src/helper";\nexport const value = helper;\n`);
      fileSystem.writeFileSync("/nodeApp/sub/moved.ts", `import { greeting } from "../nodeLib/src";\nexport const msg = greeting;\n`);

      const project = new Project({ fileSystem, tsConfigFilePath: "/nodeApp/tsconfig.json" });
      const appFile = project.getSourceFileOrThrow("/nodeApp/index.ts");
      const movedFile = project.getSourceFileOrThrow("/nodeApp/sub/moved.ts");
      const libIndexDts = project.addSourceFileAtPath("/nodeLib/dist/index.d.ts");

      // populate lazy reference containers while both imports are unresolved
      expect(appFile.getReferencedSourceFiles()).to.deep.equal([]);
      expect(movedFile.getReferencedSourceFiles()).to.deep.equal([]);
      expect(libIndexDts.getReferencingSourceFiles()).to.deep.equal([]);

      // adding the built declaration file under outDir resolves the previously unresolved import
      const helperDts = project.createSourceFile("/nodeLib/dist/helper.d.ts", "export declare const helper: number;\n");
      expect(helperDts.getReferencingSourceFiles().map(f => f.getFilePath())).to.deep.equal(["/nodeApp/index.ts"]);

      // moving a file so its previously unresolved import resolves via the project reference updates references
      movedFile.move("/nodeApp/moved.ts");
      expect(libIndexDts.getReferencingSourceFiles().map(f => f.getFilePath())).to.deep.equal(["/nodeApp/moved.ts"]);
    });
  });

  describe(nameof<Project>("dispose"), () => {
    it("should dispose the document registry once and be idempotent", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      project.createSourceFile("file.ts", "export const x = 1;");
      project.getPreEmitDiagnostics();

      const documentRegistry = project._context.compilerFactory.documentRegistry;
      const originalDispose = documentRegistry.dispose.bind(documentRegistry);
      let disposeCount = 0;
      documentRegistry.dispose = () => {
        disposeCount++;
        return originalDispose();
      };

      project.dispose();
      expect(disposeCount).to.equal(1);

      project.dispose();
      expect(disposeCount).to.equal(1);
    });

    it("should forget cached source files and nodes", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("file.ts", "export class Foo { bar() {} }");
      const classDecl = sourceFile.getClassOrThrow("Foo");
      const methodDecl = classDecl.getMethodOrThrow("bar");

      project.getPreEmitDiagnostics();
      expect(sourceFile.wasForgotten()).to.be.false;
      expect(classDecl.wasForgotten()).to.be.false;
      expect(methodDecl.wasForgotten()).to.be.false;

      project.dispose();

      expect(sourceFile.wasForgotten()).to.be.true;
      expect(classDecl.wasForgotten()).to.be.true;
      expect(methodDecl.wasForgotten()).to.be.true;
      expect(project.getSourceFiles()).to.deep.equal([]);
      expect(project.getDirectories()).to.deep.equal([]);
    });

    it("should throw when accessing underlying compiler objects or disposed nodes after disposal", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("file.ts", "export const x = 1;");
      const varStmt = sourceFile.getVariableStatements()[0];
      project.getPreEmitDiagnostics();
      project.dispose();

      expect(() => project.getPreEmitDiagnostics()).to.throw(errors.InvalidOperationError);
      expect(() => project.getProgram().compilerObject).to.throw(errors.InvalidOperationError);
      expect(() => project.getTypeChecker().compilerObject).to.throw(errors.InvalidOperationError);
      expect(() => project.getLanguageService().compilerObject).to.throw(errors.InvalidOperationError);
      expect(() => sourceFile.getFullText()).to.throw(errors.InvalidOperationError);
      expect(() => varStmt.getText()).to.throw(errors.InvalidOperationError);
      expect(() => project.compilerOptions.set({ strict: true })).to.not.throw();
    });

    it("should allow disposing project and language service in either order", () => {
      const project1 = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const ls1 = project1.getLanguageService();
      expect(() => project1.dispose()).to.not.throw();
      expect(() => ls1.dispose()).to.not.throw();

      const project2 = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const ls2 = project2.getLanguageService();
      expect(() => ls2.dispose()).to.not.throw();
      expect(() => project2.dispose()).to.not.throw();
    });

    it("should retain files saved to a caller-supplied file system", () => {
      const fileSystem = new InMemoryFileSystemHost();
      const project = new Project({ fileSystem, skipLoadingLibFiles: true });
      project.createSourceFile("/saved.ts", "export const saved = true;");
      project.saveSync();

      project.dispose();

      expect(fileSystem.fileExistsSync("/saved.ts")).to.be.true;
      expect(fileSystem.readFileSync("/saved.ts")).to.equal("export const saved = true;");
    });

    it("should not throw when disposed inside forgetNodesCreatedInBlock", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("file.ts", "export const x = 1;");

      expect(() => {
        project.forgetNodesCreatedInBlock(() => {
          sourceFile.getVariableStatements();
          project.dispose();
        });
      }).to.not.throw();
    });

    it("should allow creating and using fresh projects after disposing prior ones", () => {
      for (let i = 0; i < 5; i++) {
        const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
        const sf = project.createSourceFile(`file${i}.ts`, `export const v${i}: number = ${i};`);
        expect(project.getProgram().getSemanticDiagnostics(sf)).to.have.lengthOf(0);
        project.dispose();
      }

      const fresh = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const finalSf = fresh.createSourceFile("final.ts", "export const done: number = 1;");
      expect(fresh.getProgram().getSemanticDiagnostics(finalSf)).to.have.lengthOf(0);
      fresh.dispose();
    });

    it("should dispose via Symbol.dispose and using declarations", () => {
      const directProject = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      directProject.createSourceFile("a.ts", "export const a = 1;");
      directProject[Symbol.dispose]();
      expect(() => directProject.getLanguageService().compilerObject).to.throw(errors.InvalidOperationError);

      let capturedProject!: Project;
      {
        using scopedProject = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
        capturedProject = scopedProject;
        const sf = scopedProject.createSourceFile("b.ts", "export const b: number = 2;");
        expect(scopedProject.getProgram().getSemanticDiagnostics(sf)).to.have.lengthOf(0);
      }

      expect(() => capturedProject.getLanguageService().compilerObject).to.throw(errors.InvalidOperationError);
      expect(() => capturedProject.getProgram().compilerObject).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<Project>("resolveModuleSpecifier"), () => {
    it("should resolve relative specifiers using an explicit containingFile as a SourceFile, file path, or directory path", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        skipLoadingLibFiles: true,
        compilerOptions: { moduleResolution: ModuleResolutionKind.Node10 },
      });
      const indexFile = project.createSourceFile("/src/index.ts", "export const a = 1;");
      const bazFile = project.createSourceFile("/src/bar/baz.ts", "export class Baz {}");
      const utilFile = project.createSourceFile("/util/helper.ts", "export const h = 1;");

      expect(project.resolveModuleSpecifier("./bar/baz", { containingFile: indexFile })).to.equal(bazFile);
      expect(project.resolveModuleSpecifier("./bar/baz", { containingFile: "/src/index.ts" })).to.equal(bazFile);
      expect(project.resolveModuleSpecifier("./bar/baz", { containingFile: "/src/nonexistent.ts" })).to.equal(bazFile);
      expect(project.resolveModuleSpecifier("./bar/baz", { containingFile: "/src" })).to.equal(bazFile);
      expect(project.resolveModuleSpecifier("./bar/baz", { containingFile: "/src/" })).to.equal(bazFile);
      expect(project.resolveModuleSpecifier("../util/helper", { containingFile: indexFile })).to.equal(utilFile);
      expect(project.resolveModuleSpecifier("./src/bar/baz", { containingFile: "." })).to.equal(bazFile);
    });

    it("should default containingFile to the tsconfig directory or current directory when omitted", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.getCurrentDirectory = () => "/other";
      fileSystem.writeFileSync(
        "/app/tsconfig.json",
        JSON.stringify({
          compilerOptions: {
            moduleResolution: "node",
          },
          include: ["src/**/*.ts"],
        }),
      );
      fileSystem.writeFileSync("/app/src/bar/baz.ts", "export class Baz {}");
      fileSystem.writeFileSync("/app/node_modules/@types/express/index.d.ts", "export interface Application { use(): void; }");

      const tsConfigProject = new Project({ fileSystem, tsConfigFilePath: "/app/tsconfig.json", skipLoadingLibFiles: true });
      expect(tsConfigProject.resolveModuleSpecifier("./src/bar/baz")?.getFilePath()).to.equal("/app/src/bar/baz.ts");
      const expressFile = tsConfigProject.resolveModuleSpecifier("express");
      expect(expressFile?.getFilePath()).to.equal("/app/node_modules/@types/express/index.d.ts");
      expect(tsConfigProject.getSourceFiles().map(f => f.getFilePath())).to.deep.equal(["/app/src/bar/baz.ts"]);

      const cwdProject = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const rootBaz = cwdProject.createSourceFile("/bar/baz.ts", "export const baz = 1;");
      expect(cwdProject.resolveModuleSpecifier("./bar/baz")).to.equal(rootBaz);
    });

    it("should resolve node_modules packages and @types without adding them to project source files", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/node_modules/my-pkg/package.json",
        JSON.stringify({ name: "my-pkg", types: "dist/index.d.ts" }),
      );
      fileSystem.writeFileSync("/node_modules/my-pkg/dist/index.d.ts", "export type PkgValue = string;");
      fileSystem.writeFileSync("/node_modules/@types/express/index.d.ts", "export interface Application {}");

      const project = new Project({
        fileSystem,
        skipLoadingLibFiles: true,
        compilerOptions: { moduleResolution: ModuleResolutionKind.Bundler },
      });
      const main = project.createSourceFile("/src/index.ts", "export const x = 1;");

      const myPkgFile = project.resolveModuleSpecifier("my-pkg", { containingFile: main });
      expect(myPkgFile?.getFilePath()).to.equal("/node_modules/my-pkg/dist/index.d.ts");
      expect(myPkgFile?.getTypeAliasOrThrow("PkgValue").getText()).to.equal("export type PkgValue = string;");

      const expressFile = project.resolveModuleSpecifier("express", { containingFile: main });
      expect(expressFile?.getFilePath()).to.equal("/node_modules/@types/express/index.d.ts");
      expect(expressFile?.getInterfaceOrThrow("Application").getText()).to.equal("export interface Application {}");

      expect(project.getSourceFiles()).to.deep.equal([main]);
    });

    it("should resolve tsconfig paths and reflect compilerOptions updates", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/repo/tsconfig.json",
        JSON.stringify({
          compilerOptions: {
            paths: {
              "@components/*": ["./src/components/*"],
            },
          },
          include: ["src/**/*.ts"],
        }),
      );
      fileSystem.writeFileSync("/repo/src/components/Foo.ts", "export class Foo {}");
      fileSystem.writeFileSync("/repo/src/utils/bar.ts", "export const bar = 1;");

      const project = new Project({ fileSystem, tsConfigFilePath: "/repo/tsconfig.json", skipLoadingLibFiles: true });
      const fooFile = project.resolveModuleSpecifier("@components/Foo");
      expect(fooFile?.getFilePath()).to.equal("/repo/src/components/Foo.ts");
      expect(project.resolveModuleSpecifier("@utils/bar")).to.be.undefined;

      project.compilerOptions.set({
        paths: {
          "@components/*": ["./src/components/*"],
          "@utils/*": ["./src/utils/*"],
        },
      });
      expect(project.resolveModuleSpecifier("@utils/bar")?.getFilePath()).to.equal("/repo/src/utils/bar.ts");
    });

    it("should resolve NodeNext .js specifiers and conditional exports using implied format and explicit resolutionMode", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/app/package.json", JSON.stringify({ name: "app", type: "module" }));
      fileSystem.writeFileSync(
        "/app/tsconfig.json",
        JSON.stringify({
          compilerOptions: {
            module: "nodenext",
            moduleResolution: "nodenext",
          },
          include: ["src/**/*"],
        }),
      );
      fileSystem.writeFileSync("/app/src/foo.ts", "export const foo = 1;");
      fileSystem.writeFileSync("/app/src/index.ts", "export const main = 1;");
      fileSystem.writeFileSync("/app/src/cjs.cts", "export const cjs = 1;");
      fileSystem.writeFileSync(
        "/app/node_modules/dual-pkg/package.json",
        JSON.stringify({
          name: "dual-pkg",
          exports: {
            ".": {
              import: { types: "./esm.d.mts", default: "./esm.mjs" },
              require: { types: "./cjs.d.cts", default: "./cjs.cjs" },
            },
          },
        }),
      );
      fileSystem.writeFileSync("/app/node_modules/dual-pkg/esm.d.mts", `export type Mode = "esm";`);
      fileSystem.writeFileSync("/app/node_modules/dual-pkg/cjs.d.cts", `export type Mode = "cjs";`);

      const project = new Project({ fileSystem, tsConfigFilePath: "/app/tsconfig.json", skipLoadingLibFiles: true });
      const indexFile = project.getSourceFileOrThrow("/app/src/index.ts");
      const cjsFile = project.getSourceFileOrThrow("/app/src/cjs.cts");

      expect(project.resolveModuleSpecifier("./foo.js", { containingFile: indexFile })?.getFilePath()).to.equal("/app/src/foo.ts");
      expect(project.resolveModuleSpecifier("dual-pkg")?.getFilePath()).to.equal("/app/node_modules/dual-pkg/esm.d.mts");
      expect(project.resolveModuleSpecifier("dual-pkg", { containingFile: indexFile })?.getFilePath()).to.equal("/app/node_modules/dual-pkg/esm.d.mts");
      expect(project.resolveModuleSpecifier("dual-pkg", { containingFile: cjsFile })?.getFilePath()).to.equal("/app/node_modules/dual-pkg/cjs.d.cts");

      expect(project.resolveModuleSpecifier("dual-pkg", { containingFile: indexFile, resolutionMode: ModuleKind.CommonJS })?.getFilePath())
        .to.equal("/app/node_modules/dual-pkg/cjs.d.cts");
      expect(project.resolveModuleSpecifier("dual-pkg", { containingFile: cjsFile, resolutionMode: ModuleKind.ESNext })?.getFilePath())
        .to.equal("/app/node_modules/dual-pkg/esm.d.mts");
    });

    it("should use a custom resolutionHost when provided", () => {
      let receivedContainingFile: string | undefined;
      const project = new Project({
        useInMemoryFileSystem: true,
        skipLoadingLibFiles: true,
        resolutionHost: () => {
          const denoHost = ResolutionHosts.deno();
          return {
            resolveModuleName: request => {
              receivedContainingFile = request.containingFile;
              return denoHost.resolveModuleName!(request);
            },
          };
        },
      });
      const target = project.createSourceFile("/Test.ts", "export class Test {}");
      const main = project.createSourceFile("/main.ts", "export const x = 1;");

      const resolved = project.resolveModuleSpecifier("./Test.ts", { containingFile: main });
      expect(resolved).to.equal(target);
      expect(receivedContainingFile).to.equal(main.getFilePath());
    });

    it("should fall back to standard module resolution when a custom resolutionHost omits resolveModuleName", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        skipLoadingLibFiles: true,
        resolutionHost: () => ({}),
      });
      const target = project.createSourceFile("/bar.ts", "export const bar = 1;");
      const main = project.createSourceFile("/main.ts", "");

      expect(project.resolveModuleSpecifier("./bar", { containingFile: main })).to.equal(target);
    });

    it("should preserve Type referential identity without resetting the compiler program", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/node_modules/example-module/package.json",
        JSON.stringify({ name: "example-module", types: "dist/index.d.ts" }),
      );
      fileSystem.writeFileSync(
        "/node_modules/example-module/dist/index.d.ts",
        "export interface ExamplePayload { id: number; }\nexport type ExampleType = ExamplePayload;\n",
      );
      fileSystem.writeFileSync("/node_modules/other-module/package.json", JSON.stringify({ name: "other-module", types: "index.d.ts" }));
      fileSystem.writeFileSync("/node_modules/other-module/index.d.ts", "export interface Other { ok: boolean; }\n");

      const project = new Project({
        fileSystem,
        skipLoadingLibFiles: true,
        compilerOptions: { moduleResolution: ModuleResolutionKind.Bundler },
      });
      const main = project.createSourceFile(
        "/src/index.ts",
        `import type { ExampleType } from "example-module";\nexport const value: ExampleType = { id: 1 };\n`,
      );

      const programBefore = project.getProgram().compilerObject;
      const valueType = main.getVariableDeclarationOrThrow("value").getType();

      const exampleFile1 = project.resolveModuleSpecifier("example-module", { containingFile: main })!;
      const exampleType1 = exampleFile1.getExportedDeclarations().get("ExampleType")![0].getType();

      // resolve an unrelated dependency that is not imported by the project
      const otherFile = project.resolveModuleSpecifier("other-module", { containingFile: main })!;
      expect(otherFile.getFilePath()).to.equal("/node_modules/other-module/index.d.ts");

      const exampleFile2 = project.resolveModuleSpecifier("example-module", { containingFile: main })!;
      const exampleType2 = exampleFile2.getExportedDeclarations().get("ExampleType")![0].getType();

      expect(project.getProgram().compilerObject).to.equal(programBefore);
      expect(exampleFile1).to.equal(exampleFile2);
      expect(exampleType1).to.equal(valueType);
      expect(exampleType2).to.equal(valueType);
      expect(project.getSourceFiles()).to.deep.equal([main]);
    });

    it("should return undefined when a module specifier cannot be resolved or only exists as an ambient module", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const main = project.createSourceFile("/src/main.ts", "");
      project.createSourceFile("/src/ambient.d.ts", `declare module "ambient-only" { export const x: number; }`);
      const temp = project.createSourceFile("/src/temp.ts", "export const t = 1;");
      temp.delete();

      expect(project.resolveModuleSpecifier("./does-not-exist", { containingFile: main })).to.be.undefined;
      expect(project.resolveModuleSpecifier("nonexistent-pkg")).to.be.undefined;
      expect(project.resolveModuleSpecifier("ambient-only", { containingFile: main })).to.be.undefined;
      expect(project.resolveModuleSpecifier("./temp", { containingFile: main })).to.be.undefined;
    });

    it("should throw when called on a disposed project", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      project.createSourceFile("/a.ts", "export const a = 1;");
      project.dispose();

      expect(() => project.resolveModuleSpecifier("./a")).to.throw(errors.InvalidOperationError);
    });

    it("should treat non-existent directory-denoting containingFile paths as directories", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.getCurrentDirectory = () => "/parent/nonexistent";
      const project = new Project({ fileSystem, skipLoadingLibFiles: true });
      const sibling = project.createSourceFile("/parent/sibling.ts", "export const sibling = 1;");

      for (const containingFile of ["", ".", "/parent/nonexistent/.", "/parent/nonexistent/sub/..", "/parent/nonexistent\\.", "/parent/nonexistent\\sub\\.."]) {
        expect(project.resolveModuleSpecifier("../sibling", { containingFile }), `../sibling from '${containingFile}'`).to.equal(sibling);
        expect(project.resolveModuleSpecifier("./sibling", { containingFile }), `./sibling from '${containingFile}'`).to.be.undefined;
      }

      fileSystem.getCurrentDirectory = () => "/parent/nonexistent/deep";
      expect(project.resolveModuleSpecifier("../sibling", { containingFile: ".." })).to.equal(sibling);
      expect(project.resolveModuleSpecifier("./sibling", { containingFile: ".." })).to.be.undefined;
    });

    it("should return undefined without reading a directory when a custom resolutionHost returns invalid results", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.mkdirSync("/existing-dir");
      const readPaths: string[] = [];
      const originalReadFileSync = fileSystem.readFileSync.bind(fileSystem);
      fileSystem.readFileSync = (filePath, encoding) => {
        readPaths.push(filePath);
        return originalReadFileSync(filePath, encoding);
      };

      const project = new Project({
        fileSystem,
        skipLoadingLibFiles: true,
        resolutionHost: () => ({
          resolveModuleName: ({ moduleName }) => {
            switch (moduleName) {
              case "missing":
                return { resolvedFileName: "/does-not-exist.ts" };
              case "empty":
                return { resolvedFileName: "" };
              case "dir":
                return { resolvedFileName: "/existing-dir" };
              case "null":
                return { resolvedFileName: null };
              default:
                return undefined;
            }
          },
        }),
      });

      expect(project.resolveModuleSpecifier("missing")).to.be.undefined;
      expect(project.resolveModuleSpecifier("empty")).to.be.undefined;
      expect(project.resolveModuleSpecifier("dir")).to.be.undefined;
      expect(project.resolveModuleSpecifier("null")).to.be.undefined;
      expect(readPaths).to.not.include("/existing-dir");
    });

    it("should resolve tsconfig paths without baseUrl and paths inherited via extends", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/repo/tsconfig.base.json",
        JSON.stringify({
          compilerOptions: {
            paths: {
              "@shared/*": ["./shared/*"],
            },
          },
        }),
      );
      fileSystem.writeFileSync(
        "/repo/app/tsconfig.json",
        JSON.stringify({
          extends: "../tsconfig.base.json",
          include: ["src/**/*.ts"],
        }),
      );
      fileSystem.writeFileSync("/repo/shared/util.ts", "export const util = 1;");
      fileSystem.writeFileSync("/repo/app/src/index.ts", "export const x = 1;");

      const extendedProject = new Project({ fileSystem, tsConfigFilePath: "/repo/app/tsconfig.json", skipLoadingLibFiles: true });
      const extendedIndex = extendedProject.getSourceFileOrThrow("/repo/app/src/index.ts");
      expect(extendedProject.resolveModuleSpecifier("@shared/util", { containingFile: extendedIndex })?.getFilePath())
        .to.equal("/repo/shared/util.ts");

      fileSystem.writeFileSync(
        "/repo/standalone/tsconfig.json",
        JSON.stringify({
          compilerOptions: {
            paths: {
              "@local/*": ["./src/local/*"],
            },
          },
          include: ["src/**/*.ts"],
        }),
      );
      fileSystem.writeFileSync("/repo/standalone/src/local/item.ts", "export const item = 1;");

      const noBaseUrlProject = new Project({ fileSystem, tsConfigFilePath: "/repo/standalone/tsconfig.json", skipLoadingLibFiles: true });
      expect(noBaseUrlProject.resolveModuleSpecifier("@local/item")?.getFilePath())
        .to.equal("/repo/standalone/src/local/item.ts");
    });

    it("should resolve json modules when resolveJsonModule is enabled", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/src/data.json", `{"hello": "world"}`);
      const project = new Project({
        fileSystem,
        skipLoadingLibFiles: true,
        compilerOptions: {
          moduleResolution: ModuleResolutionKind.Node10,
          resolveJsonModule: true,
        },
      });
      const main = project.createSourceFile("/src/main.ts", "");

      const jsonFile = project.resolveModuleSpecifier("./data.json", { containingFile: main });
      expect(jsonFile?.getFilePath()).to.equal("/src/data.json");
      expect(jsonFile?.getScriptKind()).to.equal(ScriptKind.JSON);
      expect(project.getSourceFiles()).to.deep.equal([main]);
    });

    it("should infer NodeNext resolution mode from non-existent .mts and .cts containingFile paths", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/app/node_modules/dual-pkg/package.json",
        JSON.stringify({
          name: "dual-pkg",
          exports: {
            ".": {
              import: { types: "./esm.d.mts" },
              require: { types: "./cjs.d.cts" },
            },
          },
        }),
      );
      fileSystem.writeFileSync("/app/node_modules/dual-pkg/esm.d.mts", `export const mode = "esm";`);
      fileSystem.writeFileSync("/app/node_modules/dual-pkg/cjs.d.cts", `export const mode = "cjs";`);

      const project = new Project({
        fileSystem,
        skipLoadingLibFiles: true,
        compilerOptions: {
          module: ModuleKind.NodeNext,
          moduleResolution: ModuleResolutionKind.NodeNext,
        },
      });

      expect(project.resolveModuleSpecifier("dual-pkg", { containingFile: "/app/virtual.mts" })?.getFilePath())
        .to.equal("/app/node_modules/dual-pkg/esm.d.mts");
      expect(project.resolveModuleSpecifier("dual-pkg", { containingFile: "/app/virtual.cts" })?.getFilePath())
        .to.equal("/app/node_modules/dual-pkg/cjs.d.cts");
    });

    it("should throw when containingFile is a forgotten SourceFile", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const main = project.createSourceFile("/main.ts", "");
      project.createSourceFile("/foo.ts", "export const foo = 1;");
      main.forget();

      expect(() => project.resolveModuleSpecifier("./foo", { containingFile: main })).to.throw(errors.InvalidOperationError);
      expect(() => project.resolveModuleSpecifierOrThrow("./foo", { containingFile: main })).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<Project>("resolveModuleSpecifierOrThrow"), () => {
    it("should return the resolved source file when found", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const foo = project.createSourceFile("/foo.ts", "export const foo = 1;");
      const main = project.createSourceFile("/main.ts", "");

      expect(project.resolveModuleSpecifierOrThrow("./foo")).to.equal(foo);
      expect(project.resolveModuleSpecifierOrThrow("./foo", { containingFile: main })).to.equal(foo);
    });

    it("should throw with default and custom messages when resolution fails", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const main = project.createSourceFile("/src/main.ts", "");

      expect(() => project.resolveModuleSpecifierOrThrow("./missing"))
        .to.throw(errors.InvalidOperationError, "Could not resolve module specifier './missing'.");
      expect(() => project.resolveModuleSpecifierOrThrow("./missing", { containingFile: main }))
        .to.throw(errors.InvalidOperationError, "Could not resolve module specifier './missing' from '/src/main.ts'.");
      expect(() => project.resolveModuleSpecifierOrThrow("./missing", { containingFile: "/src/other.ts" }))
        .to.throw(errors.InvalidOperationError, "Could not resolve module specifier './missing' from '/src/other.ts'.");
      expect(() => project.resolveModuleSpecifierOrThrow("./missing", "Custom error message"))
        .to.throw(errors.InvalidOperationError, "Custom error message");
      expect(() => project.resolveModuleSpecifierOrThrow("./missing", () => "Custom lazy message"))
        .to.throw(errors.InvalidOperationError, "Custom lazy message");
      expect(() => project.resolveModuleSpecifierOrThrow("./missing", { containingFile: main }, "Custom with options"))
        .to.throw(errors.InvalidOperationError, "Custom with options");
      expect(() => project.resolveModuleSpecifierOrThrow("./missing", undefined, () => "Custom with undefined options"))
        .to.throw(errors.InvalidOperationError, "Custom with undefined options");
    });
  });

  describe(nameof<Project>("getNodeFromCompilerNode"), () => {
    it("should wrap valid compiler nodes with full project context and return cached instances", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile(
        "/index.ts",
        "/** doc */\nfunction greet(name: string, count: number) {\n  // comment\n  const result = count + 1;\n  return result;\n}\nclass Foo {}\n",
      );

      const tsSourceFile = sourceFile.compilerNode;
      const tsFunc = tsSourceFile.statements[0] as ts.FunctionDeclaration;
      const tsFuncName = tsFunc.name!;
      const tsVarStmt = tsFunc.body!.statements[0] as ts.VariableStatement;
      const tsVarDecl = tsVarStmt.declarationList.declarations[0];
      const tsNumLiteral = (tsVarDecl.initializer as ts.BinaryExpression).right as ts.NumericLiteral;
      const tsClass = tsSourceFile.statements[1] as ts.ClassDeclaration;
      const tsJsDoc = (tsFunc as ts.FunctionDeclaration & { jsDoc?: ts.NodeArray<ts.JSDoc> }).jsDoc![0];
      const tsEof = tsSourceFile.endOfFileToken;
      const tsSyntaxList = tsSourceFile.getChildren(tsSourceFile)[0] as ts.SyntaxList;
      const tsConstKeyword = tsVarStmt.declarationList.getFirstToken(tsSourceFile)!;

      const wrappedSourceFile = project.getNodeFromCompilerNode(tsSourceFile);
      const wrappedFunc = project.getNodeFromCompilerNode(tsFunc);
      const wrappedFuncName = project.getNodeFromCompilerNode(tsFuncName);
      const wrappedVarDecl = project.getNodeFromCompilerNode(tsVarDecl);
      const wrappedNumLiteral = project.getNodeFromCompilerNode(tsNumLiteral);
      const wrappedClass = project.getNodeFromCompilerNode(tsClass);
      const wrappedJsDoc = project.getNodeFromCompilerNode(tsJsDoc);
      const wrappedEof = project.getNodeFromCompilerNode(tsEof);
      const wrappedSyntaxList = project.getNodeFromCompilerNode(tsSyntaxList);
      const wrappedConstKeyword = project.getNodeFromCompilerNode(tsConstKeyword);

      assert<IsExact<typeof wrappedSourceFile, SourceFile>>(true);
      assert<IsExact<typeof wrappedFunc, FunctionDeclaration>>(true);
      assert<IsExact<typeof wrappedFuncName, Identifier>>(true);
      assert<IsExact<typeof wrappedVarDecl, VariableDeclaration>>(true);
      assert<IsExact<typeof wrappedNumLiteral, NumericLiteral>>(true);
      assert<IsExact<typeof wrappedClass, ClassDeclaration>>(true);
      assert<IsExact<typeof wrappedJsDoc, JSDoc>>(true);
      assert<IsExact<typeof wrappedSyntaxList, SyntaxList>>(true);

      expect(wrappedSourceFile).to.equal(sourceFile);
      expect(wrappedFunc).to.equal(sourceFile.getFunctionOrThrow("greet"));
      expect(wrappedFuncName).to.equal(wrappedFunc.getNameNodeOrThrow());
      expect(wrappedVarDecl.getName()).to.equal("result");
      expect(wrappedNumLiteral.getLiteralValue()).to.equal(1);
      expect(wrappedClass).to.equal(sourceFile.getClassOrThrow("Foo"));
      expect(wrappedJsDoc.getInnerText()).to.equal("doc");
      expect(wrappedEof.getKind()).to.equal(SyntaxKind.EndOfFile);
      expect(wrappedSyntaxList.getKind()).to.equal(SyntaxKind.SyntaxList);
      expect(wrappedConstKeyword.getKind()).to.equal(SyntaxKind.ConstKeyword);

      expect(wrappedVarDecl.getProject()).to.equal(project);
      expect(wrappedVarDecl.getType().getText()).to.equal("number");
      expect(wrappedVarDecl.findReferencesAsNodes().map(n => n.getText())).to.deep.equal(["result"]);
      expect(project.getNodeFromCompilerNode(tsVarDecl)).to.equal(wrappedVarDecl);
    });

    it("should keep wrapped tokens synchronized across subsequent manipulations", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("/index.ts", "function foo(a: string, b: number) {}");
      const fn = sourceFile.getFunctionOrThrow("foo");
      const paramSyntaxList = fn.compilerNode.getChildren(sourceFile.compilerNode).find(c =>
        c.kind === SyntaxKind.SyntaxList && c.getChildren(sourceFile.compilerNode).some(ch => ch.kind === SyntaxKind.CommaToken)
      )!;
      const tsComma = paramSyntaxList.getChildren(sourceFile.compilerNode).find(c => c.kind === SyntaxKind.CommaToken)!;

      const wrappedComma = project.getNodeFromCompilerNode(tsComma);
      expect(wrappedComma.getKind()).to.equal(SyntaxKind.CommaToken);
      expect(wrappedComma.getText()).to.equal(",");

      sourceFile.insertClass(0, { name: "Inserted" });
      expect(wrappedComma.wasForgotten()).to.be.false;
      expect(wrappedComma.getText()).to.equal(",");
      expect(wrappedComma.compilerNode).to.not.equal(tsComma);
    });

    it("should track parent tokens when wrapping a SyntaxList and keep it synchronized across manipulations and forget", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("/index.ts", "function foo(a: string, b: number) {}");
      const fn = sourceFile.getFunctionOrThrow("foo");
      const tsFunc = fn.compilerNode;
      const paramSyntaxList = tsFunc.getChildren(sourceFile.compilerNode).find(c =>
        c.kind === SyntaxKind.SyntaxList && c.getChildren(sourceFile.compilerNode).some(ch => ch.kind === SyntaxKind.CommaToken)
      )! as ts.SyntaxList;

      expect(hasParsedTokens(tsFunc)).to.be.false;
      const wrappedSyntaxList = project.getNodeFromCompilerNode(paramSyntaxList);
      expect(hasParsedTokens(tsFunc)).to.be.true;
      expect(wrappedSyntaxList.getKind()).to.equal(SyntaxKind.SyntaxList);
      expect(wrappedSyntaxList.getText()).to.equal("a: string, b: number");

      sourceFile.insertClass(0, { name: "Inserted" });
      expect(wrappedSyntaxList.wasForgotten()).to.be.false;
      expect(wrappedSyntaxList.compilerNode).to.not.equal(paramSyntaxList);
      expect(wrappedSyntaxList.getText()).to.equal("a: string, b: number");

      fn.forget();
      expect(wrappedSyntaxList.wasForgotten()).to.be.true;
    });

    it("should not parse parent tokens when wrapping direct forEachChild punctuation or keyword tokens", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("/index.ts", "export function foo(a: string) { return 1 + 2; }");
      const fn = sourceFile.getFunctionOrThrow("foo");
      const tsFunc = fn.compilerNode;
      const tsExportKeyword = tsFunc.modifiers![0];
      const tsParam = tsFunc.parameters[0];
      const tsStringKeyword = tsParam.type!;
      const tsBinaryExpr = (tsFunc.body!.statements[0] as ts.ReturnStatement).expression as ts.BinaryExpression;
      const tsPlusToken = tsBinaryExpr.operatorToken;

      expect(hasParsedTokens(tsFunc)).to.be.false;
      expect(hasParsedTokens(tsParam)).to.be.false;
      expect(hasParsedTokens(tsBinaryExpr)).to.be.false;

      const wrappedExport = project.getNodeFromCompilerNode(tsExportKeyword);
      const wrappedString = project.getNodeFromCompilerNode(tsStringKeyword);
      const wrappedPlus = project.getNodeFromCompilerNode(tsPlusToken);

      expect(hasParsedTokens(tsFunc)).to.be.false;
      expect(hasParsedTokens(tsParam)).to.be.false;
      expect(hasParsedTokens(tsBinaryExpr)).to.be.false;
      expect(wrappedExport.getKind()).to.equal(SyntaxKind.ExportKeyword);
      expect(wrappedString.getKind()).to.equal(SyntaxKind.StringKeyword);
      expect(wrappedPlus.getKind()).to.equal(SyntaxKind.PlusToken);

      sourceFile.insertClass(0, { name: "Inserted" });
      expect(wrappedExport.wasForgotten()).to.be.false;
      expect(wrappedString.wasForgotten()).to.be.false;
      expect(wrappedPlus.wasForgotten()).to.be.false;
      expect(wrappedExport.compilerNode).to.not.equal(tsExportKeyword);
      expect(wrappedString.compilerNode).to.not.equal(tsStringKeyword);
      expect(wrappedPlus.compilerNode).to.not.equal(tsPlusToken);
      expect(wrappedExport.getText()).to.equal("export");
      expect(wrappedString.getText()).to.equal("string");
      expect(wrappedPlus.getText()).to.equal("+");

      fn.forget();
      expect(wrappedExport.wasForgotten()).to.be.true;
      expect(wrappedString.wasForgotten()).to.be.true;
      expect(wrappedPlus.wasForgotten()).to.be.true;
    });

    it("should keep wrapped JSDoc and JSDocTag nodes synchronized across manipulations and forget", () => {
      {
        const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
        const sourceFile = project.createSourceFile("/index.ts", "/** @param a desc */\nfunction foo(a: string) {}");
        const tsFunc = sourceFile.compilerNode.statements[0] as ts.FunctionDeclaration & { jsDoc?: ts.NodeArray<ts.JSDoc> };
        const tsJsDoc = tsFunc.jsDoc![0];

        const wrappedJsDoc = project.getNodeFromCompilerNode(tsJsDoc);
        expect(wrappedJsDoc.getText()).to.equal("/** @param a desc */");

        sourceFile.insertClass(0, { name: "Inserted" });
        expect(wrappedJsDoc.wasForgotten()).to.be.false;
        expect(wrappedJsDoc.compilerNode).to.not.equal(tsJsDoc);
        expect(wrappedJsDoc.getText()).to.equal("/** @param a desc */");

        const fn = sourceFile.getFunctionOrThrow("foo");
        fn.forget();
        expect(wrappedJsDoc.wasForgotten()).to.be.true;
      }

      {
        const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
        const sourceFile = project.createSourceFile("/index.ts", "/** @param a desc */\nfunction foo(a: string) {}");
        const tsFunc = sourceFile.compilerNode.statements[0] as ts.FunctionDeclaration & { jsDoc?: ts.NodeArray<ts.JSDoc> };
        const tsJsDocTag = tsFunc.jsDoc![0].tags![0];

        const wrappedTag = project.getNodeFromCompilerNode(tsJsDocTag);
        expect(wrappedTag.getText()).to.equal("@param a desc ");

        sourceFile.insertClass(0, { name: "Inserted" });
        expect(wrappedTag.wasForgotten()).to.be.false;
        expect(wrappedTag.compilerNode).to.not.equal(tsJsDocTag);
        expect(wrappedTag.getText()).to.equal("@param a desc ");

        const fn = sourceFile.getFunctionOrThrow("foo");
        fn.forget();
        expect(wrappedTag.wasForgotten()).to.be.true;
      }
    });

    it("should wrap comment nodes and re-wrap forgotten comment or AST wrappers while the source file is current", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("/index.ts", "// hello\nclass A {}\n");
      const comment = sourceFile.getStatementsWithComments()[0] as CommentStatement;
      const tsComment = comment.compilerNode;
      const classDecl = sourceFile.getClassOrThrow("A");
      const tsClass = classDecl.compilerNode;

      expect(project.getNodeFromCompilerNode(tsComment)).to.equal(comment);

      comment.forget();
      classDecl.forget();

      const rewrappedComment = project.getNodeFromCompilerNode(tsComment);
      const rewrappedClass = project.getNodeFromCompilerNode(tsClass);
      expect(rewrappedComment.getText()).to.equal("// hello");
      expect(rewrappedClass.getName()).to.equal("A");
    });

    it("should wrap valid compiler nodes across project files, node_modules, and lib files and reject them when stale", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.getFileSystem().writeFileSync("/node_modules/my-pkg/index.d.ts", "export interface MyPkg { value: string; }");
      const fileA = project.createSourceFile("/a.ts", "export function helper() { return 42; }");
      const fileB = project.createSourceFile(
        "/b.ts",
        "import { helper } from './a';\nimport { MyPkg } from 'my-pkg';\nexport const val = helper();\nconst pkg: MyPkg = { value: 'a' };\nconst arr: Array<string> = [];\n",
      );

      const checker = project.getTypeChecker().compilerObject;
      const program = project.getProgram().compilerObject;

      const tsSourceFileA = program.getSourceFile("/a.ts")!;
      const tsHelperFunc = tsSourceFileA.statements[0] as ts.FunctionDeclaration;
      const tsValDecl = (fileB.compilerNode.statements[2] as ts.VariableStatement).declarationList.declarations[0];
      const tsSyntaxList = fileB.compilerNode.getChildren(fileB.compilerNode)[0] as ts.SyntaxList;
      const tsPkgDecl = checker.getTypeAtLocation(fileB.getVariableDeclarationOrThrow("pkg").compilerNode).getSymbol()!.declarations![0].resolve()!;
      const tsLibDecl = checker.getTypeAtLocation(fileB.getVariableDeclarationOrThrow("arr").compilerNode).getSymbol()!.declarations![0].resolve()!;

      const wrappedSourceFileA = project.getNodeFromCompilerNode(tsSourceFileA);
      const wrappedHelper = project.getNodeFromCompilerNode(tsHelperFunc);
      const wrappedValDecl = project.getNodeFromCompilerNode(tsValDecl);
      const wrappedSyntaxList = project.getNodeFromCompilerNode(tsSyntaxList);
      const wrappedPkgDecl = project.getNodeFromCompilerNode(tsPkgDecl);
      const wrappedLibDecl = project.getNodeFromCompilerNode(tsLibDecl);

      assert<IsExact<typeof wrappedSourceFileA, SourceFile>>(true);
      assert<IsExact<typeof wrappedHelper, FunctionDeclaration>>(true);
      assert<IsExact<typeof wrappedValDecl, VariableDeclaration>>(true);
      assert<IsExact<typeof wrappedSyntaxList, SyntaxList>>(true);

      expect(wrappedSourceFileA).to.equal(fileA);
      expect(wrappedHelper).to.equal(fileA.getFunctionOrThrow("helper"));
      expect(wrappedValDecl.getType().getText()).to.equal("number");
      expect(wrappedValDecl.getSourceFile()).to.equal(fileB);
      expect(wrappedSyntaxList.getKind()).to.equal(SyntaxKind.SyntaxList);
      expect(wrappedPkgDecl.getSourceFile().getFilePath()).to.equal("/node_modules/my-pkg/index.d.ts");
      expect(wrappedPkgDecl.getSourceFile().isInNodeModules()).to.be.true;
      expect(wrappedPkgDecl.getSourceFile().isFromExternalLibrary()).to.be.true;
      expect(wrappedLibDecl.getSourceFile().isFromDefaultLibrary()).to.be.true;
      expect(project.getSourceFiles()).to.deep.equal([fileA, fileB]);

      // forgetting the external or lib source file invalidates its compiler nodes
      wrappedPkgDecl.getSourceFile().forget();
      expect(() => project.getNodeFromCompilerNode(tsPkgDecl)).to.throw(errors.InvalidOperationError);

      wrappedLibDecl.getSourceFile().forget();
      expect(() => project.getNodeFromCompilerNode(tsLibDecl)).to.throw(errors.InvalidOperationError);
    });

    it("should respect forgetNodesCreatedInBlock", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("/index.ts", "class A {}\nclass B {}");
      const tsClassA = sourceFile.compilerNode.statements[0] as ts.ClassDeclaration;
      const tsClassB = sourceFile.compilerNode.statements[1] as ts.ClassDeclaration;

      let forgottenClass!: ClassDeclaration;
      const rememberedClass = project.forgetNodesCreatedInBlock(() => {
        forgottenClass = project.getNodeFromCompilerNode(tsClassA);
        return project.getNodeFromCompilerNode(tsClassB);
      });

      expect(forgottenClass.wasForgotten()).to.be.true;
      expect(rememberedClass.wasForgotten()).to.be.false;
      expect(rememberedClass.getName()).to.equal("B");
    });

    it("should throw for stale, external-project, synthesized, cloned, detached, removed, invalid, or disposed cases", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const otherProject = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("/index.ts", "function foo() { return 1; }\nclass Foo {}");
      const otherSf = otherProject.createSourceFile("/index.ts", "class Foo {}");
      const otherSfDiffPath = otherProject.createSourceFile("/other.ts", "class Bar {}");

      const oldSourceFile = sourceFile.compilerNode;
      const oldClass = sourceFile.getClassOrThrow("Foo").compilerNode;
      sourceFile.addClass({ name: "Bar" });

      expect(() => project.getNodeFromCompilerNode(oldSourceFile)).to.throw(errors.InvalidOperationError);
      expect(() => project.getNodeFromCompilerNode(oldClass)).to.throw(errors.InvalidOperationError);

      const barBeforeOverwrite = sourceFile.getClassOrThrow("Bar").compilerNode;
      project.createSourceFile("/index.ts", "function foo() { return 1; }\nclass Baz {}", { overwrite: true });
      expect(() => project.getNodeFromCompilerNode(barBeforeOverwrite)).to.throw(errors.InvalidOperationError);

      expect(() => project.getNodeFromCompilerNode(otherSf.getClassOrThrow("Foo").compilerNode)).to.throw(errors.InvalidOperationError);
      expect(() => project.getNodeFromCompilerNode(otherSfDiffPath.getClassOrThrow("Bar").compilerNode)).to.throw(errors.InvalidOperationError);
      expect(() => project.getNodeFromCompilerNode(ts.factory.createIdentifier("x"))).to.throw(errors.InvalidOperationError);

      const fn = sourceFile.getFunctionOrThrow("foo");
      const updatedFn = ts.factory.updateFunctionDeclaration(
        fn.compilerNode,
        fn.compilerNode.modifiers,
        fn.compilerNode.asteriskToken,
        ts.factory.createIdentifier("bar"),
        fn.compilerNode.typeParameters,
        fn.compilerNode.parameters,
        fn.compilerNode.type,
        fn.compilerNode.body,
      );
      expect(() => project.getNodeFromCompilerNode(updatedFn)).to.throw(errors.InvalidOperationError);
      expect(() => project.getNodeFromCompilerNode(ts.factory.createClassDeclaration(undefined, "Bar", undefined, undefined, [])))
        .to.throw(errors.InvalidOperationError);

      const detachedSf = ts.createSourceFile("/detached.ts", "const x = 1;", ts.ScriptTarget.Latest, false);
      expect(() => project.getNodeFromCompilerNode(detachedSf.statements[0])).to.throw(errors.InvalidOperationError);

      expect(() => project.getNodeFromCompilerNode(null as any)).to.throw(errors.InvalidOperationError);
      expect(() => project.getNodeFromCompilerNode(undefined as any)).to.throw(errors.InvalidOperationError);
      expect(() => project.getNodeFromCompilerNode({} as any)).to.throw(errors.InvalidOperationError);
      expect(() => project.getNodeFromCompilerNode(fn as any)).to.throw(errors.InvalidOperationError);

      const removedSf = project.createSourceFile("/removed.ts", "const x = 1;");
      const removedNode = removedSf.getVariableStatementOrThrow("x").compilerNode;
      project.removeSourceFile(removedSf);
      expect(() => project.getNodeFromCompilerNode(removedNode)).to.throw(errors.InvalidOperationError);

      const currentClass = sourceFile.getClassOrThrow("Baz").compilerNode;
      project.dispose();
      expect(() => project.getNodeFromCompilerNode(currentClass)).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<Project>("getNodeFromCompilerNodeIfExists"), () => {
    it("should wrap valid compiler nodes across project files, JSDoc, node_modules, and lib files", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.getFileSystem().writeFileSync("/node_modules/my-pkg/index.d.ts", "export interface MyPkg { value: string; }");
      const fileA = project.createSourceFile("/a.ts", "/** helper doc */\nexport function helper() { return 42; }");
      const fileB = project.createSourceFile(
        "/b.ts",
        "import { helper } from './a';\nimport { MyPkg } from 'my-pkg';\nexport const val = helper();\nconst pkg: MyPkg = { value: 'a' };\nconst arr: Array<string> = [];\n",
      );

      const checker = project.getTypeChecker().compilerObject;
      const program = project.getProgram().compilerObject;

      const tsSourceFileA = program.getSourceFile("/a.ts")!;
      const tsHelperFunc = tsSourceFileA.statements[0] as ts.FunctionDeclaration;
      const tsJsDoc = (tsHelperFunc as ts.FunctionDeclaration & { jsDoc?: ts.NodeArray<ts.JSDoc> }).jsDoc![0];
      const tsValDecl = (fileB.compilerNode.statements[2] as ts.VariableStatement).declarationList.declarations[0];
      const tsSyntaxList = fileB.compilerNode.getChildren(fileB.compilerNode)[0] as ts.SyntaxList;
      const tsPkgDecl = checker.getTypeAtLocation(fileB.getVariableDeclarationOrThrow("pkg").compilerNode).getSymbol()!.declarations![0].resolve()!;
      const tsLibDecl = checker.getTypeAtLocation(fileB.getVariableDeclarationOrThrow("arr").compilerNode).getSymbol()!.declarations![0].resolve()!;
      const maybeHelper: ts.FunctionDeclaration | undefined = tsHelperFunc;

      const wrappedSourceFileA = project.getNodeFromCompilerNodeIfExists(tsSourceFileA);
      const wrappedHelper = project.getNodeFromCompilerNodeIfExists(maybeHelper);
      const wrappedJsDoc = project.getNodeFromCompilerNodeIfExists(tsJsDoc);
      const wrappedValDecl = project.getNodeFromCompilerNodeIfExists(tsValDecl);
      const wrappedSyntaxList = project.getNodeFromCompilerNodeIfExists(tsSyntaxList);
      const wrappedPkgDecl = project.getNodeFromCompilerNodeIfExists(tsPkgDecl);
      const wrappedLibDecl = project.getNodeFromCompilerNodeIfExists(tsLibDecl);
      const wrappedUndefined = project.getNodeFromCompilerNodeIfExists(undefined);

      assert<IsExact<typeof wrappedSourceFileA, SourceFile | undefined>>(true);
      assert<IsExact<typeof wrappedHelper, FunctionDeclaration | undefined>>(true);
      assert<IsExact<typeof wrappedJsDoc, JSDoc | undefined>>(true);
      assert<IsExact<typeof wrappedValDecl, VariableDeclaration | undefined>>(true);
      assert<IsExact<typeof wrappedSyntaxList, SyntaxList | undefined>>(true);
      assert<IsExact<typeof wrappedUndefined, Node | undefined>>(true);

      expect(wrappedSourceFileA).to.equal(fileA);
      expect(wrappedHelper).to.equal(fileA.getFunctionOrThrow("helper"));
      expect(wrappedJsDoc?.getInnerText()).to.equal("helper doc");
      expect(wrappedValDecl?.getType().getText()).to.equal("number");
      expect(wrappedValDecl?.getSourceFile()).to.equal(fileB);
      expect(wrappedSyntaxList?.getKind()).to.equal(SyntaxKind.SyntaxList);
      expect(wrappedPkgDecl?.getSourceFile().getFilePath()).to.equal("/node_modules/my-pkg/index.d.ts");
      expect(wrappedPkgDecl?.getSourceFile().isFromExternalLibrary()).to.be.true;
      expect(wrappedLibDecl?.getSourceFile().isFromDefaultLibrary()).to.be.true;
      expect(wrappedUndefined).to.be.undefined;
      expect(project.getSourceFiles()).to.deep.equal([fileA, fileB]);

      // forgetting the external or lib source file invalidates its compiler nodes
      wrappedPkgDecl!.getSourceFile().forget();
      expect(project.getNodeFromCompilerNodeIfExists(tsPkgDecl)).to.be.undefined;

      wrappedLibDecl!.getSourceFile().forget();
      expect(project.getNodeFromCompilerNodeIfExists(tsLibDecl)).to.be.undefined;
    });

    it("should keep wrapped tokens and JSDoc nodes synchronized across manipulations and forget", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("/index.ts", "/** @param a desc */\nfunction foo(a: string, b: number) {}");
      const tsFunc = sourceFile.compilerNode.statements[0] as ts.FunctionDeclaration & { jsDoc?: ts.NodeArray<ts.JSDoc> };
      const tsJsDoc = tsFunc.jsDoc![0];
      const tsJsDocTag = tsJsDoc.tags![0];
      const paramSyntaxList = tsFunc.getChildren(sourceFile.compilerNode).find(c =>
        c.kind === SyntaxKind.SyntaxList && c.getChildren(sourceFile.compilerNode).some(ch => ch.kind === SyntaxKind.CommaToken)
      )!;
      const tsComma = paramSyntaxList.getChildren(sourceFile.compilerNode).find(c => c.kind === SyntaxKind.CommaToken)!;

      const wrappedJsDoc = project.getNodeFromCompilerNodeIfExists(tsJsDoc)!;
      const wrappedTag = project.getNodeFromCompilerNodeIfExists(tsJsDocTag)!;
      const wrappedComma = project.getNodeFromCompilerNodeIfExists(tsComma)!;

      expect(hasParsedTokens(tsFunc)).to.be.true;
      expect(wrappedJsDoc.getText()).to.equal("/** @param a desc */");
      expect(wrappedTag.getText()).to.equal("@param a desc ");
      expect(wrappedComma.getText()).to.equal(",");

      sourceFile.insertClass(0, { name: "Inserted" });
      expect(wrappedJsDoc.wasForgotten()).to.be.false;
      expect(wrappedTag.wasForgotten()).to.be.false;
      expect(wrappedComma.wasForgotten()).to.be.false;
      expect(wrappedJsDoc.compilerNode).to.not.equal(tsJsDoc);
      expect(wrappedTag.compilerNode).to.not.equal(tsJsDocTag);
      expect(wrappedComma.compilerNode).to.not.equal(tsComma);

      const fn = sourceFile.getFunctionOrThrow("foo");
      fn.forget();
      expect(wrappedJsDoc.wasForgotten()).to.be.true;
      expect(wrappedTag.wasForgotten()).to.be.true;
      expect(wrappedComma.wasForgotten()).to.be.true;
    });

    it("should wrap and re-wrap comment nodes while current and return undefined when stale", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("/index.ts", "// hello\nclass A {}\n");
      const comment = sourceFile.getStatementsWithComments()[0] as CommentStatement;
      const tsComment = comment.compilerNode;
      const classDecl = sourceFile.getClassOrThrow("A");
      const tsClass = classDecl.compilerNode;

      expect(project.getNodeFromCompilerNodeIfExists(tsComment)).to.equal(comment);

      comment.forget();
      classDecl.forget();

      const rewrappedComment = project.getNodeFromCompilerNodeIfExists(tsComment);
      const rewrappedClass = project.getNodeFromCompilerNodeIfExists(tsClass);
      expect(rewrappedComment?.getText()).to.equal("// hello");
      expect(rewrappedClass?.getName()).to.equal("A");

      sourceFile.addClass({ name: "B" });
      expect(project.getNodeFromCompilerNodeIfExists(tsComment)).to.be.undefined;
    });

    it("should respect forgetNodesCreatedInBlock", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("/index.ts", "class A {}\nclass B {}");
      const tsClassA = sourceFile.compilerNode.statements[0] as ts.ClassDeclaration;
      const tsClassB = sourceFile.compilerNode.statements[1] as ts.ClassDeclaration;

      let forgottenClass: ClassDeclaration | undefined;
      const rememberedClass = project.forgetNodesCreatedInBlock(() => {
        forgottenClass = project.getNodeFromCompilerNodeIfExists(tsClassA);
        return project.getNodeFromCompilerNodeIfExists(tsClassB);
      });

      expect(forgottenClass!.wasForgotten()).to.be.true;
      expect(rememberedClass!.wasForgotten()).to.be.false;
      expect(rememberedClass!.getName()).to.equal("B");
    });

    it("should return undefined for stale, external-project, synthesized, cloned, removed, invalid, or disposed cases", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const otherProject = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("/index.ts", "function foo() { return 1; }\nclass Foo {}");
      const otherSf = otherProject.createSourceFile("/index.ts", "class Foo {}");
      const otherSfDiffPath = otherProject.createSourceFile("/other.ts", "class Other {}");

      const oldSourceFile = sourceFile.compilerNode;
      const oldClass = sourceFile.getClassOrThrow("Foo").compilerNode;
      sourceFile.addClass({ name: "Bar" });

      expect(project.getNodeFromCompilerNodeIfExists(oldSourceFile)).to.be.undefined;
      expect(project.getNodeFromCompilerNodeIfExists(oldClass)).to.be.undefined;

      const barBeforeOverwrite = sourceFile.getClassOrThrow("Bar").compilerNode;
      project.createSourceFile("/index.ts", "function foo() { return 1; }\nclass Baz {}", { overwrite: true });
      expect(project.getNodeFromCompilerNodeIfExists(barBeforeOverwrite)).to.be.undefined;

      expect(project.getNodeFromCompilerNodeIfExists(otherSf.compilerNode)).to.be.undefined;
      expect(project.getNodeFromCompilerNodeIfExists(otherSf.getClassOrThrow("Foo").compilerNode)).to.be.undefined;
      expect(project.getNodeFromCompilerNodeIfExists(otherSfDiffPath.getClassOrThrow("Other").compilerNode)).to.be.undefined;
      expect(project.getNodeFromCompilerNodeIfExists(ts.factory.createIdentifier("x"))).to.be.undefined;

      const fn = sourceFile.getFunctionOrThrow("foo");
      const updatedFn = ts.factory.updateFunctionDeclaration(
        fn.compilerNode,
        fn.compilerNode.modifiers,
        fn.compilerNode.asteriskToken,
        ts.factory.createIdentifier("bar"),
        fn.compilerNode.typeParameters,
        fn.compilerNode.parameters,
        fn.compilerNode.type,
        fn.compilerNode.body,
      );
      expect(project.getNodeFromCompilerNodeIfExists(updatedFn)).to.be.undefined;
      expect(project.getNodeFromCompilerNodeIfExists(ts.factory.createClassDeclaration(undefined, "Baz", undefined, undefined, []))).to.be.undefined;

      expect(project.getNodeFromCompilerNodeIfExists(undefined)).to.be.undefined;
      expect(project.getNodeFromCompilerNodeIfExists(null as any)).to.be.undefined;
      expect(project.getNodeFromCompilerNodeIfExists({} as any)).to.be.undefined;
      expect(project.getNodeFromCompilerNodeIfExists(sourceFile as any)).to.be.undefined;

      const detachedSf = ts.createSourceFile("/detached.ts", "const x = 1;", ts.ScriptTarget.Latest, false);
      expect(project.getNodeFromCompilerNodeIfExists(detachedSf)).to.be.undefined;
      expect(project.getNodeFromCompilerNodeIfExists(detachedSf.statements[0])).to.be.undefined;

      const removedSf = project.createSourceFile("/removed.ts", "const x = 1;");
      const removedNode = removedSf.getVariableStatementOrThrow("x").compilerNode;
      project.removeSourceFile(removedSf);
      expect(project.getNodeFromCompilerNodeIfExists(removedNode)).to.be.undefined;

      const currentClass = sourceFile.getClassOrThrow("Baz").compilerNode;
      project.dispose();
      expect(project.getNodeFromCompilerNodeIfExists(currentClass)).to.be.undefined;
      expect(project.getNodeFromCompilerNodeIfExists(undefined)).to.be.undefined;
    });
  });
});

function assertHasDirectories(project: Project, dirPaths: string[]) {
  expect(project.getDirectories().map(d => d.getPath()).sort()).to.deep.equal(dirPaths.sort());
}

function assertHasSourceFiles(project: Project, filePaths: string[]) {
  expect(project.getSourceFiles().map(d => d.getFilePath()).sort()).to.deep.equal(filePaths.sort());
}

/**
 * Writes the compiler's own lib files into `folderPath`, so that a project can be
 * pointed at them with `libFolderPath`. Read off disk because the package no
 * longer carries copies of them — the compiler does.
 */
function writeLibFiles(fileSystem: FileSystemHost, folderPath: string) {
  const libFolderPath = fileURLToPath(new URL("../../../../submodules/typescript-go/tsc/internal/bundled/libs", import.meta.url));
  for (const name of readdirSync(libFolderPath)) {
    if (name.startsWith("lib") && name.endsWith(".d.ts"))
      fileSystem.writeFileSync(`${folderPath}/${name}`, readFileSync(path.join(libFolderPath, name), "utf-8"));
  }
}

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
