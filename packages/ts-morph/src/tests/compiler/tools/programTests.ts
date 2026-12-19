import { errors, ModuleKind, ModuleResolutionKind, nameof, ts } from "@ts-morph/common";
import { expect } from "chai";
import { Program } from "../../../compiler";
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
