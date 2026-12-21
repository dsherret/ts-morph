import { errors, InMemoryFileSystemHost, ModuleKind, ModuleResolutionKind, nameof, ScriptTarget, ts } from "@ts-morph/common";
import { expect } from "chai";
import { readdirSync, readFileSync } from "fs";
import * as path from "path";
import { fileURLToPath } from "url";
import { Program } from "../../../compiler";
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
