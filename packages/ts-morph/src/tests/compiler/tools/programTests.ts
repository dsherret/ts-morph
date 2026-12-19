import { errors, getLibFiles, InMemoryFileSystemHost, ModuleKind, ModuleResolutionKind, nameof, RealFileSystemHost, ScriptTarget, ts } from "@ts-morph/common";
import { expect } from "chai";
import * as path from "path";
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

    it("should pass the cancellation token to the compiler program", () => {
      const { project } = getInfoFromText("const t: string;", { includeLibDts: true });
      const program = project.getProgram();
      const token = createCancellationToken(false);
      let receivedToken: ts.CancellationToken | undefined;
      const original = program.compilerObject.getGlobalDiagnostics;
      program.compilerObject.getGlobalDiagnostics = cancellationToken => {
        receivedToken = cancellationToken;
        return original.call(program.compilerObject, cancellationToken);
      };
      program.getGlobalDiagnostics(token);
      expect(receivedToken).to.equal(token);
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

    it("should pass the cancellation token to the compiler program", () => {
      const { project } = getInfoFromText("const t: string = '';", { includeLibDts: true });
      const program = project.getProgram();
      const token = createCancellationToken(false);
      let receivedToken: ts.CancellationToken | undefined;
      const original = program.compilerObject.getOptionsDiagnostics;
      program.compilerObject.getOptionsDiagnostics = cancellationToken => {
        receivedToken = cancellationToken;
        return original.call(program.compilerObject, cancellationToken);
      };
      program.getOptionsDiagnostics(token);
      expect(receivedToken).to.equal(token);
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
  });

  describe(nameof<Program>("isSourceFileDefaultLibrary"), () => {
    it("should not be for a normal user source file", () => {
      const { project, sourceFile } = getInfoFromText("const x = 1;", { includeLibDts: true });
      expect(project.getProgram().isSourceFileDefaultLibrary(sourceFile)).to.be.false;
    });

    it("should be for virtual default library files", () => {
      const { program, sourceFile, libSourceFile } = virtualLibSetup();
      expect(libSourceFile.getFilePath()).to.equal("/node_modules/typescript/lib/lib.es5.d.ts");
      expect(program.isSourceFileDefaultLibrary(libSourceFile)).to.be.true;
      expect(program.isSourceFileFromExternalLibrary(libSourceFile)).to.be.false;
      expect(program.isSourceFileDefaultLibrary(sourceFile)).to.be.false;

      const es5Project = new Project({ useInMemoryFileSystem: true, compilerOptions: { target: ScriptTarget.ES5 } });
      const es5SourceFile = es5Project.createSourceFile("file.ts", "const t: String = '';");
      const es5Program = es5Project.getProgram();
      es5Program.compilerObject;
      const libDts = es5Project.getSourceFileOrThrow("/node_modules/typescript/lib/lib.d.ts");
      const libEs5Dts = es5Project.getSourceFileOrThrow("/node_modules/typescript/lib/lib.es5.d.ts");
      expect(es5Program.isSourceFileDefaultLibrary(libDts)).to.be.true;
      expect(es5Program.isSourceFileDefaultLibrary(libEs5Dts)).to.be.true;
      expect(es5Program.isSourceFileDefaultLibrary(es5SourceFile)).to.be.false;
    });

    it("should be for default library files loaded from a custom libFolderPath", () => {
      const fileSystem = new InMemoryFileSystemHost();
      for (const file of getLibFiles())
        fileSystem.writeFileSync(`/other/${file.fileName}`, file.text);
      const project = new Project({ fileSystem, libFolderPath: "/other" });
      const sourceFile = project.createSourceFile("/test.ts", "const t: String = '';");
      const libSourceFile = sourceFile.getVariableDeclarationOrThrow("t").getType().getSymbolOrThrow().getDeclarations()[0].getSourceFile();
      expect(libSourceFile.getFilePath()).to.equal("/other/lib.es5.d.ts");
      expect(project.getProgram().isSourceFileDefaultLibrary(libSourceFile)).to.be.true;
      expect(project.getProgram().isSourceFileDefaultLibrary(sourceFile)).to.be.false;
    });

    it("should be for default library files loaded from real node_modules/typescript/lib", () => {
      const realFs = new RealFileSystemHost();
      // @ts-ignore
      const baseDir: string = import.meta.dirname;
      const realLibFolderPath = [
        path.resolve(baseDir, "../../../../../../node_modules/typescript/lib"),
        path.resolve(baseDir, "../../../../../common/node_modules/typescript/lib"),
      ].find(dir => realFs.directoryExistsSync(dir))!;
      const project = new Project({ libFolderPath: realLibFolderPath });
      const sourceFile = project.createSourceFile("virtual-test.ts", "const t: String = '';");
      const libSourceFile = sourceFile.getVariableDeclarationOrThrow("t").getType().getSymbolOrThrow().getDeclarations()[0].getSourceFile();
      expect(libSourceFile.getFilePath().endsWith("/node_modules/typescript/lib/lib.es5.d.ts")).to.be.true;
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
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { noLib: true } });
      const libSourceFile = project.addSourceFileAtPath("/node_modules/typescript/lib/lib.es5.d.ts");
      expect(project.getProgram().isSourceFileDefaultLibrary(libSourceFile)).to.be.false;
    });

    it("should respect compilerOptions.lib and triple-slash lib references", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { lib: ["lib.es5.d.ts"] } });
      const sourceFile = project.createSourceFile("file.ts", "/// <reference lib=\"dom\" />\nconst w: Window = null!;");
      const domLib = sourceFile.getVariableDeclarationOrThrow("w").getType().getSymbolOrThrow().getDeclarations()[0].getSourceFile();
      const es5Lib = project.getSourceFileOrThrow("/node_modules/typescript/lib/lib.es5.d.ts");
      expect(project.getProgram().isSourceFileDefaultLibrary(es5Lib)).to.be.true;
      expect(project.getProgram().isSourceFileDefaultLibrary(domLib)).to.be.true;

      sourceFile.replaceWithText("const x = 1;");
      expect(project.getProgram().isSourceFileDefaultLibrary(es5Lib)).to.be.true;
      expect(project.getProgram().isSourceFileDefaultLibrary(domLib)).to.be.false;
    });

    it("should be when skipLoadingLibFiles is true and a custom file exists at the default lib path", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        skipLoadingLibFiles: true,
        compilerOptions: { target: ScriptTarget.ES5 },
      });
      const customLib = project.createSourceFile("/node_modules/typescript/lib/lib.d.ts", "interface CustomGlobal {}");
      const sourceFile = project.createSourceFile("/file.ts", "const x: CustomGlobal = {};");
      expect(project.getProgram().isSourceFileDefaultLibrary(customLib)).to.be.true;
      expect(project.getProgram().isSourceFileDefaultLibrary(sourceFile)).to.be.false;
    });

    it("should be after manipulating the default library file", () => {
      const { program, libSourceFile } = virtualLibSetup();
      libSourceFile.addStatements("declare const customGlobal: number;");
      expect(program.isSourceFileDefaultLibrary(libSourceFile)).to.be.true;
    });

    it("should be after manipulating another source file in the project", () => {
      const { program, sourceFile, libSourceFile } = virtualLibSetup();
      sourceFile.addStatements("const y = 1;");
      expect(program.isSourceFileDefaultLibrary(libSourceFile)).to.be.true;
    });

    it("should be when adding a default library file directly before the program is created", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const libSourceFile = project.addSourceFileAtPath("/node_modules/typescript/lib/lib.es5.d.ts");
      expect(project.getProgram()._isCompilerProgramCreated()).to.be.false;
      expect(project.getProgram().isSourceFileDefaultLibrary(libSourceFile)).to.be.true;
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
      expect(program._isCompilerProgramCreated()).to.be.false;
      expect(program.getEmitModuleResolutionKind()).to.equal(ModuleResolutionKind.Bundler);
      expect(program._isCompilerProgramCreated()).to.be.false;
    });

    it("should throw after the program is disposed", () => {
      const { project } = getInfoFromText("");
      const program = project.getProgram();
      project.dispose();
      expect(() => program.getEmitModuleResolutionKind()).to.throw(errors.InvalidOperationError);
    });
  });

  describe("allowJs error message", () => {
    function expectedAllowJsMessage(filePath: string) {
      return `Could not find source file '${filePath}' in the TypeScript program because it is a JavaScript file `
        + `and the 'allowJs' compiler option is not enabled. `
        + `Did you mean to set \`compilerOptions: { allowJs: true }\`?`;
    }

    it("should throw a helpful allowJs error for JS files in diagnostics and emit methods when allowJs is not enabled", async () => {
      for (const ext of [".js", ".jsx", ".mjs", ".cjs"]) {
        const filePath = `/foo${ext}`;
        const project = new Project({ useInMemoryFileSystem: true });
        const sourceFile = project.createSourceFile(filePath, "const x = 1;");
        const program = project.getProgram();
        const expectedMessage = expectedAllowJsMessage(filePath);

        expect(() => sourceFile.getPreEmitDiagnostics()).to.throw(errors.InvalidOperationError, expectedMessage);
        expect(() => program.getSemanticDiagnostics(sourceFile)).to.throw(errors.InvalidOperationError, expectedMessage);
        expect(() => program.getDeclarationDiagnostics(sourceFile)).to.throw(errors.InvalidOperationError, expectedMessage);
        expect(() => sourceFile.emitSync()).to.throw(errors.InvalidOperationError, expectedMessage);
        expect(() => program.emitToMemory({ targetSourceFile: sourceFile })).to.throw(errors.InvalidOperationError, expectedMessage);

        let asyncError: unknown;
        try {
          await sourceFile.emit();
        } catch (err) {
          asyncError = err;
        }
        expect(asyncError).to.be.instanceOf(errors.InvalidOperationError);
        expect((asyncError as Error).message).to.equal(expectedMessage);
      }
    });

    it("should succeed for JS files in diagnostics and emit methods when allowJs or checkJs is enabled", async () => {
      for (const compilerOptions of [{ allowJs: true, outDir: "/dist" }, { checkJs: true, outDir: "/dist" }]) {
        const project = new Project({ useInMemoryFileSystem: true, compilerOptions });
        const sourceFile = project.createSourceFile("/src/foo.js", "export const x = 1;");
        const program = project.getProgram();

        expect(sourceFile.getPreEmitDiagnostics()).to.deep.equal([]);
        expect(program.getSemanticDiagnostics(sourceFile)).to.deep.equal([]);
        expect(program.getDeclarationDiagnostics(sourceFile)).to.deep.equal([]);
        expect(program.emitToMemory({ targetSourceFile: sourceFile }).getFiles().map(f => f.filePath)).to.deep.equal(["/dist/foo.js"]);
        expect((await sourceFile.emit()).getEmitSkipped()).to.be.false;
      }
    });

    it("should still return TS6504 from project.getPreEmitDiagnostics() without throwing", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("/foo.js", "const x = 1;");
      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.include(6504);
    });

    it("should preserve OperationCanceledException and user callback errors on JS files", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { outDir: "/dist" } });
      const sourceFile = project.createSourceFile("/src/foo.js", "1 + 2;");
      const cancelSourceFile = project.createSourceFile("/src/bar.js", "(() => 1)();");
      const program = project.getProgram();

      expect(() => program.getSemanticDiagnostics(undefined, createCancellationToken(true))).to.throw(ts.OperationCanceledException);
      expect(() => program.getSemanticDiagnostics(cancelSourceFile, createCancellationToken(true))).to.throw(ts.OperationCanceledException);
      expect(() =>
        program.emitSync({
          targetSourceFile: sourceFile,
          writeFile: () => {
            throw new TypeError("custom write failure");
          },
        })
      ).to.throw(TypeError, "custom write failure");
      expect(() =>
        program.emitSync({
          targetSourceFile: sourceFile,
          customTransformers: {
            before: [
              () => () => {
                throw new TypeError("custom transformer failure");
              },
            ],
          },
        })
      ).to.throw(TypeError, "custom transformer failure");
      expect(() =>
        program.emitSync({
          targetSourceFile: sourceFile,
          customTransformers: {
            after: [
              () => ({
                transformSourceFile: () => {
                  throw new TypeError("custom object transformer failure");
                },
                transformBundle: bundle => bundle,
              }),
            ],
          },
        })
      ).to.throw(TypeError, "custom object transformer failure");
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
