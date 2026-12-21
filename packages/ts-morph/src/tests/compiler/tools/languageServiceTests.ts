import { errors, nameof, ScriptTarget, SyntaxKind, ts } from "@ts-morph/common";
import { expect } from "chai";
import { EmitOutput, FileTextChanges, LanguageService, QuoteKind, SourceFile, TextChange, TextSpan } from "../../../compiler";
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

  describe(nameof<LanguageService>("getApplicableRefactors"), () => {
    it("should get applicable refactors for a node and work with getEditsForRefactor", () => {
      const { sourceFile, project } = getInfoFromText("export class A {}\nfunction f() { return new A(); }", { filePath: "/file.ts" });
      const nameNode = sourceFile.getClassOrThrow("A").getNameNodeOrThrow();
      const languageService = project.getLanguageService();

      const refactors = languageService.getApplicableRefactors(nameNode, { allowTextChangesInNewFiles: true });
      const moveRefactor = refactors.find(r => r.getName() === "Move to a new file");
      expect(moveRefactor).to.not.be.undefined;
      expect(moveRefactor!.getDescription()).to.equal("Move to a new file");
      expect(moveRefactor!.isInlineable()).to.be.true;
      expect(moveRefactor!.getActions().map(a => a.getName())).to.include("Move to a new file");

      const action = moveRefactor!.getActions().find(a => a.getName() === "Move to a new file")!;
      expect(action.getDescription()).to.equal("Move to a new file");
      expect(action.getKind()).to.equal("refactor.move.newFile");
      expect(action.isInteractive()).to.be.false;

      const edits = languageService.getEditsForRefactor(sourceFile, {}, nameNode, moveRefactor!.getName(), action.getName(), {});
      expect(edits).to.not.be.undefined;
      expect(edits!.getEdits()).to.have.lengthOf(2);
    });

    it("should support sourceFile or filePath with position, Node, TextSpan, or ts.TextRange", () => {
      const { sourceFile, project } = getInfoFromText("const s = \"hello \" + \"world\";", { filePath: "/file.ts" });
      const binExpr = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.BinaryExpression);
      const languageService = project.getLanguageService();
      const textSpan = new TextSpan({ start: binExpr.getStart(), length: binExpr.getWidth() });
      const textRange: ts.TextRange = { pos: binExpr.getStart(), end: binExpr.getEnd() };
      const posRange = { getPos: () => binExpr.getStart(), getEnd: () => binExpr.getEnd() };

      for (
        const refactors of [
          languageService.getApplicableRefactors(binExpr),
          languageService.getApplicableRefactors(sourceFile, binExpr),
          languageService.getApplicableRefactors(sourceFile.getFilePath(), binExpr),
          languageService.getApplicableRefactors(sourceFile, textSpan),
          languageService.getApplicableRefactors(sourceFile.getFilePath(), textRange),
          languageService.getApplicableRefactors(sourceFile, posRange),
          languageService.getApplicableRefactors(sourceFile, binExpr.getStart()),
        ]
      ) {
        expect(refactors.map(r => r.getName())).to.include("Convert to template string");
      }
    });

    it("should use node.getStart() rather than node.getPos() when nodes have leading whitespace or comments", () => {
      const { sourceFile, project } = getInfoFromText(
        "const f = (a: number) /* comment */ => { return a + 1; };",
        { filePath: "/file.ts" },
      );
      const eqGt = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.EqualsGreaterThanToken);
      const languageService = project.getLanguageService();

      for (
        const refactors of [
          languageService.getApplicableRefactors(eqGt),
          languageService.getApplicableRefactors(sourceFile, eqGt),
          languageService.getApplicableRefactors(sourceFile.getFilePath(), eqGt),
        ]
      ) {
        const names = refactors.map(r => r.getName());
        expect(names).to.include("Convert parameters to destructured object");
        expect(names).to.not.include("Infer function return type");
      }
    });

    it("should filter refactors by kind and accept triggerReason and includeInteractiveActions", () => {
      const { sourceFile, project } = getInfoFromText("const s = \"hello \" + \"world\";", { filePath: "/file.ts" });
      const binExpr = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.BinaryExpression);
      const languageService = project.getLanguageService();

      const filtered = languageService.getApplicableRefactors(
        binExpr,
        {},
        "invoked",
        "refactor.rewrite.string",
        false,
      );
      expect(filtered.map(r => r.getName())).to.deep.equal(["Convert to template string"]);

      const filteredByPath = languageService.getApplicableRefactors(
        sourceFile.getFilePath(),
        binExpr,
        {},
        "invoked",
        "refactor.nonexistent",
        false,
      );
      expect(filteredByPath).to.deep.equal([]);
    });

    it("should return an empty array when no refactors apply", () => {
      const { sourceFile, project } = getInfoFromText("const x = 1;", { filePath: "/file.ts" });
      expect(project.getLanguageService().getApplicableRefactors(sourceFile, 0)).to.deep.equal([]);
    });

    it("should throw for a missing file, forgotten node, or disposed language service", () => {
      const { sourceFile, project } = getInfoFromText("const x = 1;", { filePath: "/file.ts" });
      const languageService = project.getLanguageService();

      expect(() => languageService.getApplicableRefactors("/nonExistent.ts", 0)).to.throw(errors.FileNotFoundError);

      const decl = sourceFile.getVariableDeclarationOrThrow("x");
      decl.forget();
      expect(() => languageService.getApplicableRefactors(decl)).to.throw(errors.InvalidOperationError, /was removed or forgotten/);

      languageService.dispose();
      expect(() => languageService.getApplicableRefactors(sourceFile, 0))
        .to.throw(errors.InvalidOperationError, "Cannot perform this operation on a disposed LanguageService.");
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

    it("should normalize legacy PascalCase editor options and throw when disposed", () => {
      const code = "class A {\n\n}";
      const { sourceFile, project } = getInfoFromText(code, { filePath: "/file.ts" });
      const ls = project.getLanguageService();
      const bodyPos = code.indexOf("\n\n") + 1;

      expect(ls.getIdentationAtPosition(sourceFile, bodyPos)).to.equal(4);
      expect(ls.getIdentationAtPosition(sourceFile, bodyPos, { indentSize: 2 })).to.equal(2);
      expect(ls.getIdentationAtPosition(sourceFile, 0, { BaseIndentSize: 6 } as unknown as ts.EditorSettings)).to.equal(6);
      expect(ls.getIdentationAtPosition(sourceFile, bodyPos, { BaseIndentSize: 6 } as unknown as ts.EditorSettings)).to.equal(4);

      ls.dispose();
      expect(() => ls.getIdentationAtPosition(sourceFile, bodyPos))
        .to.throw(errors.InvalidOperationError, "Cannot perform this operation on a disposed LanguageService.");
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

    it("should throw when getting formatting edits on a disposed language service", () => {
      const { project, sourceFile } = getInfoFromText("const a=1;");
      const ls = project.getLanguageService();
      expect(ls.getFormattingEditsForDocument(sourceFile.getFilePath(), {}).length).to.be.greaterThan(0);
      expect(ls.getFormattingEditsForRange(sourceFile.getFilePath(), [0, sourceFile.getEnd()], {}).length).to.be.greaterThan(0);

      ls.dispose();
      expect(() => ls.getFormattingEditsForDocument(sourceFile.getFilePath(), {}))
        .to.throw(errors.InvalidOperationError, "Cannot perform this operation on a disposed LanguageService.");
      expect(() => ls.getFormattingEditsForRange(sourceFile.getFilePath(), [0, sourceFile.getEnd()], {}))
        .to.throw(errors.InvalidOperationError, "Cannot perform this operation on a disposed LanguageService.");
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

  describe(nameof<LanguageService>("getQuickInfo"), () => {
    it("should get quick info for a node including display parts, documentation, and tags", () => {
      const code =
        `/**\n * Adds two numbers.\n * @param a First number\n * @returns Sum\n */\nexport function add(a: number, b: number): number { return a + b; }\nconst total = add(1, 2);\n`;
      const { sourceFile, project } = getInfoFromText(code, { filePath: "/file.ts" });
      const languageService = project.getLanguageService();
      const callIdent = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression).getExpression();

      const info = languageService.getQuickInfo(callIdent);
      expect(info).to.not.be.undefined;
      expect(info!.getKind()).to.equal(ts.ScriptElementKind.functionElement);
      expect(info!.getKindModifiers()).to.equal("export");
      expect(info!.getTextSpan().getStart()).to.equal(callIdent.getStart());
      expect(info!.getTextSpan().getLength()).to.equal(3);
      expect(info!.getDisplayParts().map(p => p.getText()).join("")).to.equal("function add(a: number, b: number): number");
      expect(info!.getDocumentation().map(p => p.getText()).join("")).to.equal("Adds two numbers.");
      expect(info!.getTags().map(t => t.getName())).to.deep.equal(["param", "returns"]);

      const bySourceFile = languageService.getQuickInfoAtPosition(sourceFile, callIdent.getStart());
      expect(bySourceFile!.getDisplayParts().map(p => p.getText()).join("")).to.equal("function add(a: number, b: number): number");

      const byFilePath = languageService.getQuickInfoAtPosition(sourceFile.getFilePath(), callIdent.getStart());
      expect(byFilePath!.getDisplayParts().map(p => p.getText()).join("")).to.equal("function add(a: number, b: number): number");
    });

    it("should respect maximumLength when getting quick info", () => {
      const code =
        `type LongType = { alpha: string; beta: number; gamma: boolean; delta: string; epsilon: number; zeta: boolean };\ndeclare const value: LongType;\n`;
      const { sourceFile, project } = getInfoFromText(code, { filePath: "/file.ts" });
      const valueName = sourceFile.getVariableDeclarationOrThrow("value").getNameNode();
      const languageService = project.getLanguageService();

      const full = languageService.getQuickInfoOrThrow(valueName);
      const truncated = languageService.getQuickInfoOrThrow(valueName, 20);
      const truncatedAtPos = languageService.getQuickInfoAtPositionOrThrow(sourceFile, valueName.getStart(), 20);
      expect(full.getDisplayParts().map(p => p.getText()).join("")).to.include("LongType");
      expect(truncated.getDisplayParts().map(p => p.getText()).join("").length).to.be.lessThanOrEqual(
        full.getDisplayParts().map(p => p.getText()).join("").length,
      );
      expect(truncatedAtPos.getKind()).to.equal(ts.ScriptElementKind.constElement);
    });

    it("should return undefined when no quick info exists and throw from OrThrow overloads", () => {
      const { sourceFile, project } = getInfoFromText("// comment\nconst x = 1;", { filePath: "/file.ts" });
      const languageService = project.getLanguageService();

      expect(languageService.getQuickInfoAtPosition(sourceFile, 2)).to.be.undefined;
      expect(languageService.getQuickInfo(sourceFile)).to.be.undefined;

      expect(() => languageService.getQuickInfoOrThrow(sourceFile)).to.throw(errors.InvalidOperationError);
      expect(() => languageService.getQuickInfoOrThrow(sourceFile, "custom node msg")).to.throw(errors.InvalidOperationError, "custom node msg");
      expect(() => languageService.getQuickInfoOrThrow(sourceFile, () => "fn node msg")).to.throw(errors.InvalidOperationError, "fn node msg");
      expect(() => languageService.getQuickInfoOrThrow(sourceFile, 50, "maxLen node msg")).to.throw(errors.InvalidOperationError, "maxLen node msg");

      expect(() => languageService.getQuickInfoAtPositionOrThrow(sourceFile, 2)).to.throw(errors.InvalidOperationError);
      expect(() => languageService.getQuickInfoAtPositionOrThrow(sourceFile.getFilePath(), 2, "custom pos msg"))
        .to.throw(errors.InvalidOperationError, "custom pos msg");
      expect(() => languageService.getQuickInfoAtPositionOrThrow(sourceFile, 2, () => "fn pos msg"))
        .to.throw(errors.InvalidOperationError, "fn pos msg");
      expect(() => languageService.getQuickInfoAtPositionOrThrow(sourceFile, 2, 50, "maxLen pos msg"))
        .to.throw(errors.InvalidOperationError, "maxLen pos msg");
    });

    it("should throw for a missing file, forgotten node, or disposed language service", () => {
      const { sourceFile, project } = getInfoFromText("const x = 1;", { filePath: "/file.ts" });
      const languageService = project.getLanguageService();

      expect(() => languageService.getQuickInfoAtPosition("/nonExistent.ts", 0)).to.throw(errors.FileNotFoundError);

      const ident = sourceFile.getVariableDeclarationOrThrow("x").getNameNode();
      ident.forget();
      expect(() => languageService.getQuickInfo(ident)).to.throw(errors.InvalidOperationError, /was removed or forgotten/);

      languageService.dispose();
      expect(() => languageService.getQuickInfoAtPosition(sourceFile, 6))
        .to.throw(errors.InvalidOperationError, "Cannot perform this operation on a disposed LanguageService.");
    });
  });

  describe(nameof<LanguageService>("getTypeDefinitions"), () => {
    it("should get type definitions across files via Node, SourceFile, and file path", () => {
      const { project } = getInfoFromText("export interface Widget { id: number; }", { filePath: "/types.ts" });
      const mainFile = project.createSourceFile("/main.ts", "import { Widget } from './types';\ndeclare const w: Widget;\nw;\n");
      const languageService = project.getLanguageService();
      const exprIdent = mainFile.getStatements()[2].getFirstDescendantByKindOrThrow(SyntaxKind.Identifier);

      for (
        const defs of [
          languageService.getTypeDefinitions(exprIdent),
          languageService.getTypeDefinitionsAtPosition(mainFile, exprIdent.getStart()),
          languageService.getTypeDefinitionsAtPosition(mainFile.getFilePath(), exprIdent.getStart()),
        ]
      ) {
        expect(defs).to.have.lengthOf(1);
        expect(defs[0].getName()).to.equal("Widget");
        expect(defs[0].getKind()).to.equal(ts.ScriptElementKind.interfaceElement);
        expect(defs[0].getSourceFile().getFilePath()).to.equal("/types.ts");
        expect(defs[0].getDeclarationNode()?.getText()).to.equal("export interface Widget { id: number; }");
      }
    });

    it("should return an empty array for primitive types or non-type positions", () => {
      const { sourceFile, project } = getInfoFromText("const x = 1;", { filePath: "/file.ts" });
      const languageService = project.getLanguageService();
      const xName = sourceFile.getVariableDeclarationOrThrow("x").getNameNode();

      expect(languageService.getTypeDefinitions(xName)).to.deep.equal([]);
      expect(languageService.getTypeDefinitionsAtPosition(sourceFile, 0)).to.deep.equal([]);
    });

    it("should throw for a missing file, forgotten node, or disposed language service", () => {
      const { sourceFile, project } = getInfoFromText("const x = 1;", { filePath: "/file.ts" });
      const languageService = project.getLanguageService();

      expect(() => languageService.getTypeDefinitionsAtPosition("/nonExistent.ts", 0)).to.throw(errors.FileNotFoundError);

      const xName = sourceFile.getVariableDeclarationOrThrow("x").getNameNode();
      xName.forget();
      expect(() => languageService.getTypeDefinitions(xName)).to.throw(errors.InvalidOperationError, /was removed or forgotten/);

      languageService.dispose();
      expect(() => languageService.getTypeDefinitionsAtPosition(sourceFile, 6))
        .to.throw(errors.InvalidOperationError, "Cannot perform this operation on a disposed LanguageService.");
    });
  });

  describe(nameof<LanguageService>("getFileReferences"), () => {
    it("should get all references to a source file across multiple files", () => {
      const { sourceFile: targetFile, project } = getInfoFromText("export const value = 1;", { filePath: "/target.ts" });
      const importer = project.createSourceFile("/importer.ts", "import { value } from './target';\nexport const a = value;\n");
      const reexporter = project.createSourceFile("/reexporter.ts", "export { value } from './target';\nconst dyn = import('./target');\n");
      const languageService = project.getLanguageService();

      for (
        const refs of [
          languageService.getFileReferences(targetFile),
          languageService.getFileReferences(targetFile.getFilePath()),
        ]
      ) {
        expect(refs).to.have.lengthOf(3);
        expect(refs.map(r => r.getSourceFile())).to.deep.equal([importer, reexporter, reexporter]);
        expect(refs.every(r => r.isWriteAccess() === false)).to.be.true;
        expect(refs.every(r => r.isInString() === undefined)).to.be.true;
        expect(refs.map(r => r.getSourceFile().getFullText().slice(r.getTextSpan().getStart(), r.getTextSpan().getEnd()))).to.deep.equal([
          "./target",
          "./target",
          "./target",
        ]);
        expect(refs.map(r => r.getNode().getText())).to.deep.equal(["'./target'", "'./target'", "'./target'"]);
      }
    });

    it("should return an empty array when no files reference the source file", () => {
      const { sourceFile, project } = getInfoFromText("export const standalone = 1;", { filePath: "/standalone.ts" });
      expect(project.getLanguageService().getFileReferences(sourceFile)).to.deep.equal([]);
    });

    it("should throw for a missing file or disposed language service", () => {
      const { sourceFile, project } = getInfoFromText("export const x = 1;", { filePath: "/file.ts" });
      const languageService = project.getLanguageService();

      expect(() => languageService.getFileReferences("/nonExistent.ts")).to.throw(errors.FileNotFoundError);

      languageService.dispose();
      expect(() => languageService.getFileReferences(sourceFile))
        .to.throw(errors.InvalidOperationError, "Cannot perform this operation on a disposed LanguageService.");
    });
  });

  describe(nameof<LanguageService>("getCompletionsAtPosition"), () => {
    it("should get member completions with symbols via SourceFile and file path", () => {
      const code = "const obj = { alpha: 1, beta: 'hi' };\nobj.;\n";
      const { sourceFile, project } = getInfoFromText(code, { filePath: "/file.ts" });
      const languageService = project.getLanguageService();
      const pos = code.indexOf("obj.") + 4;

      const info = languageService.getCompletionsAtPosition(
        sourceFile,
        pos,
        {
          includeSymbol: true,
          triggerCharacter: ".",
          triggerKind: ts.CompletionTriggerKind.TriggerCharacter,
        },
        {},
      );
      expect(info).to.not.be.undefined;
      expect(info!.isMemberCompletion()).to.be.true;
      expect(info!.isGlobalCompletion()).to.be.false;
      expect(info!.isNewIdentifierLocation()).to.be.false;
      expect(info!.isIncomplete()).to.be.false;

      const entries = info!.getEntries();
      expect(entries.map(e => e.getName())).to.deep.equal(["alpha", "beta"]);
      expect(entries[0].getKind()).to.equal(ts.ScriptElementKind.memberVariableElement);
      expect(entries[0].getSymbolOrThrow().getName()).to.equal("alpha");

      const byPath = languageService.getCompletionsAtPositionOrThrow(sourceFile.getFilePath(), pos);
      expect(byPath.getEntries().map(e => e.getName())).to.deep.equal(["alpha", "beta"]);
    });

    it("should get auto-import completions and resolve completion entry details with code actions", () => {
      const { project } = getInfoFromText(
        "/** Computes a greeting.\n * @param name Person name\n */\nexport function greetUser(name: string) { return `hi ${name}`; }\n",
        { filePath: "/greet.ts" },
      );
      const mainFile = project.createSourceFile("/main.ts", "greet\n");
      const languageService = project.getLanguageService();
      const pos = 5;

      const completions = languageService.getCompletionsAtPositionOrThrow(
        mainFile,
        pos,
        { includeCompletionsForModuleExports: true, includeCompletionsWithInsertText: true },
        {},
      );
      expect(completions.isGlobalCompletion()).to.be.true;
      const entry = completions.getEntries().find(e => e.getName() === "greetUser");
      expect(entry).to.not.be.undefined;
      expect(entry!.hasAction()).to.be.true;
      expect(entry!.getSourceOrThrow()).to.equal("./greet");
      expect(entry!.getSourceDisplay().map(p => p.getText()).join("")).to.equal("./greet");
      expect(entry!.getData()).to.not.be.undefined;

      const details = languageService.getCompletionEntryDetailsOrThrow(
        mainFile,
        pos,
        entry!.getName(),
        {},
        entry!.getSource(),
        { includeCompletionsForModuleExports: true },
        entry!.getData(),
      );
      expect(details.getName()).to.equal("greetUser");
      expect(details.getKind()).to.equal(ts.ScriptElementKind.functionElement);
      expect(details.getKindModifiers()).to.equal("export");
      expect(details.getDisplayParts().map(p => p.getText()).join("")).to.equal("function greetUser(name: string): string");
      expect(details.getDocumentation().map(p => p.getText()).join("")).to.equal("Computes a greeting.");
      expect(details.getTags().map(t => t.getName())).to.deep.equal(["param"]);
      expect(details.getSourceDisplay().map(p => p.getText()).join("")).to.equal("./greet");

      const codeActions = details.getCodeActions();
      expect(codeActions).to.have.lengthOf(1);
      expect(codeActions[0].getDescription()).to.include("./greet");
      codeActions[0].getChanges().forEach(c => c.applyChanges());
      expect(mainFile.getFullText()).to.include(`import { greetUser } from "./greet";`);
    });

    it("should inherit manipulationSettings and allow per-call preferences override in getCompletionEntryDetails", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        skipLoadingLibFiles: true,
        manipulationSettings: { quoteKind: QuoteKind.Single },
      });
      project.createSourceFile("/greet.ts", "export function greetUser() { return 1; }\n");
      const mainFile = project.createSourceFile("/main.ts", "greet\n");
      const languageService = project.getLanguageService();
      const pos = 5;

      const completions = languageService.getCompletionsAtPositionOrThrow(mainFile, pos, {
        includeCompletionsForModuleExports: true,
      });
      const entry = completions.getEntries().find(e => e.getName() === "greetUser")!;

      const inheritedDetails = languageService.getCompletionEntryDetailsOrThrow(
        mainFile,
        pos,
        entry.getName(),
        undefined,
        entry.getSource(),
        { includeCompletionsForModuleExports: true },
        entry.getData(),
      );
      const inheritedImportText = inheritedDetails.getCodeActions()[0].getChanges()[0].getTextChanges()[0].getNewText();
      expect(inheritedImportText).to.include(`import { greetUser } from './greet';`);

      const overriddenDetails = languageService.getCompletionEntryDetailsOrThrow(
        mainFile,
        pos,
        entry.getName(),
        undefined,
        entry.getSource(),
        { includeCompletionsForModuleExports: true, quotePreference: "double" },
        entry.getData(),
      );
      const overriddenImportText = overriddenDetails.getCodeActions()[0].getChanges()[0].getTextChanges()[0].getNewText();
      expect(overriddenImportText).to.include(`import { greetUser } from "./greet";`);
    });

    it("should return undefined when no completions or entry details exist and throw from OrThrow overloads", () => {
      const code = "/* inside comment */\nconst x = 1;";
      const { sourceFile, project } = getInfoFromText(code, { filePath: "/file.ts" });
      const languageService = project.getLanguageService();
      const commentPos = 5;

      expect(languageService.getCompletionsAtPosition(sourceFile, commentPos)).to.be.undefined;
      expect(() => languageService.getCompletionsAtPositionOrThrow(sourceFile, commentPos)).to.throw(errors.InvalidOperationError);
      expect(() => languageService.getCompletionsAtPositionOrThrow(sourceFile, commentPos, "custom msg"))
        .to.throw(errors.InvalidOperationError, "custom msg");
      expect(() => languageService.getCompletionsAtPositionOrThrow(sourceFile, commentPos, () => "fn msg"))
        .to.throw(errors.InvalidOperationError, "fn msg");
      expect(() => languageService.getCompletionsAtPositionOrThrow(sourceFile, commentPos, {}, "opts msg"))
        .to.throw(errors.InvalidOperationError, "opts msg");
      expect(() => languageService.getCompletionsAtPositionOrThrow(sourceFile, commentPos, {}, {}, "fmt msg"))
        .to.throw(errors.InvalidOperationError, "fmt msg");

      const endPos = code.length;
      expect(languageService.getCompletionEntryDetails(sourceFile, endPos, "doesNotExist")).to.be.undefined;
      expect(() => languageService.getCompletionEntryDetailsOrThrow(sourceFile, endPos, "doesNotExist")).to.throw(errors.InvalidOperationError);
      expect(() => languageService.getCompletionEntryDetailsOrThrow(sourceFile.getFilePath(), endPos, "doesNotExist", "custom details msg"))
        .to.throw(errors.InvalidOperationError, "custom details msg");
      expect(() => languageService.getCompletionEntryDetailsOrThrow(sourceFile, endPos, "doesNotExist", () => "fn details msg"))
        .to.throw(errors.InvalidOperationError, "fn details msg");
      expect(() => languageService.getCompletionEntryDetailsOrThrow(sourceFile, endPos, "doesNotExist", {}, undefined, {}, undefined, "full details msg")).to
        .throw(errors.InvalidOperationError, "full details msg");
    });

    it("should throw for a missing file or disposed language service", () => {
      const { sourceFile, project } = getInfoFromText("const x = 1;", { filePath: "/file.ts" });
      const languageService = project.getLanguageService();

      expect(() => languageService.getCompletionsAtPosition("/nonExistent.ts", 0)).to.throw(errors.FileNotFoundError);
      expect(() => languageService.getCompletionEntryDetails("/nonExistent.ts", 0, "x")).to.throw(errors.FileNotFoundError);

      languageService.dispose();
      expect(() => languageService.getCompletionsAtPosition(sourceFile, 6))
        .to.throw(errors.InvalidOperationError, "Cannot perform this operation on a disposed LanguageService.");
      expect(() => languageService.getCompletionEntryDetails(sourceFile, 6, "x"))
        .to.throw(errors.InvalidOperationError, "Cannot perform this operation on a disposed LanguageService.");
    });
  });

  describe(nameof<LanguageService>("prepareCallHierarchy"), () => {
    it("should prepare call hierarchy for functions and class methods via Node, SourceFile, and file path", () => {
      const code = `export function leaf() { return 1; }\nclass Worker {\n  run() { return leaf(); }\n}\n`;
      const { sourceFile, project } = getInfoFromText(code, { filePath: "/worker.ts" });
      const languageService = project.getLanguageService();
      const methodName = sourceFile.getClassOrThrow("Worker").getMethodOrThrow("run").getNameNode();

      for (
        const items of [
          languageService.prepareCallHierarchy(methodName),
          languageService.prepareCallHierarchyAtPosition(sourceFile, methodName.getStart()),
          languageService.prepareCallHierarchyAtPosition(sourceFile.getFilePath(), methodName.getStart()),
        ]
      ) {
        expect(items).to.have.lengthOf(1);
        expect(items[0].getName()).to.equal("run");
        expect(items[0].getKind()).to.equal(ts.ScriptElementKind.memberFunctionElement);
        expect(items[0].getKindModifiers()).to.equal("");
        expect(items[0].getContainerName()).to.equal("Worker");
        expect(items[0].getContainerNameOrThrow()).to.equal("Worker");
        expect(items[0].getSourceFile()).to.equal(sourceFile);
        expect(items[0].getFilePath()).to.equal("/worker.ts");
        expect(items[0].getSelectionSpan().getStart()).to.equal(methodName.getStart());
        expect(items[0].getSelectionSpan().getLength()).to.equal(3);
        expect(items[0].getSpan().getLength()).to.be.greaterThan(3);
      }
    });

    it("should normalize multiple call hierarchy items into an array", () => {
      const { project } = getInfoFromText("declare function overloaded(a: number): void;\n", { filePath: "/a.ts" });
      const fileB = project.createSourceFile("/b.ts", "declare function overloaded(a: string): void;\noverloaded(1);\n");
      const callIdent = fileB.getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression).getExpression();

      const items = project.getLanguageService().prepareCallHierarchy(callIdent);
      expect(items).to.have.lengthOf(2);
      expect(items.map(i => i.getFilePath())).to.deep.equal(["/a.ts", "/b.ts"]);
      expect(items.every(i => i.getName() === "overloaded")).to.be.true;
    });

    it("should return an empty array when call hierarchy cannot be prepared", () => {
      const { sourceFile, project } = getInfoFromText("const x = 42;", { filePath: "/file.ts" });
      const literal = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.NumericLiteral);
      expect(project.getLanguageService().prepareCallHierarchy(literal)).to.deep.equal([]);
    });

    it("should provide incoming and outgoing calls across files and support Node, SourceFile, and file path overloads", () => {
      const { sourceFile: fileA, project } = getInfoFromText(
        `export function leaf() { return 1; }\nexport function middle() { return leaf() + leaf(); }\nexport function top() { return middle(); }\n`,
        { filePath: "/a.ts" },
      );
      const fileB = project.createSourceFile("/b.ts", `import { middle } from "./a";\nexport function externalCaller() { return middle(); }\n`);
      const languageService = project.getLanguageService();
      const middleName = fileA.getFunctionOrThrow("middle").getNameNodeOrThrow();

      for (
        const incoming of [
          languageService.provideCallHierarchyIncomingCalls(middleName),
          languageService.provideCallHierarchyIncomingCalls(fileA, middleName.getStart()),
          languageService.provideCallHierarchyIncomingCalls(fileA.getFilePath(), middleName.getStart()),
        ]
      ) {
        expect(incoming.map(c => `${c.getFrom().getFilePath()}:${c.getFrom().getName()}`)).to.deep.equal([
          "/a.ts:top",
          "/b.ts:externalCaller",
        ]);
        expect(incoming[0].getFrom().getSourceFile()).to.equal(fileA);
        expect(incoming[1].getFrom().getSourceFile()).to.equal(fileB);
        expect(incoming[0].getFromSpans()).to.have.lengthOf(1);
        expect(incoming[1].getFromSpans()).to.have.lengthOf(1);
      }

      for (
        const outgoing of [
          languageService.provideCallHierarchyOutgoingCalls(middleName),
          languageService.provideCallHierarchyOutgoingCalls(fileA, middleName.getStart()),
          languageService.provideCallHierarchyOutgoingCalls(fileA.getFilePath(), middleName.getStart()),
        ]
      ) {
        expect(outgoing).to.have.lengthOf(1);
        expect(outgoing[0].getTo().getName()).to.equal("leaf");
        expect(outgoing[0].getTo().getSourceFile()).to.equal(fileA);
        expect(outgoing[0].getFromSpans()).to.have.lengthOf(2);
      }

      // traverse recursively from a prepared item
      const topItem = languageService.prepareCallHierarchy(fileA.getFunctionOrThrow("top").getNameNodeOrThrow())[0];
      const topOutgoing = languageService.provideCallHierarchyOutgoingCalls(topItem.getSourceFile(), topItem.getSelectionSpan().getStart());
      expect(topOutgoing.map(c => c.getTo().getName())).to.deep.equal(["middle"]);

      const leafName = fileA.getFunctionOrThrow("leaf").getNameNodeOrThrow();
      expect(languageService.provideCallHierarchyOutgoingCalls(leafName)).to.deep.equal([]);
    });

    it("should resolve non-SourceFile nodes at offset 0 and SourceFile nodes with leading comments", () => {
      // 1-char identifier at offset 0
      {
        const { sourceFile, project } = getInfoFromText("a();\nfunction a() { b(); }\nfunction b() {}\n", { filePath: "/a.ts" });
        const callIdent = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression).getExpression();
        expect(callIdent.getStart()).to.equal(0);
        expect(callIdent.getEnd()).to.equal(1);
        const languageService = project.getLanguageService();

        const items = languageService.prepareCallHierarchy(callIdent);
        expect(items.map(i => i.getName())).to.deep.equal(["a"]);
        expect(languageService.provideCallHierarchyIncomingCalls(callIdent).map(c => c.getFrom().getName())).to.deep.equal(["/a.ts"]);
        expect(languageService.provideCallHierarchyOutgoingCalls(callIdent).map(c => c.getTo().getName())).to.deep.equal(["b"]);
      }

      // function declaration starting at offset 0
      {
        const { sourceFile, project } = getInfoFromText("function a() { b(); }\nfunction b() {}\na();\n", { filePath: "/a.ts" });
        const fnDecl = sourceFile.getFunctionOrThrow("a");
        expect(fnDecl.getStart()).to.equal(0);
        const languageService = project.getLanguageService();

        const items = languageService.prepareCallHierarchy(fnDecl);
        expect(items.map(i => i.getName())).to.deep.equal(["a"]);
        expect(languageService.provideCallHierarchyIncomingCalls(fnDecl).map(c => c.getFrom().getName())).to.deep.equal(["/a.ts"]);
        expect(languageService.provideCallHierarchyOutgoingCalls(fnDecl).map(c => c.getTo().getName())).to.deep.equal(["b"]);
      }

      // SourceFile with leading comments
      {
        const { sourceFile, project } = getInfoFromText("// leading comment\nfunction b() {}\nb();\n", { filePath: "/a.ts" });
        expect(sourceFile.getStart()).to.be.greaterThan(0);
        const languageService = project.getLanguageService();

        const items = languageService.prepareCallHierarchy(sourceFile);
        expect(items).to.have.lengthOf(1);
        expect(items[0].getKind()).to.equal(ts.ScriptElementKind.scriptElement);
        expect(items[0].getName()).to.equal("/a.ts");
        expect(languageService.provideCallHierarchyIncomingCalls(sourceFile)).to.deep.equal([]);
        expect(languageService.provideCallHierarchyOutgoingCalls(sourceFile).map(c => c.getTo().getName())).to.deep.equal(["b"]);
      }
    });

    it("should not mark unadded external files as in-project when resolving CallHierarchyItem source files", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      project.getFileSystem().writeFileSync("/external.ts", "export function externalHelper() { return 1; }\n");
      const mainFile = project.createSourceFile(
        "/main.ts",
        "import { externalHelper } from './external';\nexport function run() { return externalHelper(); }\n",
      );
      const languageService = project.getLanguageService();
      const runName = mainFile.getFunctionOrThrow("run").getNameNodeOrThrow();

      expect(project.getSourceFile("/external.ts")).to.be.undefined;
      const outgoing = languageService.provideCallHierarchyOutgoingCalls(runName);
      expect(outgoing).to.have.lengthOf(1);
      const targetItem = outgoing[0].getTo();
      expect(targetItem.getName()).to.equal("externalHelper");
      expect(targetItem.getFilePath()).to.equal("/external.ts");
      expect(targetItem.getSourceFile()._isInProject()).to.be.false;
      expect(project.getSourceFiles().map(f => f.getFilePath())).to.deep.equal(["/main.ts"]);
    });

    it("should throw for a missing file, forgotten node, or disposed language service", () => {
      const { sourceFile, project } = getInfoFromText("function f() {}", { filePath: "/file.ts" });
      const languageService = project.getLanguageService();

      expect(() => languageService.prepareCallHierarchyAtPosition("/nonExistent.ts", 0)).to.throw(errors.FileNotFoundError);
      expect(() => languageService.provideCallHierarchyIncomingCalls("/nonExistent.ts", 0)).to.throw(errors.FileNotFoundError);
      expect(() => languageService.provideCallHierarchyOutgoingCalls("/nonExistent.ts", 0)).to.throw(errors.FileNotFoundError);

      const fnName = sourceFile.getFunctionOrThrow("f").getNameNodeOrThrow();
      fnName.forget();
      expect(() => languageService.prepareCallHierarchy(fnName)).to.throw(errors.InvalidOperationError, /was removed or forgotten/);
      expect(() => languageService.provideCallHierarchyIncomingCalls(fnName)).to.throw(errors.InvalidOperationError, /was removed or forgotten/);
      expect(() => languageService.provideCallHierarchyOutgoingCalls(fnName)).to.throw(errors.InvalidOperationError, /was removed or forgotten/);

      languageService.dispose();
      expect(() => languageService.prepareCallHierarchyAtPosition(sourceFile, 9))
        .to.throw(errors.InvalidOperationError, "Cannot perform this operation on a disposed LanguageService.");
      expect(() => languageService.provideCallHierarchyIncomingCalls(sourceFile, 9))
        .to.throw(errors.InvalidOperationError, "Cannot perform this operation on a disposed LanguageService.");
      expect(() => languageService.provideCallHierarchyOutgoingCalls(sourceFile, 9))
        .to.throw(errors.InvalidOperationError, "Cannot perform this operation on a disposed LanguageService.");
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
