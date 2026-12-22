import { errors, nameof, ScriptTarget, SyntaxKind, ts } from "@ts-morph/common";
import { expect } from "chai";
import { EmitOutput, FileTextChanges, LanguageService, SourceFile, TextChange, TextSpan } from "../../../compiler";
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
            text: "\"use strict\";\nconst t = 5;\n",
            writeByteOrderMark: false,
          }],
        });
      }

      const { sourceFile } = getInfoFromText("const t = 5;", { compilerOptions: { target: ScriptTarget.ES2015 } });

      doTest(sourceFile);
      doTest(sourceFile.getFilePath());
    });

    it("should get the emit output when specifying a source file", () => {
      const { sourceFile, project } = getInfoFromText("const t = 5;", { compilerOptions: { target: ScriptTarget.ES2015 } });
      const output = sourceFile._context.languageService.getEmitOutput(sourceFile);
      checkOutput(output, {
        emitSkipped: false,
        outputFiles: [{
          fileName: "/" + sourceFile.getBaseName().replace(".ts", ".js"),
          text: "\"use strict\";\nconst t = 5;\n",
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
            text: "\"use strict\";\nconst t = 5;\n",
            writeByteOrderMark: false,
          }, {
            fileName: dtsFileName,
            text: "declare const t = 5;\n",
            writeByteOrderMark: false,
          }],
        });
      }

      const { sourceFile } = getInfoFromText("const t = 5;", { compilerOptions: { target: ScriptTarget.ES2015, declaration: false } });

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
      // one change rather than two: tsgo's change tracker coalesces the adjacent
      // deletions into a single span covering both import declarations.
      checkFileTextChanges(results[0], {
        fileName: "/file.ts",
        textChanges: [{
          newText: "",
          span: { start: 0, length: 63 },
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

  // getApplicableRefactors and getEditsForRefactor are gone: tsgo has no refactor surface at all.
  // See src/tests/removed-capabilities/refactorEditInfoTests.ts for the record.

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
    // this used to exercise convertToEsModule (error code 80001), which tsgo has
    // no provider for — its three are import fixes, isolated declarations and
    // class-implements. See internal/ls/codeactions.go:86.
    it("should get code fixes at position for known code fixes fixMissingImport (error code 2304)", () => {
      const { sourceFile, project } = getInfoFromText("export class T extends Node {}", { filePath: "/file.ts" });
      project.createSourceFile("/Node.ts", "export class Node { prop: string; }");
      const nameNode = sourceFile.getClassOrThrow("T").getExtendsOrThrow().getExpression();
      const results = project.getLanguageService().getCodeFixesAtPosition(sourceFile, nameNode.getStart(), nameNode.getEnd(), [2304]);

      expect(results).to.lengthOf(1);
      expect(results[0]!.getDescription()).to.equal("Add import from \"./Node\"");
      expect(results[0]!.getFixId()).to.equal("fixMissingImport");
      expect(results[0]!.getFixAllDescription()).to.equal("Add all missing imports");

      checkFileTextChanges(results[0]!.getChanges()[0], {
        fileName: "/file.ts",
        textChanges: [{
          newText: "import { Node } from \"./Node\";\n\n",
          span: { start: 0, length: 0 },
        }],
      });
    });

    it("should respect formatSettings when getting code fixes", () => {
      const { sourceFile, project } = getInfoFromText("export class T extends Node {}", { filePath: "/file.ts" });
      project.createSourceFile("/Node.ts", "export class Node { prop: string; }");
      const nameNode = sourceFile.getClassOrThrow("T").getExtendsOrThrow().getExpression();
      const results = project.getLanguageService().getCodeFixesAtPosition(
        sourceFile,
        nameNode.getStart(),
        nameNode.getEnd(),
        [2304],
        { insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces: false },
      );

      expect(results).to.lengthOf(1);
      expect(results[0]!.getChanges()[0].getTextChanges()[0].getNewText()).to.equal("import {Node} from \"./Node\";\n\n");
    });

    it("should get no code fixes when no error code is asked for", () => {
      const { sourceFile, project } = getInfoFromText("export class T extends Node {}", { filePath: "/file.ts" });
      project.createSourceFile("/Node.ts", "export class Node { prop: string; }");
      const nameNode = sourceFile.getClassOrThrow("T").getExtendsOrThrow().getExpression();
      const results = project.getLanguageService().getCodeFixesAtPosition(sourceFile, nameNode.getStart(), nameNode.getEnd(), []);

      expect(results).to.lengthOf(0);
    });

    it("should throw for a file that doesn't exist", () => {
      const { project } = getInfoFromText("const moment = require('moment'); moment(); ");
      expect(() => project.getLanguageService().getCodeFixesAtPosition("nonExistent.ts", 0, 1, [2304])).to.throw(errors.FileNotFoundError);
      // the file is checked before the error codes are, so an empty list throws too
      expect(() => project.getLanguageService().getCodeFixesAtPosition("nonExistent.ts", 0, 1, [])).to.throw(errors.FileNotFoundError);
    });
  });

  describe(nameof<LanguageService>("getIdentationAtPosition"), () => {
    it("should compute indentation using the compiler without opening a snapshot", () => {
      const { sourceFile, project } = getInfoFromText("function f() {\nconst x = 1;\n}\n");
      const registry = project._context.compilerFactory.documentRegistry;
      const before = registry.snapshotsOpened;
      const statement = sourceFile.getFunctions()[0].getStatements()[0];

      expect(project.getLanguageService().getIdentationAtPosition(sourceFile, 0)).to.equal(0);
      expect(project.getLanguageService().getIdentationAtPosition(sourceFile, statement.getStart())).to.equal(4);
      expect(project.getLanguageService().getIdentationAtPosition(sourceFile, statement.getStart(), { indentSize: 2, tabSize: 2 })).to.equal(2);
      expect(registry.snapshotsOpened).to.equal(before);
    });
  });

  describe(nameof<LanguageService>("getFormattedDocumentText"), () => {
    it("should apply full FormatCodeSettings options", () => {
      const { sourceFile, project } = getInfoFromText("function f(a,b) {\nif (a) {\nreturn a+b\n}\n}\n");
      const languageService = project.getLanguageService();

      expect(languageService.getFormattedDocumentText(sourceFile.getFilePath(), {
        insertSpaceAfterCommaDelimiter: false,
        insertSpaceBeforeAndAfterBinaryOperators: false,
        placeOpenBraceOnNewLineForFunctions: true,
        placeOpenBraceOnNewLineForControlBlocks: true,
        semicolons: "insert",
      })).to.equal("function f(a,b)\n{\n    if (a)\n    {\n        return a+b;\n    }\n}\n");
    });

    it("should support baseIndentSize and semicolons removal", () => {
      const { sourceFile, project } = getInfoFromText("const x = 1;\n");
      const languageService = project.getLanguageService();

      expect(languageService.getFormattedDocumentText(sourceFile.getFilePath(), {
        baseIndentSize: 2,
        semicolons: "remove",
      })).to.equal("  const x = 1\n");
    });
  });

  describe(nameof<LanguageService>("getDefinitionsAtPosition"), () => {
    it("should report constructor definitions with __constructor name and constructor kind", () => {
      const { sourceFile, project } = getInfoFromText("class MyClass {\n  constructor(public a: number) {}\n}\nconst x = new MyClass(1);\n");
      const newExpr = sourceFile.getVariableDeclarationOrThrow("x").getInitializerOrThrow();
      const ident = newExpr.getFirstDescendantByKindOrThrow(ts.SyntaxKind.Identifier);
      const defs = project.getLanguageService().getDefinitionsAtPosition(sourceFile, ident.getStart());

      expect(defs.length).to.equal(2);
      expect(defs[0].getName()).to.equal("MyClass");
      expect(defs[0].getKind()).to.equal(ts.ScriptElementKind.class);
      expect(defs[1].getName()).to.equal("__constructor");
      expect(defs[1].getKind()).to.equal(ts.ScriptElementKind.constructorImplementationElement);
      expect(defs[1].getContainerName()).to.equal("MyClass");
    });
  });

  describe(nameof<LanguageService>("findReferencesAtPosition"), () => {
    // a position belongs to the token it touches, the way the `typescript`
    // package resolved one, rather than to whatever node happens to enclose it
    const text = "class C { m(a: string) { return a; } }";

    function doTest(pos: number, expected: [string, number][]) {
      const { sourceFile, project } = getInfoFromText(text);
      const nodes = project.getLanguageService().findReferencesAtPosition(sourceFile, pos)
        .flatMap(symbol => symbol.getReferences().map(reference => [reference.getNode().getKindName(), reference.getNode().getStart()]));
      expect(nodes).to.deep.equal(expected);
    }

    it("should resolve a keyword to what it opens", () => {
      // the `class` keyword stands for the name of the class it opens
      doTest(0, [["Identifier", 6]]);
      doTest(4, [["Identifier", 6]]);
    });

    it("should resolve a position at a name's end to that name", () => {
      doTest(7, [["Identifier", 6]]); // just after `C`
      doTest(11, [["Identifier", 10]]); // just after `m`
      doTest(33, [["Identifier", 12], ["Identifier", 32]]); // just after the `a` being returned
    });

    it("should resolve a position inside a token to that token", () => {
      doTest(32, [["Identifier", 12], ["Identifier", 32]]);
    });

    it("should find nothing at a position that touches no token that names anything", () => {
      doTest(9, []); // the space before `m`, which belongs to no token
      doTest(31, []); // the space after `return`, so the `return` keyword
      doTest(23, []); // the `{` that opens the method body
    });
  });

  describe(nameof<LanguageService>("findReferencesAsNodes"), () => {
    it("should find only the call sites of a constructor", () => {
      // a constructor's own `constructor` keyword is a token tsgo scans into
      // being rather than parses, so the reference it reports for the declaration
      // has no handle to resolve and is dropped; what is left is the call sites
      const { sourceFile, project } = getInfoFromText(
        "class C {\n  constructor(p: string) {}\n}\nconst c = new C(\"a\");\nconst d = new C(\"b\");\n",
      );
      const ctor = sourceFile.getClassOrThrow("C").getConstructors()[0];
      const nodes = project.getLanguageService().findReferencesAsNodes(ctor);
      expect(nodes.map(node => [node.getKindName(), node.getStart()])).to.deep.equal([["Identifier", 54], ["Identifier", 76]]);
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
    // this used to assert 80005, "'require' call may be converted to an import".
    // tsgo's suggestions come from the checker only — deprecated declarations and
    // unused ones — so the services-layer suggestions classic TypeScript computed
    // in suggestionDiagnostics.ts are not produced.
    it("should return default suggestion diagnostics for file", () => {
      const { sourceFile, project } = getInfoFromText("/** @deprecated */\nfunction old() {}\nold();");
      const diagnostics = project.getLanguageService().getSuggestionDiagnostics(sourceFile);
      expect(diagnostics).to.lengthOf(1);
      expect(diagnostics[0].getCode()).to.equal(6387);
      expect(diagnostics[0].getMessageText()).to.equal("The signature '(): void' of 'old' is deprecated.");
      expect(diagnostics[0].getStart()).to.equal(37);
      expect(diagnostics[0].getLength()).to.equal(3);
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
        },
      );
      expect(info).to.not.be.undefined;
      expect(info!.isIncomplete()).to.be.false;

      const entries = info!.getEntries();
      expect(entries.map(e => e.getName())).to.deep.equal(["alpha", "beta"]);
      expect(entries[0].getKind()).to.equal(ts.CompletionItemKind.Field);
      expect(entries[0].getSymbolOrThrow().getName()).to.equal("alpha");

      const byPath = languageService.getCompletionsAtPositionOrThrow(sourceFile.getFilePath(), pos);
      expect(byPath.getEntries().map(e => e.getName())).to.deep.equal(["alpha", "beta"]);
    });

    it("should return undefined when no completions exist and throw from OrThrow overloads", () => {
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
    });

    it("should throw for a missing file or disposed language service", () => {
      const { sourceFile, project } = getInfoFromText("const x = 1;", { filePath: "/file.ts" });
      const languageService = project.getLanguageService();

      expect(() => languageService.getCompletionsAtPosition("/nonExistent.ts", 0)).to.throw(errors.FileNotFoundError);

      languageService.dispose();
      expect(() => languageService.getCompletionsAtPosition(sourceFile, 6))
        .to.throw(errors.InvalidOperationError, "Cannot perform this operation on a disposed LanguageService.");
    });
  });

  describe(nameof<LanguageService>("dispose"), () => {
    it("should dispose once and be idempotent", () => {
      const { project } = getInfoFromText("export const x = 1;");
      const languageService = project.getLanguageService();
      const program = languageService.getProgram();
      const originalDispose = program._dispose.bind(program);
      let disposeCount = 0;
      program._dispose = () => {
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

      languageService.dispose();

      expect(() => {
        const added = project.createSourceFile("added.ts", "export const y = 2;");
        sourceFile.replaceText([0, sourceFile.getEnd()], "export const x = 2;");
        project.removeSourceFile(added);
      }).to.not.throw();

      expect(() => program.compilerObject).to.throw(errors.InvalidOperationError);
    });

    it("should dispose via Symbol.dispose", () => {
      const { project } = getInfoFromText("export const x = 1;");
      const languageService = project.getLanguageService();

      languageService[Symbol.dispose]();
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
