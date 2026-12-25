import {
  errors,
  InMemoryFileSystemHost,
  ModuleKind,
  ModuleResolutionKind,
  nameof,
  ScriptTarget,
  SyntaxKind,
  ts,
} from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import { readdirSync, readFileSync } from "fs";
import * as path from "path";
import { fileURLToPath } from "url";
import { Program } from "../../../compiler";
import type { ResolutionMode } from "../../../main";
import { Project } from "../../../Project";
import { getFileSystemHostWithFiles } from "../../testHelpers";
import { getInfoFromText } from "../testHelpers";

describe("Program", () => {
  describe(nameof<Program>("getGlobalDiagnostics"), () => {
    it("should get the global diagnostics when not including a the lib.d.ts files", () => {
      const { project } = getInfoFromText("const t: string;");
      expect(project.getProgram().getGlobalDiagnostics().length).to.equal(10);
    });

    it("should have no global compile errors when including the lib.d.ts files", () => {
      const { project } = getInfoFromText("const t: string;", { includeLibDts: true });
      expect(project.getProgram().getGlobalDiagnostics().length).to.equal(0);
    });

    // tsgo's own global category is every project diagnostic without a file,
    // which is what an options diagnostic is; these are the checker's alone
    it("should not report the options diagnostics the program reports", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowJs: true } });
      project.createSourceFile("/a.js", "var x = 1;");
      // 5055, from the program category
      expect(project.getProgram().getGlobalDiagnostics().map(d => d.getCode())).to.deep.equal([]);
      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([5055]);
    });

    it("should throw OperationCanceledException when cancelled", () => {
      const { project } = getInfoFromText("const t: string;", { includeLibDts: true });
      const program = project.getProgram();
      expect(() => program.getGlobalDiagnostics(createCancellationToken(true))).to.throw(ts.OperationCanceledException);
      expect(program.getGlobalDiagnostics(createCancellationToken(false))).to.deep.equal([]);
    });
  });

  describe(nameof<Program>("getOptionsDiagnostics"), () => {
    it("should get options diagnostics", () => {
      const { project } = getInfoFromText("export const x = 1;", {
        includeLibDts: true,
        compilerOptions: { composite: true, declaration: false },
      });
      const codes = project.getProgram().getOptionsDiagnostics().map(d => d.getCode());
      expect(codes).to.include(6304);
    });

    it("should throw OperationCanceledException when cancelled", () => {
      const { project } = getInfoFromText("const t: string = '';", { includeLibDts: true });
      const program = project.getProgram();
      expect(() => program.getOptionsDiagnostics(createCancellationToken(true))).to.throw(ts.OperationCanceledException);
      expect(program.getOptionsDiagnostics(createCancellationToken(false))).to.deep.equal([]);
    });
  });

  describe(nameof<Program>("getSyntacticDiagnostics"), () => {
    it("should throw OperationCanceledException when cancelled", () => {
      const { project, sourceFile } = getInfoFromText("const x: = 1;", { includeLibDts: true });
      const program = project.getProgram();
      expect(() => program.getSyntacticDiagnostics(undefined, createCancellationToken(true))).to.throw(ts.OperationCanceledException);
      expect(program.getSyntacticDiagnostics(sourceFile, createCancellationToken(false)).length).to.be.greaterThan(0);
    });
  });

  describe(nameof<Program>("getSemanticDiagnostics"), () => {
    it("should throw OperationCanceledException when cancelled and recover on subsequent calls", () => {
      const { project, sourceFile } = getInfoFromText("const x: string = 1;", { includeLibDts: true });
      const program = project.getProgram();
      expect(() => program.getSemanticDiagnostics(sourceFile, createCancellationToken(true))).to.throw(ts.OperationCanceledException);
      expect(() => program.getSemanticDiagnostics(undefined, createCancellationToken(true))).to.throw(ts.OperationCanceledException);
      expect(program.getSemanticDiagnostics(sourceFile, createCancellationToken(false)).map(d => d.getCode())).to.deep.equal([2322]);
    });
  });

  describe(nameof<Program>("getDeclarationDiagnostics"), () => {
    it("should throw OperationCanceledException when cancelled", () => {
      const { project, sourceFile } = getInfoFromText("export function f() { return { a: 1 }; }", {
        includeLibDts: true,
        compilerOptions: { declaration: true },
      });
      const program = project.getProgram();
      expect(() => program.getDeclarationDiagnostics(sourceFile, createCancellationToken(true))).to.throw(ts.OperationCanceledException);
      expect(program.getDeclarationDiagnostics(sourceFile, createCancellationToken(false))).to.deep.equal([]);
    });
  });

  describe(nameof<Program>("emit"), () => {
    it("should throw if specifying a writeCallback", async () => {
      let error: any;
      const { project } = getInfoFromText("const t: string;", { includeLibDts: true });
      try {
        await project.getProgram().emit({ writeFile: () => {} });
      } catch (e) {
        error = e;
      }
      expect(error).to.be.instanceOf(errors.InvalidOperationError);
    });

    it("should reject with OperationCanceledException when cancelled", async () => {
      const { project, sourceFile } = getInfoFromText("export function a() { return { x: 1 }; }", {
        includeLibDts: true,
        compilerOptions: { declaration: true },
      });
      project.createSourceFile("file2.ts", "export function b() { return { y: 2 }; }");

      let error: unknown;
      try {
        await project.getProgram().emit({ cancellationToken: createCancellationToken(true) });
      } catch (e) {
        error = e;
      }
      expect(error).to.be.instanceOf(ts.OperationCanceledException);

      let sourceFileError: unknown;
      try {
        await sourceFile.emit({ cancellationToken: createCancellationToken(true) });
      } catch (e) {
        sourceFileError = e;
      }
      expect(sourceFileError).to.be.instanceOf(ts.OperationCanceledException);
    });

    it("should settle started writes if cancelled mid-emit", async () => {
      const { project } = getInfoFromText("export function a() { return { x: 1 }; }", {
        includeLibDts: true,
        compilerOptions: { declaration: true },
      });
      project.createSourceFile("file2.ts", "export function b() { return { y: 2 }; }");
      const fileSystemWrapper = project._context.fileSystemWrapper;
      const originalWriteFile = fileSystemWrapper.writeFile.bind(fileSystemWrapper);
      let startedWrites = 0;
      let settledWrites = 0;
      fileSystemWrapper.writeFile = async (filePath, fileText) => {
        startedWrites++;
        await new Promise(resolve => setTimeout(resolve, 10));
        await originalWriteFile(filePath, fileText);
        settledWrites++;
      };

      const token: ts.CancellationToken = {
        isCancellationRequested: () => startedWrites > 0,
        throwIfCancellationRequested() {
          if (startedWrites > 0)
            throw new ts.OperationCanceledException();
        },
      };

      let error: unknown;
      try {
        await project.emit({ cancellationToken: token });
      } catch (e) {
        error = e;
      }
      expect(error).to.be.instanceOf(ts.OperationCanceledException);
      expect(startedWrites).to.be.greaterThan(0);
      expect(settledWrites).to.equal(startedWrites);
    });
  });

  describe(nameof<Program>("emitSync"), () => {
    it("should not throw if specifying a writeCallback", () => {
      const { project } = getInfoFromText("const t: string;", { includeLibDts: true });
      expect(() => project.getProgram().emitSync({ writeFile: () => {} })).to.not.throw();
    });

    it("should throw OperationCanceledException when cancelled", () => {
      const { project, sourceFile } = getInfoFromText("export function a() { return { x: 1 }; }", {
        includeLibDts: true,
        compilerOptions: { declaration: true },
      });
      expect(() => project.emitSync({ cancellationToken: createCancellationToken(true) })).to.throw(ts.OperationCanceledException);
      expect(() => sourceFile.emitSync({ cancellationToken: createCancellationToken(true) })).to.throw(ts.OperationCanceledException);
    });
  });

  describe(nameof<Program>("emitToMemory"), () => {
    it("should throw OperationCanceledException when cancelled", () => {
      const { project } = getInfoFromText("export const a = 1;", { includeLibDts: true });
      expect(() => project.emitToMemory({ cancellationToken: createCancellationToken(true) })).to.throw(ts.OperationCanceledException);
      expect(project.emitToMemory({ cancellationToken: createCancellationToken(false) }).getFiles().length).to.equal(1);
    });
  });

  describe(nameof<Program>("isSourceFileFromExternalLibrary"), () => {
    it("should not be when not", () => {
      const { project, sourceFile } = getInfoFromText("");
      expect(project.getProgram().isSourceFileFromExternalLibrary(sourceFile)).to.be.false;
    });

    it("should be when is", () => {
      const { program, librarySourceFile } = trueSetup();
      expect(program.isSourceFileFromExternalLibrary(librarySourceFile)).to.be.true;
    });

    it("should be after manipulating the file", () => {
      const { program, librarySourceFile } = trueSetup();
      librarySourceFile.addStatements("console;");
      expect(program.isSourceFileFromExternalLibrary(librarySourceFile)).to.be.true;
    });

    function trueSetup() {
      const fileSystem = getFileSystemHostWithFiles([
        { filePath: "package.json", text: `{ "name": "testing", "version": "0.0.1" }` },
        {
          filePath: "node_modules/library/package.json",
          text: `{ "name": "library", "version": "0.0.1", "main": "index.js", `
            + `"typings": "index.d.ts", "typescript": { "definition": "index.d.ts" } }`,
        },
        { filePath: "node_modules/library/index.js", text: "export class Test {}" },
        { filePath: "node_modules/library/index.d.ts", text: "export class Test {}" },
      ], ["node_modules", "node_modules/library"]);
      const { sourceFile, project } = getInfoFromText("import { Test } from 'library';", { host: fileSystem });
      const librarySourceFile = sourceFile.getImportDeclarations()[0].getModuleSpecifierSourceFileOrThrow();
      return { program: project.getProgram(), librarySourceFile };
    }

    // the setup above reaches the library file through the import declaration's symbol.
    // resolveSourceFileDependencies takes the other route — the compiler pulls the file
    // into the program and ts-morph looks it up by path afterwards
    it("should be for a dependency the compiler resolved into the program", () => {
      const { project } = resolvedSetup();
      const librarySourceFile = project.getSourceFileOrThrow("/node_modules/library/index.d.ts");
      expect(project.getProgram().isSourceFileFromExternalLibrary(librarySourceFile)).to.be.true;
    });

    it("should not be for the file that imported the dependency", () => {
      const { project } = resolvedSetup();
      expect(project.getProgram().isSourceFileFromExternalLibrary(project.getSourceFileOrThrow("/main.ts"))).to.be.false;
    });

    // the same channel carries the default library flag, so a dead channel shows up here too
    it("should leave the lib files reported as default library files", () => {
      const { project } = resolvedSetup();
      const compilerProgram = project.getProgram().compilerObject;
      const libFiles = compilerProgram.getSourceFileNames()
        .map(name => compilerProgram.getSourceFile(name)!)
        .filter(f => compilerProgram.isSourceFileDefaultLibrary(f));
      expect(libFiles.length).to.be.greaterThan(0);
      expect(libFiles.every(f => f.fileName.includes("/lib."))).to.be.true;
    });

    function resolvedSetup() {
      const fileSystem = getFileSystemHostWithFiles([
        { filePath: "package.json", text: `{ "name": "testing", "version": "0.0.1" }` },
        {
          filePath: "node_modules/library/package.json",
          text: `{ "name": "library", "version": "0.0.1", "main": "index.js", "typings": "index.d.ts" }`,
        },
        { filePath: "node_modules/library/index.d.ts", text: "export declare class Test {}" },
        { filePath: "main.ts", text: "import { Test } from 'library';\nconst t: Test = null as any;\n" },
      ], ["node_modules", "node_modules/library"]);
      const project = new Project({ fileSystem });
      project.addSourceFileAtPath("/main.ts");
      project.resolveSourceFileDependencies();
      return { project };
    }
  });

  describe(nameof<Program>("isSourceFileDefaultLibrary"), () => {
    it("should not be for a normal user source file", () => {
      const { project, sourceFile } = getInfoFromText("const x = 1;", { includeLibDts: true });
      expect(project.getProgram().isSourceFileDefaultLibrary(sourceFile)).to.be.false;
    });

    it("should be for virtual default library files", () => {
      const { program, sourceFile, libSourceFile } = virtualLibSetup();
      expect(libSourceFile.getFilePath()).to.equal("bundled:///libs/lib.es5.d.ts");
      expect(program.isSourceFileDefaultLibrary(libSourceFile)).to.be.true;
      expect(program.isSourceFileFromExternalLibrary(libSourceFile)).to.be.false;
      expect(program.isSourceFileDefaultLibrary(sourceFile)).to.be.false;

      const es2015Project = new Project({ useInMemoryFileSystem: true, compilerOptions: { target: ScriptTarget.ES2015 } });
      const es2015SourceFile = es2015Project.createSourceFile("file.ts", "const t: String = '';");
      const es2015Program = es2015Project.getProgram();
      const libEs5Dts = es2015SourceFile.getVariableDeclarationOrThrow("t").getType().getSymbolOrThrow().getDeclarations()[0].getSourceFile();
      expect(es2015Program.isSourceFileDefaultLibrary(libEs5Dts)).to.be.true;
      expect(es2015Program.isSourceFileDefaultLibrary(es2015SourceFile)).to.be.false;
    });

    it("should be for default library files loaded from a custom libFolderPath", () => {
      const { project, sourceFile, libSourceFile } = customLibSetup();
      expect(libSourceFile.getFilePath()).to.equal("/other/lib.es5.d.ts");
      expect(project.getProgram().isSourceFileDefaultLibrary(libSourceFile)).to.be.true;
      expect(project.getProgram().isSourceFileDefaultLibrary(sourceFile)).to.be.false;
    });

    it("should be for default library files loaded from real bundled libs on disk", () => {
      const realLibFolderPath = fileURLToPath(new URL("../../../../../../submodules/typescript-go/tsc/internal/bundled/libs", import.meta.url));
      const project = new Project({ libFolderPath: realLibFolderPath });
      const sourceFile = project.createSourceFile("virtual-test.ts", "const t: String = '';");
      const libSourceFile = sourceFile.getVariableDeclarationOrThrow("t").getType().getSymbolOrThrow().getDeclarations()[0].getSourceFile();
      expect(libSourceFile.getFilePath().endsWith("/lib.es5.d.ts")).to.be.true;
      expect(project.getProgram().isSourceFileDefaultLibrary(libSourceFile)).to.be.true;
      expect(project.getProgram().isSourceFileDefaultLibrary(sourceFile)).to.be.false;
    });

    it("should not be for a user file with a no-default-lib triple-slash directive", () => {
      const { project, sourceFile } = getInfoFromText("/// <reference no-default-lib=\"true\"/>\ndeclare const x: number;", {
        isDefinitionFile: true,
        includeLibDts: true,
      });
      expect(project.getProgram().isSourceFileDefaultLibrary(sourceFile)).to.be.false;
    });

    it("should not be for an external library file", () => {
      const fileSystem = getFileSystemHostWithFiles([
        { filePath: "package.json", text: `{ "name": "testing", "version": "0.0.1" }` },
        {
          filePath: "node_modules/library/package.json",
          text: `{ "name": "library", "version": "0.0.1", "main": "index.js", `
            + `"typings": "index.d.ts", "typescript": { "definition": "index.d.ts" } }`,
        },
        { filePath: "node_modules/library/index.js", text: "export class Test {}" },
        { filePath: "node_modules/library/index.d.ts", text: "export class Test {}" },
      ], ["node_modules", "node_modules/library"]);
      const { sourceFile, project } = getInfoFromText("import { Test } from 'library';", { host: fileSystem, includeLibDts: true });
      const librarySourceFile = sourceFile.getImportDeclarations()[0].getModuleSpecifierSourceFileOrThrow();
      expect(project.getProgram().isSourceFileDefaultLibrary(librarySourceFile)).to.be.false;
      expect(project.getProgram().isSourceFileFromExternalLibrary(librarySourceFile)).to.be.true;
    });

    it("should not be when noLib is true", () => {
      const fileSystem = new InMemoryFileSystemHost();
      seedBundledLibFiles(fileSystem, "/other");
      const project = new Project({ fileSystem, libFolderPath: "/other", compilerOptions: { noLib: true } });
      const libSourceFile = project.addSourceFileAtPath("/other/lib.es5.d.ts");
      expect(project.getProgram().isSourceFileDefaultLibrary(libSourceFile)).to.be.false;
    });

    it("should respect compilerOptions.lib and triple-slash lib references", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { lib: ["lib.es5.d.ts"] } });
      const sourceFile = project.createSourceFile("file.ts", "/// <reference lib=\"dom\" />\nconst s: String = '';\nconst w: Window = null!;");
      const es5Lib = sourceFile.getVariableDeclarationOrThrow("s").getType().getSymbolOrThrow().getDeclarations()[0].getSourceFile();
      const domLib = sourceFile.getVariableDeclarationOrThrow("w").getType().getSymbolOrThrow().getDeclarations()[0].getSourceFile();
      expect(project.getProgram().isSourceFileDefaultLibrary(es5Lib)).to.be.true;
      expect(project.getProgram().isSourceFileDefaultLibrary(domLib)).to.be.true;

      sourceFile.replaceWithText("const x = 1;");
      expect(project.getProgram().isSourceFileDefaultLibrary(es5Lib)).to.be.true;
      expect(project.getProgram().isSourceFileDefaultLibrary(domLib)).to.be.false;
    });

    it("should be after manipulating a custom default library file", () => {
      const { project, libSourceFile } = customLibSetup();
      libSourceFile.addStatements("declare const customGlobal: number;");
      expect(project.getProgram().isSourceFileDefaultLibrary(libSourceFile)).to.be.true;
    });

    it("should be after manipulating another source file in the project", () => {
      const { program, sourceFile, libSourceFile } = virtualLibSetup();
      sourceFile.addStatements("const y = 1;");
      expect(program.isSourceFileDefaultLibrary(libSourceFile)).to.be.true;
    });

    it("should open the program on demand before any snapshot has been created", () => {
      const fileSystem = new InMemoryFileSystemHost();
      seedBundledLibFiles(fileSystem, "/other");
      const project = new Project({ fileSystem, libFolderPath: "/other", compilerOptions: { target: ScriptTarget.ES2015 } });
      const mainFile = project.createSourceFile("/main.ts", "const t: String = '';");
      expect(project._context.compilerFactory.documentRegistry.snapshotsOpened).to.equal(0);
      expect(project.getProgram().isSourceFileDefaultLibrary(mainFile)).to.be.false;
      expect(project._context.compilerFactory.documentRegistry.snapshotsOpened).to.equal(1);
    });

    it("should throw after the program is disposed", () => {
      const { project, sourceFile } = getInfoFromText("const x = 1;", { includeLibDts: true });
      const program = project.getProgram();
      project.dispose();
      expect(() => program.isSourceFileDefaultLibrary(sourceFile)).to.throw(errors.InvalidOperationError);
    });

    function virtualLibSetup() {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("file.ts", "const t: String = '';");
      const libSourceFile = sourceFile.getVariableDeclarationOrThrow("t").getType().getSymbolOrThrow().getDeclarations()[0].getSourceFile();
      return { project, program: project.getProgram(), sourceFile, libSourceFile };
    }

    function customLibSetup() {
      const fileSystem = new InMemoryFileSystemHost();
      seedBundledLibFiles(fileSystem, "/other");
      const project = new Project({ fileSystem, libFolderPath: "/other" });
      const sourceFile = project.createSourceFile("/test.ts", "const t: String = '';");
      const libSourceFile = sourceFile.getVariableDeclarationOrThrow("t").getType().getSymbolOrThrow().getDeclarations()[0].getSourceFile();
      return { project, sourceFile, libSourceFile };
    }

    function seedBundledLibFiles(fileSystem: InMemoryFileSystemHost, folderPath: string) {
      const libFolderPath = fileURLToPath(new URL("../../../../../../submodules/typescript-go/tsc/internal/bundled/libs", import.meta.url));
      for (const name of readdirSync(libFolderPath)) {
        if (name.endsWith(".d.ts"))
          fileSystem.writeFileSync(`${folderPath}/${name}`, readFileSync(path.join(libFolderPath, name), "utf-8"));
      }
    }
  });

  describe(nameof<Program>("getEmitModuleResolutionKind"), () => {
    it("should return the module resolution kind without creating the compiler program", () => {
      const { project } = getInfoFromText("", {
        compilerOptions: {
          module: ModuleKind.ESNext,
          moduleResolution: ModuleResolutionKind.Bundler,
        },
      });
      const program = project.getProgram();
      const registry = project._context.compilerFactory.documentRegistry;
      expect(registry.snapshotsOpened).to.equal(0);
      expect(program.getEmitModuleResolutionKind()).to.equal(ModuleResolutionKind.Bundler);
      expect(registry.snapshotsOpened).to.equal(0);
    });

    it("should throw after the program is disposed", () => {
      const { project } = getInfoFromText("");
      const program = project.getProgram();
      project.dispose();
      expect(() => program.getEmitModuleResolutionKind()).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<Program>("getSourceFiles"), () => {
    it("should get all source files in the program including default library files without marking them as in-project", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("/index.ts", "export const x: string = 'hello';");
      const program = project.getProgram();

      expect(project.getSourceFiles()).to.deep.equal([sourceFile]);

      const programFiles = program.getSourceFiles();
      expect(programFiles.length).to.equal(program.compilerObject.getSourceFileNames().length);
      expect(programFiles).to.include(sourceFile);

      const libEs5 = programFiles.find(f => f.getFilePath() === "bundled:///libs/lib.es5.d.ts");
      expect(libEs5).to.not.be.undefined;
      expect(program.isSourceFileDefaultLibrary(libEs5!)).to.be.true;
      expect(libEs5!._isInProject()).to.be.false;
      expect(sourceFile._isInProject()).to.be.true;

      for (const file of programFiles) {
        if (file !== sourceFile)
          expect(file._isInProject()).to.be.false;
      }

      // calling program.getSourceFiles() must not add lib files to project.getSourceFiles()
      expect(project.getSourceFiles()).to.deep.equal([sourceFile]);
    });

    it("should include external library and unadded referenced files while preserving inProjectCoordinator state", () => {
      const fileSystem = getFileSystemHostWithFiles([
        { filePath: "package.json", text: `{ "name": "testing", "version": "0.0.1" }` },
        {
          filePath: "node_modules/library/package.json",
          text: `{ "name": "library", "version": "0.0.1", "main": "index.js", "typings": "index.d.ts" }`,
        },
        { filePath: "node_modules/library/index.js", text: "export class Test {}" },
        { filePath: "node_modules/library/index.d.ts", text: "export class Test {}" },
        { filePath: "helper.ts", text: "export const helper = 1;" },
      ], ["node_modules", "node_modules/library"]);
      const { project, sourceFile } = getInfoFromText("import { Test } from 'library';\nimport { helper } from './helper';\nexport { Test, helper };", {
        host: fileSystem,
        includeLibDts: true,
      });
      const program = project.getProgram();

      const programFiles = program.getSourceFiles();
      const libraryFile = programFiles.find(f => f.getFilePath() === "/node_modules/library/index.d.ts");
      const helperFile = programFiles.find(f => f.getFilePath() === "/helper.ts");

      expect(libraryFile).to.not.be.undefined;
      expect(helperFile).to.not.be.undefined;
      expect(program.isSourceFileFromExternalLibrary(libraryFile!)).to.be.true;
      expect(libraryFile!._isInProject()).to.be.false;
      expect(helperFile!._isInProject()).to.be.false;
      expect(project.getSourceFiles()).to.deep.equal([sourceFile]);

      // inProjectCoordinator still tracks non-external referenced files for later resolution
      project.resolveSourceFileDependencies();
      expect(project.getSourceFiles().map(f => f.getFilePath()).sort()).to.deep.equal([
        sourceFile.getFilePath(),
        "/helper.ts",
      ].sort());
      expect(libraryFile!._isInProject()).to.be.false;
    });

    it("should only return source files included in the compiler program", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { noLib: true, allowJs: false, allowNonTsExtensions: false } });
      const tsFile = project.createSourceFile("/index.ts", "export const x = 1;");
      const jsFile = project.createSourceFile("/ignored.js", "export const y = 2;");

      expect(project.getSourceFiles()).to.deep.equal([jsFile, tsFile]);
      expect(project.getProgram().getSourceFiles()).to.deep.equal([tsFile]);
    });

    it("should include declaration files from referenced projects without marking them as in-project", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/lib/tsconfig.json",
        JSON.stringify({ compilerOptions: { composite: true, declaration: true, outDir: "dist" } }),
      );
      fileSystem.writeFileSync("/lib/index.ts", "export const value = 42;\n");
      fileSystem.writeFileSync("/lib/dist/index.d.ts", "export declare const value: number;\n");
      fileSystem.writeFileSync(
        "/app/tsconfig.json",
        JSON.stringify({ compilerOptions: { strict: true, outDir: "dist" }, references: [{ path: "../lib" }] }),
      );
      fileSystem.writeFileSync("/app/index.ts", `import { value } from "../lib";\nexport const doubled = value * 2;\n`);

      const project = new Project({ fileSystem, tsConfigFilePath: "/app/tsconfig.json", skipFileDependencyResolution: true });
      const appFile = project.getSourceFileOrThrow("/app/index.ts");
      const programFiles = project.getProgram().getSourceFiles();
      const libDts = programFiles.find(f => f.getFilePath() === "/lib/dist/index.d.ts");

      expect(libDts).to.not.be.undefined;
      expect(libDts!._isInProject()).to.be.false;
      expect(project.getSourceFiles()).to.deep.equal([appFile]);
    });

    it("should update returned source files after program resets and preserve wrapper identity", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/extra.ts", "export const extra = 1;");
      const project = new Project({ fileSystem, compilerOptions: { noLib: true } });
      const indexFile = project.createSourceFile("/index.ts", "export const x = 1;");
      const program = project.getProgram();

      expect(program.getSourceFiles()).to.deep.equal([indexFile]);
      expect(program.getSourceFiles()[0]).to.equal(indexFile);

      indexFile.addImportDeclaration({ moduleSpecifier: "./extra", namedImports: ["extra"] });
      const filesAfterAdd = program.getSourceFiles();
      expect(filesAfterAdd.map(f => f.getFilePath())).to.deep.equal(["/extra.ts", "/index.ts"]);
      expect(filesAfterAdd[0]._isInProject()).to.be.false;
      expect(filesAfterAdd[1]).to.equal(indexFile);
      expect(project.getSourceFiles()).to.deep.equal([indexFile]);

      indexFile.getImportDeclarations()[0].remove();
      expect(program.getSourceFiles()).to.deep.equal([indexFile]);
    });

    it("should throw after the program is disposed", () => {
      const { project } = getInfoFromText("const x = 1;");
      const program = project.getProgram();
      project.dispose();
      expect(() => program.getSourceFiles()).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<Program>("getProjectReferences"), () => {
    it("should return undefined when there are no project references", () => {
      const { project } = getInfoFromText("export const x = 1;");
      expect(project.getProgram().getProjectReferences()).to.be.undefined;

      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/tsconfig.json", JSON.stringify({ compilerOptions: { strict: true } }));
      fileSystem.writeFileSync("/index.ts", "export const x = 1;");
      const tsConfigProject = new Project({ fileSystem, tsConfigFilePath: "/tsconfig.json" });
      expect(tsConfigProject.getProgram().getProjectReferences()).to.be.undefined;
    });

    it("should return the project references configured in tsconfig.json", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/packages/lib/tsconfig.json",
        JSON.stringify({ compilerOptions: { composite: true, declaration: true, outDir: "dist" } }),
      );
      fileSystem.writeFileSync("/packages/lib/index.ts", "export const a = 1;");
      fileSystem.writeFileSync(
        "/packages/shared/tsconfig.shared.json",
        JSON.stringify({ compilerOptions: { composite: true, declaration: true, outDir: "dist" } }),
      );
      fileSystem.writeFileSync("/packages/shared/index.ts", "export const b = 2;");
      fileSystem.writeFileSync(
        "/packages/app/tsconfig.json",
        JSON.stringify({
          compilerOptions: { strict: true, outDir: "dist" },
          references: [
            { path: "../lib" },
            { path: "../shared/tsconfig.shared.json" },
          ],
        }),
      );
      fileSystem.writeFileSync("/packages/app/index.ts", "export const c = 3;");

      const project = new Project({ fileSystem, tsConfigFilePath: "/packages/app/tsconfig.json" });
      const refs = project.getProgram().getProjectReferences();
      assert<IsExact<typeof refs, ReadonlyArray<ts.ProjectReference> | undefined>>(true);
      expect(refs).to.deep.equal([
        { path: "/packages/lib", originalPath: "../lib", circular: false },
        { path: "/packages/shared/tsconfig.shared.json", originalPath: "../shared/tsconfig.shared.json", circular: false },
      ]);
    });

    it("should throw after the program is disposed", () => {
      const { project } = getInfoFromText("export const x = 1;");
      const program = project.getProgram();
      project.dispose();
      expect(() => program.getProjectReferences()).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<Program>("getResolvedProjectReferences"), () => {
    it("should return undefined when there are no project references", () => {
      const { project } = getInfoFromText("export const x = 1;");
      expect(project.getProgram().getResolvedProjectReferences()).to.be.undefined;
    });

    it("should return resolved composite and transitive project references", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/lib/tsconfig.json",
        JSON.stringify({ compilerOptions: { composite: true, declaration: true, outDir: "dist" } }),
      );
      fileSystem.writeFileSync("/lib/index.ts", "export const x = 1;");
      fileSystem.writeFileSync("/lib/dist/index.d.ts", "export declare const x: number;\n");
      fileSystem.writeFileSync(
        "/mid/tsconfig.json",
        JSON.stringify({
          compilerOptions: { composite: true, declaration: true, outDir: "dist" },
          references: [{ path: "../lib" }],
        }),
      );
      fileSystem.writeFileSync("/mid/index.ts", `import { x } from "../lib";\nexport const y = x + 1;\n`);
      fileSystem.writeFileSync("/mid/dist/index.d.ts", "export declare const y: number;\n");
      fileSystem.writeFileSync(
        "/app/tsconfig.json",
        JSON.stringify({
          compilerOptions: { strict: true, outDir: "dist" },
          references: [{ path: "../mid" }],
        }),
      );
      fileSystem.writeFileSync("/app/index.ts", `import { y } from "../mid";\nexport const z = y + 1;\n`);

      const project = new Project({ fileSystem, tsConfigFilePath: "/app/tsconfig.json" });
      const resolvedRefs = project.getProgram().getResolvedProjectReferences();
      assert<IsExact<typeof resolvedRefs, ReadonlyArray<ts.ResolvedProjectReference | undefined> | undefined>>(true);
      expect(resolvedRefs).to.not.be.undefined;
      expect(resolvedRefs!.length).to.equal(1);
      expect(resolvedRefs![0]?.sourceFile.fileName).to.equal("/mid/tsconfig.json");
      expect(resolvedRefs![0]?.commandLine.options.composite).to.be.true;
      expect(resolvedRefs![0]?.references?.map(r => r?.sourceFile.fileName)).to.deep.equal(["/lib/tsconfig.json"]);
    });

    it("should include undefined entries for missing project references", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/lib/tsconfig.json",
        JSON.stringify({ compilerOptions: { composite: true, declaration: true, outDir: "dist" } }),
      );
      fileSystem.writeFileSync("/lib/index.ts", "export const x = 1;");
      fileSystem.writeFileSync(
        "/app/tsconfig.json",
        JSON.stringify({
          compilerOptions: { strict: true, outDir: "dist" },
          references: [{ path: "../missing" }, { path: "../lib" }],
        }),
      );
      fileSystem.writeFileSync("/app/index.ts", "export const a = 1;");

      const project = new Project({ fileSystem, tsConfigFilePath: "/app/tsconfig.json" });
      const resolvedRefs = project.getProgram().getResolvedProjectReferences();
      expect(resolvedRefs?.map(r => r?.sourceFile.fileName)).to.deep.equal([undefined, "/lib/tsconfig.json"]);
    });

    it("should throw after the program is disposed", () => {
      const { project } = getInfoFromText("export const x = 1;");
      const program = project.getProgram();
      project.dispose();
      expect(() => program.getResolvedProjectReferences()).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<Program>("getModeForUsageLocation"), () => {
    it("should return ESNext for ESM files and CommonJS for CJS files under NodeNext", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        compilerOptions: {
          module: ModuleKind.NodeNext,
          moduleResolution: ModuleResolutionKind.NodeNext,
        },
      });
      const esmFile = project.createSourceFile("/esm.mts", `import {} from "mod";`);
      const cjsFile = project.createSourceFile("/cjs.cts", `import {} from "mod";`);
      const program = project.getProgram();

      const esmMode = program.getModeForUsageLocation(esmFile, esmFile.getImportDeclarations()[0].getModuleSpecifier());
      assert<IsExact<typeof esmMode, ResolutionMode>>(true);
      expect(esmMode).to.equal(ModuleKind.ESNext);
      expect(program.getModeForUsageLocation(cjsFile, cjsFile.getImportDeclarations()[0].getModuleSpecifier())).to.equal(ModuleKind.CommonJS);
    });

    it("should respect package.json type for .ts files under NodeNext", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/esm-pkg/package.json", JSON.stringify({ type: "module" }));
      fileSystem.writeFileSync("/cjs-pkg/package.json", JSON.stringify({ type: "commonjs" }));
      const project = new Project({
        fileSystem,
        compilerOptions: {
          module: ModuleKind.NodeNext,
          moduleResolution: ModuleResolutionKind.NodeNext,
        },
      });
      const esmFile = project.createSourceFile("/esm-pkg/index.ts", `import {} from "mod";`);
      const cjsFile = project.createSourceFile("/cjs-pkg/index.ts", `import {} from "mod";`);
      const program = project.getProgram();

      expect(program.getModeForUsageLocation(esmFile, esmFile.getImportDeclarations()[0].getModuleSpecifier())).to.equal(ModuleKind.ESNext);
      expect(program.getModeForUsageLocation(cjsFile, cjsFile.getImportDeclarations()[0].getModuleSpecifier())).to.equal(ModuleKind.CommonJS);
    });

    it("should handle dynamic imports (including no-substitution template literals), require calls, and import-equals under NodeNext", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        compilerOptions: {
          module: ModuleKind.NodeNext,
          moduleResolution: ModuleResolutionKind.NodeNext,
        },
      });
      const cjsFile = project.createSourceFile(
        "/cjs.cts",
        [
          `import eq = require("mod-eq");`,
          `const req = require("mod-req");`,
          `const dyn = import("mod-dyn");`,
          "const tmpl = import(`mod-tmpl`);",
        ].join("\n"),
      );
      const program = project.getProgram();

      const stringLiterals = cjsFile.getDescendantsOfKind(SyntaxKind.StringLiteral);
      const eqLiteral = stringLiterals.find(l => l.getLiteralValue() === "mod-eq")!;
      const reqLiteral = stringLiterals.find(l => l.getLiteralValue() === "mod-req")!;
      const dynLiteral = stringLiterals.find(l => l.getLiteralValue() === "mod-dyn")!;
      const tmplLiteral = cjsFile.getFirstDescendantByKindOrThrow(SyntaxKind.NoSubstitutionTemplateLiteral);

      expect(program.getModeForUsageLocation(cjsFile, eqLiteral)).to.equal(ModuleKind.CommonJS);
      expect(program.getModeForUsageLocation(cjsFile, reqLiteral)).to.equal(ModuleKind.CommonJS);
      expect(program.getModeForUsageLocation(cjsFile, dynLiteral)).to.equal(ModuleKind.ESNext);
      expect(program.getModeForUsageLocation(cjsFile, tmplLiteral)).to.equal(ModuleKind.ESNext);
    });

    it("should respect resolution-mode import attributes and return undefined when moduleResolution does not vary by syntax", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        compilerOptions: {
          module: ModuleKind.CommonJS,
          moduleResolution: ModuleResolutionKind.Bundler,
          resolvePackageJsonExports: false,
          resolvePackageJsonImports: false,
        },
      });
      const sourceFile = project.createSourceFile(
        "/file.ts",
        [
          `import {} from "plain";`,
          `import type {} from "attr-import" with { "resolution-mode": "import" };`,
          `import type {} from "attr-require" with { "resolution-mode": "require" };`,
          `type T = import("type-import", { with: { "resolution-mode": "import" } });`,
        ].join("\n"),
      );
      const program = project.getProgram();
      const imports = sourceFile.getImportDeclarations();
      const importTypeLiteral = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ImportType)
        .getFirstDescendantByKindOrThrow(SyntaxKind.StringLiteral);

      expect(program.getModeForUsageLocation(sourceFile, imports[0].getModuleSpecifier())).to.be.undefined;
      expect(program.getModeForUsageLocation(sourceFile, imports[1].getModuleSpecifier())).to.equal(ModuleKind.ESNext);
      expect(program.getModeForUsageLocation(sourceFile, imports[2].getModuleSpecifier())).to.equal(ModuleKind.CommonJS);
      expect(program.getModeForUsageLocation(sourceFile, importTypeLiteral)).to.equal(ModuleKind.ESNext);
    });

    it("should return ESNext for module Preserve with Bundler moduleResolution", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        compilerOptions: {
          module: ModuleKind.Preserve,
          moduleResolution: ModuleResolutionKind.Bundler,
        },
      });
      const sourceFile = project.createSourceFile("/file.ts", `import {} from "mod";`);
      expect(project.getProgram().getModeForUsageLocation(sourceFile, sourceFile.getImportDeclarations()[0].getModuleSpecifier()))
        .to.equal(ModuleKind.ESNext);
    });

    it("should support JS files when allowJs is enabled and use referenced project compiler options", () => {
      const enabledProject = new Project({
        useInMemoryFileSystem: true,
        compilerOptions: {
          allowJs: true,
          module: ModuleKind.NodeNext,
          moduleResolution: ModuleResolutionKind.NodeNext,
        },
      });
      const mjsFile = enabledProject.createSourceFile("/foo.mjs", `import {} from "mod";`);
      const cjsFile = enabledProject.createSourceFile("/bar.cjs", `import {} from "mod";`);
      const enabledProgram = enabledProject.getProgram();
      expect(enabledProgram.getModeForUsageLocation(mjsFile, mjsFile.getImportDeclarations()[0].getModuleSpecifier())).to.equal(ModuleKind.ESNext);
      expect(enabledProgram.getModeForUsageLocation(cjsFile, cjsFile.getImportDeclarations()[0].getModuleSpecifier())).to.equal(ModuleKind.CommonJS);

      // referenced project with NodeNext options queried from a referencing project using CommonJS/Node10
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/lib/tsconfig.json",
        JSON.stringify({
          compilerOptions: {
            composite: true,
            declaration: true,
            outDir: "dist",
            module: "nodenext",
            moduleResolution: "nodenext",
          },
        }),
      );
      fileSystem.writeFileSync("/lib/index.mts", `export const value = 1;\n`);
      fileSystem.writeFileSync("/lib/dist/index.d.mts", `import {} from "dep";\nexport declare const value: number;\n`);
      fileSystem.writeFileSync(
        "/app/tsconfig.json",
        JSON.stringify({
          compilerOptions: {
            module: "commonjs",
            moduleResolution: "bundler",
            resolvePackageJsonExports: false,
            resolvePackageJsonImports: false,
            outDir: "dist",
          },
          references: [{ path: "../lib" }],
        }),
      );
      fileSystem.writeFileSync("/app/index.ts", `import type { value } from "../lib/dist/index.mjs";\nexport type V = typeof value;\n`);

      const refProject = new Project({ fileSystem, tsConfigFilePath: "/app/tsconfig.json" });
      const refProgram = refProject.getProgram();
      const appFile = refProject.getSourceFileOrThrow("/app/index.ts");
      const libDts = refProgram.getSourceFiles().find(f => f.getFilePath() === "/lib/dist/index.d.mts")!;
      expect(libDts).to.not.be.undefined;
      expect(refProgram.getModeForUsageLocation(appFile, appFile.getImportDeclarations()[0].getModuleSpecifier())).to.be.undefined;
      expect(refProgram.getModeForUsageLocation(libDts, libDts.getImportDeclarations()[0].getModuleSpecifier())).to.equal(ModuleKind.ESNext);
    });

    it("should throw after the program is disposed", () => {
      const { project, sourceFile } = getInfoFromText(`import {} from "mod";`);
      const literal = sourceFile.getImportDeclarations()[0].getModuleSpecifier();
      const program = project.getProgram();
      project.dispose();
      expect(() => program.getModeForUsageLocation(sourceFile, literal)).to.throw(errors.InvalidOperationError);
    });
  });
});

function createCancellationToken(cancelled: boolean): ts.CancellationToken {
  return {
    isCancellationRequested: () => cancelled,
    throwIfCancellationRequested() {
      if (cancelled)
        throw new ts.OperationCanceledException();
    },
  };
}
