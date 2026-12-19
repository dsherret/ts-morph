import { errors, nameof, ScriptKind, ScriptTarget, SyntaxKind, ts } from "@ts-morph/common";
import { expect } from "chai";
import { EmitOutput, FileTextChanges, LanguageService, SourceFile, TextChange, TextSpan } from "../../../compiler";
import { Project } from "../../../Project";
import { getInfoFromText } from "../testHelpers";

describe("LanguageService", () => {
  describe(nameof<LanguageService>("getEmitOutput"), () => {
    it("should get the emit output", () => {
      function doTest(sourceFileOrFilePath: string | SourceFile) {
        const output = sourceFile._context.languageService.getEmitOutput(sourceFileOrFilePath);
        checkOutput(output, {
          emitSkipped: false,
          outputFiles: [{
            fileName: "/" + sourceFile.getBaseName().replace(".ts", ".js"),
            text: "\"use strict\";\nvar t = 5;\n",
            writeByteOrderMark: false,
          }],
        });
      }

      const { sourceFile } = getInfoFromText("const t = 5;", { compilerOptions: { target: ScriptTarget.ES5 } });

      doTest(sourceFile);
      doTest(sourceFile.getFilePath());
    });

    it("should get the emit output when specifying a source file", () => {
      const { sourceFile, project } = getInfoFromText("const t = 5;", { compilerOptions: { target: ScriptTarget.ES5 } });
      const output = sourceFile._context.languageService.getEmitOutput(sourceFile);
      checkOutput(output, {
        emitSkipped: false,
        outputFiles: [{
          fileName: "/" + sourceFile.getBaseName().replace(".ts", ".js"),
          text: "\"use strict\";\nvar t = 5;\n",
          writeByteOrderMark: false,
        }],
      });
    });

    it("should only emit the declaration file when specified", () => {
      const { sourceFile, project } = getInfoFromText("const t = 5;", { compilerOptions: { declaration: true } });
      const output = sourceFile._context.languageService.getEmitOutput(sourceFile.getFilePath(), true);
      checkOutput(output, {
        emitSkipped: false,
        outputFiles: [{
          fileName: "/" + sourceFile.getBaseName().replace(".ts", ".d.ts"),
          text: "declare const t = 5;\n",
          writeByteOrderMark: false,
        }],
      });
    });

    it("should force emitting the declaration file when declaration is false", () => {
      function doTest(sourceFileOrFilePath: string | SourceFile) {
        const languageService = sourceFile._context.languageService;
        const jsFileName = "/" + sourceFile.getBaseName().replace(".ts", ".js");
        const dtsFileName = "/" + sourceFile.getBaseName().replace(".ts", ".d.ts");

        checkOutput(languageService.getEmitOutput(sourceFileOrFilePath, true), {
          emitSkipped: true,
          outputFiles: [],
        });

        checkOutput(languageService.getEmitOutput(sourceFileOrFilePath, true, false), {
          emitSkipped: true,
          outputFiles: [],
        });

        checkOutput(languageService.getEmitOutput(sourceFileOrFilePath, true, true), {
          emitSkipped: false,
          outputFiles: [{
            fileName: dtsFileName,
            text: "declare const t = 5;\n",
            writeByteOrderMark: false,
          }],
        });

        checkOutput(languageService.getEmitOutput(sourceFileOrFilePath, false, true), {
          emitSkipped: false,
          outputFiles: [{
            fileName: jsFileName,
            text: "\"use strict\";\nvar t = 5;\n",
            writeByteOrderMark: false,
          }, {
            fileName: dtsFileName,
            text: "declare const t = 5;\n",
            writeByteOrderMark: false,
          }],
        });
      }

      const { sourceFile } = getInfoFromText("const t = 5;", { compilerOptions: { target: ScriptTarget.ES5, declaration: false } });

      doTest(sourceFile);
      doTest(sourceFile.getFilePath());
    });

    it("should force emitting the declaration file when noEmit is true", () => {
      function doTest(sourceFileOrFilePath: string | SourceFile) {
        const languageService = sourceFile._context.languageService;
        const dtsFileName = "/" + sourceFile.getBaseName().replace(".ts", ".d.ts");

        checkOutput(languageService.getEmitOutput(sourceFileOrFilePath, true), {
          emitSkipped: true,
          outputFiles: [],
        });

        checkOutput(languageService.getEmitOutput(sourceFileOrFilePath, true, false), {
          emitSkipped: true,
          outputFiles: [],
        });

        checkOutput(languageService.getEmitOutput(sourceFileOrFilePath, true, true), {
          emitSkipped: true,
          outputFiles: [{
            fileName: dtsFileName,
            text: "declare const t = 5;\n",
            writeByteOrderMark: false,
          }],
        });
      }

      const { sourceFile } = getInfoFromText("const t = 5;", { compilerOptions: { noEmit: true } });

      doTest(sourceFile);
      doTest(sourceFile.getFilePath());
    });

    it("should throw when the specified file does not exist", () => {
      const { project } = getInfoFromText("");
      expect(() => project.getLanguageService().getEmitOutput("nonExistentFile.ts")).to.throw(errors.FileNotFoundError);
    });
  });

  describe(nameof<LanguageService>("organizeImports"), () => {
    it("should remove imports that don't exist", () => {
      const { sourceFile, project } = getInfoFromText("import * as bravo from 'bravo';\nimport * as alpha from 'alpha';", { filePath: "/file.ts" });
      const results = project.getLanguageService().organizeImports(sourceFile);
      expect(results.length).to.equal(1);
      checkFileTextChanges(results[0], {
        fileName: "/file.ts",
        textChanges: [{
          newText: "",
          span: { start: 0, length: 32 },
        }, {
          newText: "",
          span: { start: 32, length: 31 },
        }],
      });
    });

    it("should organize imports when they're used", () => {
      const { project } = getInfoFromText("export default class MyClass {}", { filePath: "/MyClass.ts" });
      project.createSourceFile("/MyInterface.ts", "export default interface MyInterface {}");
      project.createSourceFile("/UnusedInterface.ts", "export default interface Identifier {}");
      const sourceFile = project.createSourceFile(
        "/main.ts",
        "import MyInterface from './MyInterface';\nimport MyClass from './MyClass';\n"
          + "import UnusedInterface from './UnusedInterface';\n"
          + "const myVar: MyInterface = new MyClass();",
      );
      const results = project.getLanguageService().organizeImports(sourceFile.getFilePath());
      expect(results.length).to.equal(1);
      checkFileTextChanges(results[0], {
        fileName: "/main.ts",
        textChanges: [{
          newText: "import MyClass from './MyClass';\nimport MyInterface from './MyInterface';\n",
          span: { start: 0, length: 41 },
        }, {
          newText: "",
          span: { start: 41, length: 33 },
        }, {
          newText: "",
          span: { start: 74, length: 49 },
        }],
      });
    });
  });

  describe(nameof<LanguageService>("getEditsForRefactor"), () => {
    it("should get edits for known refactor 'Move to a new file'", () => {
      const { sourceFile, project } = getInfoFromText("export class A {}\nfunction f() { return new A(); }", { filePath: "/file.ts" });
      const nameNode = sourceFile.getClassOrThrow("A").getNameNodeOrThrow();
      const results = project.getLanguageService().getEditsForRefactor(sourceFile, {}, nameNode, "Move to a new file", "Move to a new file", {});
      expect(results!.getEdits()).to.lengthOf(2);
      expect(results!.getRenameFilePath()).to.be.undefined;
      expect(results!.getRenameLocation()).to.be.undefined;

      const edit1 = results!.getEdits().find(edit => edit.getFilePath() === sourceFile.getFilePath());
      const edit2 = results!.getEdits().find(edit => edit.getFilePath() === "/A.ts");

      expect(results!.getEdits()[0].isNewFile()).to.be.false;
      expect(results!.getEdits()[1].isNewFile()).to.be.true;

      checkFileTextChanges(edit1!, {
        fileName: "/file.ts",
        textChanges: [{
          newText: "import { A } from \"./A\";\n\n",
          span: { start: 0, length: 0 },
        }, {
          newText: "",
          span: { start: 0, length: 18 },
        }],
      });

      checkFileTextChanges(edit2!, {
        fileName: "/A.ts",
        textChanges: [{
          newText: "export class A { }\n",
          span: { start: 0, length: 0 },
        }],
      });
    });

    it("should return undefined if given refactor doesn't exists", () => {
      const { project, sourceFile } = getInfoFromText("const moment = require('moment'); moment(); ");
      expect(project.getLanguageService().getEditsForRefactor(sourceFile, {}, 1, "Non Existent Refactor", "Non Existent Refactor Action", {}))
        .to.be.undefined;
    });

    it("should throw for a file that doesn't exist", () => {
      const { project } = getInfoFromText("const moment = require('moment'); moment(); ");
      expect(() => project.getLanguageService().getEditsForRefactor("nonExistent.ts", {}, 1, "Move to a new file", "Move to a new file", {}))
        .to.throw(errors.FileNotFoundError);
    });
  });

  describe(nameof<LanguageService>("getCombinedCodeFix"), () => {
    it("should get the combined code fixes", () => {
      const { sourceFile, project } = getInfoFromText("export class T extends Node {}", { filePath: "/file.ts" });
      const languageService = project.getLanguageService();
      project.createSourceFile("/Node.ts", "export class Node { prop: string; }");
      const result = languageService.getCombinedCodeFix(sourceFile, "fixMissingImport");

      expect(result.getChanges().map(c => ({ filePath: c.getFilePath(), changes: c.getTextChanges().map(t => t.compilerObject) }))).to.deep.equal([{
        filePath: "/file.ts",
        changes: [{
          newText: `import { Node } from "./Node";\n\n`,
          span: {
            length: 0,
            start: 0,
          },
        }],
      }]);
    });
  });

  describe(nameof<LanguageService>("getCodeFixesAtPosition"), () => {
    it("should get code fixes at position for known code fixes convertToEsModule (error code 80001)", () => {
      const { sourceFile, project } = getInfoFromText("const moment = require('moment'); moment(); ", { filePath: "/file.ts" });
      const variableDeclaration = sourceFile.getVariableDeclarationOrThrow("moment");
      const results = project.getLanguageService().getCodeFixesAtPosition(
        sourceFile,
        variableDeclaration.getStart(),
        variableDeclaration.getEnd(),
        [80001],
      );

      expect(results).to.lengthOf(1);
      expect(results[0]!.getFixName()).to.equal("convertToEsModule");
      expect(results[0]!.getDescription()).to.equal("Convert to ES module");

      expect(results[0]!.getFixId()).to.be.undefined;
      expect(results[0]!.getFixAllDescription()).to.be.undefined;

      checkFileTextChanges(results[0]!.getChanges()[0], {
        fileName: "/file.ts",
        textChanges: [{
          newText: "import moment from 'moment';",
          span: { start: 0, length: 33 },
        }],
      });
    });

    it("should throw for a file that doesn't exist", () => {
      const { project } = getInfoFromText("const moment = require('moment'); moment(); ");
      expect(() => project.getLanguageService().getCodeFixesAtPosition("nonExistent.ts", 0, 1, [80001], {}, {})).to.throw(errors.FileNotFoundError);
    });
  });

  describe(nameof<LanguageService>("getIdentationAtPosition"), () => {
    it("should return the right indentation after a local export declaration", () => {
      const { sourceFile, project } = getInfoFromText("export type { T };\nclass A {}\n", { filePath: "/file.ts" });
      const pos = sourceFile.getClassOrThrow("A").getStart();
      expect(project.getLanguageService().getIdentationAtPosition(sourceFile, pos)).to.equal(0);
      expect(project.getLanguageService().getIdentationAtPosition("/file.ts", pos)).to.equal(0);
      expect(project.getLanguageService().getIdentationAtPosition(sourceFile, pos, { baseIndentSize: 2 })).to.equal(2);
      expect(project.getLanguageService().getIdentationAtPosition(sourceFile, pos, { indentStyle: ts.IndentStyle.None })).to.equal(0);
    });

    it("should respect IndentStyle.Block after a local export declaration", () => {
      const { sourceFile, project } = getInfoFromText("export type { T };\n    class A {}\n");
      const pos = sourceFile.getClassOrThrow("A").getStart();
      expect(project.getLanguageService().getIdentationAtPosition(sourceFile, pos, { indentStyle: ts.IndentStyle.Block })).to.equal(4);
    });

    it("should delegate positions inside a multi-line comment after a local export declaration", () => {
      const code = "namespace N {\n    export { T };\n    /*\n     * comment\n     */\n    class A {}\n}";
      const { sourceFile, project } = getInfoFromText(code);
      const ls = project.getLanguageService();
      expect(ls.getIdentationAtPosition(sourceFile, code.indexOf("/*"))).to.equal(4);
      expect(ls.getIdentationAtPosition(sourceFile, code.indexOf("* comment"))).to.equal(4);
      expect(ls.getIdentationAtPosition(sourceFile, code.indexOf("class A"))).to.equal(4);
    });

    it("should handle block statements and closing braces inside a namespace after a local export declaration", () => {
      const code = "namespace N {\n    export { T };\n    {\n        const x = 1;\n    }\n}";
      const { sourceFile, project } = getInfoFromText(code);
      const ls = project.getLanguageService();
      expect(ls.getIdentationAtPosition(sourceFile, code.indexOf("{\n        const"))).to.equal(0);
      expect(ls.getIdentationAtPosition(sourceFile, code.lastIndexOf("}"))).to.equal(0);
    });
  });

  describe(nameof<LanguageService>("getSuggestionDiagnostics"), () => {
    it("should return default suggestion diagnostics for file", () => {
      const { sourceFile, project } = getInfoFromText("const moment = require('moment'); moment(); ");
      const diagnostics = project.getLanguageService().getSuggestionDiagnostics(sourceFile);
      expect(diagnostics).to.lengthOf(1);
      expect(diagnostics[0].getCode()).to.equal(80005);
      expect(diagnostics[0].getMessageText()).to.equal("'require' call may be converted to an import.");
      expect(diagnostics[0].getStart()).to.equal(15);
      expect(diagnostics[0].getLength()).to.equal(17);
    });

    it("should throw for a file that doesn't exist", () => {
      const { project } = getInfoFromText("const moment = require('moment'); moment(); ");
      expect(() => project.getLanguageService().getSuggestionDiagnostics("someFile.ts")).to.throw(errors.FileNotFoundError);
    });
  });

  describe(nameof<LanguageService>("getFormattedDocumentText"), () => {
    it("should not duplicate a trailing newline when converting LF to CRLF with ensureNewLineAtEndOfFile", () => {
      const { project, sourceFile } = getInfoFromText("const a = 1;\nconst b = 2;\n");
      const result = project.getLanguageService().getFormattedDocumentText(sourceFile.getFilePath(), {
        newLineCharacter: "\r\n",
        ensureNewLineAtEndOfFile: true,
      });
      expect(result).to.equal("const a = 1;\r\nconst b = 2;\r\n");
    });

    it("should add a trailing CRLF when missing and ensureNewLineAtEndOfFile is true", () => {
      const { project, sourceFile } = getInfoFromText("const a = 1;\nconst b = 2;");
      const result = project.getLanguageService().getFormattedDocumentText(sourceFile.getFilePath(), {
        newLineCharacter: "\r\n",
        ensureNewLineAtEndOfFile: true,
      });
      expect(result).to.equal("const a = 1;\r\nconst b = 2;\r\n");
    });

    it("should normalize CRLF to LF without duplicating the trailing newline", () => {
      const { project, sourceFile } = getInfoFromText("const a = 1;\r\nconst b = 2;\r\n");
      const result = project.getLanguageService().getFormattedDocumentText(sourceFile.getFilePath(), {
        newLineCharacter: "\n",
        ensureNewLineAtEndOfFile: true,
      });
      expect(result).to.equal("const a = 1;\nconst b = 2;\n");
    });
  });

  describe(nameof<LanguageService>("findReferencesAsNodes"), () => {
    it("should find referencing nodes across multiple files without tracking pre-modification spans", () => {
      const { project, sourceFile } = getInfoFromText("export function myFunc() {}\nconst a = myFunc();", { filePath: "/a.ts" });
      const otherFile = project.createSourceFile("/b.ts", "import { myFunc } from './a';\nconst b = myFunc();\nconst c = myFunc();");

      let cacheAccessCount = 0;
      for (const file of [sourceFile, otherFile]) {
        const original = file._getPreModificationSpanCache.bind(file);
        file._getPreModificationSpanCache = () => {
          cacheAccessCount++;
          return original();
        };
      }

      const nodes = project.getLanguageService().findReferencesAsNodes(sourceFile.getFunctionOrThrow("myFunc").getNameNodeOrThrow());
      expect(nodes.map(n => `${n.getSourceFile().getBaseName()}:${n.getParentOrThrow().getText()}`)).to.deep.equal([
        "a.ts:myFunc()",
        "b.ts:myFunc",
        "b.ts:myFunc()",
        "b.ts:myFunc()",
      ]);
      expect(cacheAccessCount).to.equal(0);
    });

    it("should include alias references when finding references on an imported binding", () => {
      const { project } = getInfoFromText("export const value = 1;", { filePath: "/def.ts" });
      const consumerFile = project.createSourceFile("/consumer.ts", "import { value } from './def';\nconst x = value;");
      const importIdent = consumerFile.getImportDeclarations()[0].getNamedImports()[0].getNameNode();

      const nodes = project.getLanguageService().findReferencesAsNodes(importIdent);
      expect(nodes.map(n => `${n.getSourceFile().getBaseName()}:${n.getStart()}`)).to.deep.equal([
        "consumer.ts:9",
        "consumer.ts:41",
        "def.ts:13",
      ]);
    });
  });

  describe(nameof<LanguageService>("dispose"), () => {
    it("should dispose the underlying compiler language service once and be idempotent", () => {
      const { project } = getInfoFromText("export const x = 1;");
      const languageService = project.getLanguageService();
      const compilerObject = languageService.compilerObject;
      const originalDispose = compilerObject.dispose.bind(compilerObject);
      let disposeCount = 0;
      compilerObject.dispose = () => {
        disposeCount++;
        return originalDispose();
      };

      languageService.dispose();
      expect(disposeCount).to.equal(1);

      languageService.dispose();
      expect(disposeCount).to.equal(1);
    });

    it("should throw when accessing compiler tools after disposal", () => {
      const { project } = getInfoFromText("export const x = 1;");
      const languageService = project.getLanguageService();
      project.getPreEmitDiagnostics();
      languageService.dispose();

      expect(() => languageService.compilerObject).to.throw(errors.InvalidOperationError);
      expect(() => languageService.getProgram().compilerObject).to.throw(errors.InvalidOperationError);
      expect(() => project.getTypeChecker().compilerObject).to.throw(errors.InvalidOperationError);
    });

    it("should not throw or recreate the compiler program when source files change after standalone disposal", () => {
      const { project, sourceFile } = getInfoFromText("export const x = 1;");
      const languageService = project.getLanguageService();
      const program = languageService.getProgram();
      project.getPreEmitDiagnostics();
      expect(program._isCompilerProgramCreated()).to.be.true;

      languageService.dispose();
      expect(program._isCompilerProgramCreated()).to.be.false;

      expect(() => {
        const added = project.createSourceFile("added.ts", "export const y = 2;");
        sourceFile.replaceText([0, sourceFile.getEnd()], "export const x = 2;");
        project.removeSourceFile(added);
      }).to.not.throw();

      expect(program._isCompilerProgramCreated()).to.be.false;
      expect(() => program.compilerObject).to.throw(errors.InvalidOperationError);
    });

    it("should dispose via Symbol.dispose", () => {
      const { project } = getInfoFromText("export const x = 1;");
      const languageService = project.getLanguageService();
      const compilerObject = languageService.compilerObject;
      const originalDispose = compilerObject.dispose.bind(compilerObject);
      let disposeCount = 0;
      compilerObject.dispose = () => {
        disposeCount++;
        return originalDispose();
      };

      languageService[Symbol.dispose]();
      expect(disposeCount).to.equal(1);
      expect(() => languageService.compilerObject).to.throw(errors.InvalidOperationError);
    });
  });

  describe("allowJs error message", () => {
    function expectedAllowJsMessage(filePath: string) {
      return `Could not find source file '${filePath}' in the TypeScript program because it is a JavaScript file `
        + `and the 'allowJs' compiler option is not enabled. `
        + `Did you mean to set \`compilerOptions: { allowJs: true }\`?`;
    }

    for (const ext of [".js", ".jsx", ".mjs", ".cjs"]) {
      it(`should throw a helpful allowJs error for ${ext} files when allowJs is not enabled`, () => {
        const filePath = `/foo${ext}`;
        const project = new Project({ useInMemoryFileSystem: true });
        const sourceFile = project.createSourceFile(filePath, "const x = 1;\nconsole.log(x);\n");
        const identifier = sourceFile.getVariableDeclarationOrThrow("x").getNameNode().asKindOrThrow(SyntaxKind.Identifier);
        const languageService = project.getLanguageService();
        const expectedMessage = expectedAllowJsMessage(filePath);

        expect(() => identifier.getDefinitionNodes()).to.throw(errors.InvalidOperationError, expectedMessage);
        expect(() => identifier.getDefinitions()).to.throw(errors.InvalidOperationError, expectedMessage);
        expect(() => languageService.getDefinitionsAtPosition(sourceFile, identifier.getStart())).to.throw(errors.InvalidOperationError, expectedMessage);
        expect(() => identifier.getImplementations()).to.throw(errors.InvalidOperationError, expectedMessage);
        expect(() => languageService.getImplementationsAtPosition(sourceFile, identifier.getStart())).to.throw(errors.InvalidOperationError, expectedMessage);
        expect(() => identifier.findReferences()).to.throw(errors.InvalidOperationError, expectedMessage);
        expect(() => identifier.findReferencesAsNodes()).to.throw(errors.InvalidOperationError, expectedMessage);
        expect(() => languageService.findReferencesAtPosition(sourceFile, identifier.getStart())).to.throw(errors.InvalidOperationError, expectedMessage);
        expect(() => identifier.rename("y")).to.throw(errors.InvalidOperationError, expectedMessage);
        expect(() => languageService.findRenameLocations(identifier)).to.throw(errors.InvalidOperationError, expectedMessage);
        expect(() => languageService.getSuggestionDiagnostics(sourceFile)).to.throw(errors.InvalidOperationError, expectedMessage);
        expect(() => languageService.getSuggestionDiagnostics(filePath)).to.throw(errors.InvalidOperationError, expectedMessage);
        expect(() => sourceFile.organizeImports()).to.throw(errors.InvalidOperationError, expectedMessage);
        expect(() => languageService.organizeImports(filePath)).to.throw(errors.InvalidOperationError, expectedMessage);
        expect(() => languageService.getEditsForRefactor(sourceFile, {}, identifier, "Move to a new file", "Move to a new file"))
          .to.throw(errors.InvalidOperationError, expectedMessage);
        expect(() => sourceFile.fixMissingImports()).to.throw(errors.InvalidOperationError, expectedMessage);
        expect(() => sourceFile.fixUnusedIdentifiers()).to.throw(errors.InvalidOperationError, expectedMessage);
        expect(() => languageService.getCombinedCodeFix(filePath, "fixMissingImport")).to.throw(errors.InvalidOperationError, expectedMessage);
        expect(() => languageService.getCodeFixesAtPosition(sourceFile, 0, 5, [80001])).to.throw(errors.InvalidOperationError, expectedMessage);
      });

      it(`should succeed on ${ext} files when allowJs is true`, () => {
        const filePath = `/foo${ext}`;
        const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowJs: true } });
        const sourceFile = project.createSourceFile(filePath, "const x = 1;\nconsole.log(x);\n");
        const identifier = sourceFile.getVariableDeclarationOrThrow("x").getNameNode().asKindOrThrow(SyntaxKind.Identifier);
        const languageService = project.getLanguageService();

        expect(identifier.getDefinitionNodes()).to.have.lengthOf(1);
        expect(identifier.findReferences()).to.have.lengthOf(1);
        expect(identifier.findReferencesAsNodes()).to.have.lengthOf(1);
        expect(identifier.getImplementations()).to.be.an("array");
        expect(languageService.getSuggestionDiagnostics(sourceFile)).to.be.an("array");
        expect(languageService.organizeImports(sourceFile)).to.be.an("array");
        expect(languageService.getCombinedCodeFix(sourceFile, "fixMissingImport").getChanges()).to.be.an("array");
        expect(languageService.getCodeFixesAtPosition(sourceFile, 0, 5, [80001])).to.be.an("array");
        identifier.rename("y");
        expect(sourceFile.getFullText()).to.equal("const y = 1;\nconsole.log(y);\n");
      });
    }

    it("should succeed on JS files when checkJs is true", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { checkJs: true } });
      const sourceFile = project.createSourceFile("/foo.js", "const x = 1;\nconsole.log(x);\n");
      const identifier = sourceFile.getVariableDeclarationOrThrow("x").getNameNode().asKindOrThrow(SyntaxKind.Identifier);

      expect(identifier.getDefinitionNodes()).to.have.lengthOf(1);
      expect(identifier.findReferencesAsNodes()).to.have.lengthOf(1);
      expect(project.getLanguageService().organizeImports(sourceFile)).to.be.an("array");
    });

    it("should throw the allowJs error when checkJs is true and allowJs is explicitly false", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { checkJs: true, allowJs: false } });
      const sourceFile = project.createSourceFile("/foo.js", "const x = 1;");
      const identifier = sourceFile.getVariableDeclarationOrThrow("x").getNameNode().asKindOrThrow(SyntaxKind.Identifier);

      expect(() => identifier.getDefinitionNodes()).to.throw(errors.InvalidOperationError, expectedAllowJsMessage("/foo.js"));
    });

    it("should succeed on JS files when allowNonTsExtensions is true", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowNonTsExtensions: true } });
      const sourceFile = project.createSourceFile("/foo.js", "const x = 1;");
      const identifier = sourceFile.getVariableDeclarationOrThrow("x").getNameNode().asKindOrThrow(SyntaxKind.Identifier);

      expect(identifier.getDefinitionNodes()).to.have.lengthOf(1);
    });

    it("should skip emit output for JS files without allowJs and emit when allowJs and outDir are configured", () => {
      const projectWithoutAllowJs = new Project({ useInMemoryFileSystem: true, compilerOptions: { outDir: "/dist" } });
      const jsFileWithoutAllowJs = projectWithoutAllowJs.createSourceFile("/src/foo.js", "export const x = 1;");
      const skippedOutput = jsFileWithoutAllowJs.getEmitOutput();
      expect(skippedOutput.getEmitSkipped()).to.be.true;
      expect(skippedOutput.getOutputFiles()).to.have.lengthOf(0);

      const projectWithAllowJs = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowJs: true, outDir: "/dist" } });
      const jsFileWithAllowJs = projectWithAllowJs.createSourceFile("/src/foo.js", "export const x = 1;");
      const emitOutput = jsFileWithAllowJs.getEmitOutput();
      expect(emitOutput.getEmitSkipped()).to.be.false;
      expect(emitOutput.getOutputFiles().map(f => f.getFilePath())).to.deep.equal(["/dist/foo.js"]);
    });

    it("should preserve FileNotFoundError when a JS or TS file path does not exist in the project", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const languageService = project.getLanguageService();

      expect(() => languageService.organizeImports("/nonExistent.js")).to.throw(errors.FileNotFoundError);
      expect(() => languageService.getSuggestionDiagnostics("/nonExistent.js")).to.throw(errors.FileNotFoundError);
      expect(() => languageService.getCombinedCodeFix("/nonExistent.js", "fixMissingImport")).to.throw(errors.FileNotFoundError);
      expect(() => languageService.organizeImports("/nonExistent.ts")).to.throw(errors.FileNotFoundError);
    });

    it("should preserve normal errors for forgotten nodes, non-JS files, uppercase .JS, and files from another project", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const languageService = project.getLanguageService();

      const removedJs = project.createSourceFile("/removed.js", "const x = 1;");
      const removedIdent = removedJs.getVariableDeclarationOrThrow("x").getNameNode().asKindOrThrow(SyntaxKind.Identifier);
      project.removeSourceFile(removedJs);
      expect(() => removedIdent.getDefinitionNodes()).to.throw(errors.InvalidOperationError, /was removed or forgotten/);

      const removedTs = project.createSourceFile("/removed.ts", "const x = 1;");
      const removedTsIdent = removedTs.getVariableDeclarationOrThrow("x").getNameNode().asKindOrThrow(SyntaxKind.Identifier);
      project.removeSourceFile(removedTs);
      expect(() => removedTsIdent.getDefinitionNodes()).to.throw(errors.InvalidOperationError, /was removed or forgotten/);

      const mdFile = project.createSourceFile("/readme.md", "const x = 1;");
      expect(() => languageService.organizeImports(mdFile)).to.throw(Error, "Could not find source file: '/readme.md'.");
      expect(() => languageService.organizeImports(mdFile)).to.not.throw(/allowJs/);

      const upperJsFile = project.createSourceFile("/upper.JS", "const x = 1;");
      expect(() => languageService.organizeImports(upperJsFile)).to.throw(Error, "Could not find source file: '/upper.JS'.");
      expect(() => languageService.organizeImports(upperJsFile)).to.not.throw(/allowJs/);

      const otherProject = new Project({ useInMemoryFileSystem: true });
      const otherJsFile = otherProject.createSourceFile("/other.js", "const x = 1;");
      expect(() => languageService.getDefinitionsAtPosition(otherJsFile, 6)).to.throw(Error, "Could not find source file: '/other.js'.");
      expect(() => languageService.getDefinitionsAtPosition(otherJsFile, 6)).to.not.throw(/allowJs/);
    });

    it("should base allowJs error detection on file extension matching TypeScript behavior", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const tsWithJsKind = project.createSourceFile("/foo.ts", "const x = 1;", { scriptKind: ScriptKind.JS });
      expect(tsWithJsKind.getVariableDeclarationOrThrow("x").getNameNode().asKindOrThrow(SyntaxKind.Identifier).getDefinitionNodes()).to.have.lengthOf(1);

      const jsWithTsKind = project.createSourceFile("/bar.js", "const x = 1;", { scriptKind: ScriptKind.TS });
      expect(() => jsWithTsKind.getVariableDeclarationOrThrow("x").getNameNode().asKindOrThrow(SyntaxKind.Identifier).getDefinitionNodes())
        .to.throw(errors.InvalidOperationError, expectedAllowJsMessage("/bar.js"));
    });

    it("should preserve disposed LanguageService error on JS files", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("/foo.js", "const x = 1;");
      const languageService = project.getLanguageService();
      languageService.dispose();

      expect(() => languageService.getDefinitionsAtPosition(sourceFile, 6))
        .to.throw(errors.InvalidOperationError, "Cannot perform this operation on a disposed LanguageService.");
    });
  });
});

function checkOutput(
  output: EmitOutput,
  expected: { emitSkipped: boolean; outputFiles: { fileName: string; text: string; writeByteOrderMark: boolean }[] },
) {
  expect(output.getEmitSkipped()).to.equal(expected.emitSkipped, "emit skipped");
  expect(output.getOutputFiles().length).to.equal(expected.outputFiles.length, "output files length");
  for (let i = 0; i < expected.outputFiles.length; i++) {
    const actualFile = output.getOutputFiles()[i];
    const expectedFile = expected.outputFiles[i];
    expect(actualFile.getFilePath()).to.equal(expectedFile.fileName, "fileName");
    expect(actualFile.getText()).to.equal(expectedFile.text, "text");
    expect(actualFile.getWriteByteOrderMark()).to.equal(expectedFile.writeByteOrderMark, "writeByteOrderMark");
  }
}

function checkFileTextChanges(actual: FileTextChanges, expected: ts.FileTextChanges) {
  expect(actual.getFilePath()).to.equal(expected.fileName, "fileName");
  expect(actual.getTextChanges().length).to.equal(expected.textChanges.length, "textChangesLength");
  for (let i = 0; i < expected.textChanges.length; i++)
    checkTextChange(actual.getTextChanges()[i], expected.textChanges[i]);
}

function checkTextChange(actual: TextChange, expected: ts.TextChange) {
  expect(actual.getNewText()).to.equal(expected.newText, "newText");
  checkTextSpan(actual.getSpan(), expected.span);
}

function checkTextSpan(actual: TextSpan, expected: ts.TextSpan) {
  expect(actual.getStart()).to.equal(expected.start, "start");
  expect(actual.getLength()).to.equal(expected.length, "length");
  expect(actual.getEnd()).to.equal(expected.start + expected.length, "end");
}
