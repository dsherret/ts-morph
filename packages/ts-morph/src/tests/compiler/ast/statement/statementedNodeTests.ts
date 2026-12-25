import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import {
  Block,
  BodyableNode,
  CaseClause,
  ClassDeclaration,
  DefaultClause,
  FunctionDeclaration,
  ModuleDeclaration,
  Node,
  SourceFile,
  StatementedNode,
  VariableDeclarationKind,
} from "../../../../compiler";
import { StatementedNodeStructure, StatementStructures, StructureKind } from "../../../../structures";
import { WriterFunction } from "../../../../types";
import { fillStructures, getInfoFromText } from "../../testHelpers";

function getInfoFromTextWithSyntax<T extends Node>(text: string, kind?: SyntaxKind) {
  const obj = getInfoFromText(text);
  let firstChild = obj.firstChild as T;
  if (kind != null)
    firstChild = obj.sourceFile.getFirstDescendantByKindOrThrow(kind) as T;

  return { ...obj, firstChild };
}

describe("StatementedNode", () => {
  describe(nameof<StatementedNode>("getStatements"), () => {
    it("should get the statements of a source file", () => {
      const { sourceFile } = getInfoFromText("var t; var m;");
      expect(sourceFile.getStatements().map(s => s.getText())).to.deep.equal(["var t;", "var m;"]);
    });

    function doFirstChildTest<T extends Node>(code: string, statements: string[], kind?: SyntaxKind) {
      const { firstChild } = getInfoFromTextWithSyntax<T>(code, kind);
      expect((firstChild as any as StatementedNode).getStatements().map(s => s.getText())).to.deep.equal(statements);
    }

    it("should get the statements of a function", () => {
      doFirstChildTest<FunctionDeclaration>("function i() { var t; var m; }", ["var t;", "var m;"]);
    });

    it("should get the statements of a function with no body", () => {
      doFirstChildTest<FunctionDeclaration>("function i();", []);
    });

    it("should get the statements of a namespace", () => {
      doFirstChildTest<ModuleDeclaration>("namespace n { var t; var m; }", ["var t;", "var m;"]);
    });

    it("should get the statements of a namespace that uses dot notation", () => {
      doFirstChildTest<ModuleDeclaration>("namespace n.inner { var t; var m; }", ["var t;", "var m;"]);
    });

    it("should get statements of a case clause", () => {
      doFirstChildTest<CaseClause>("switch (x) { case 1: x = 0; break; }", ["x = 0;", "break;"], SyntaxKind.CaseClause);
    });

    it("should get statements of a default clause", () => {
      doFirstChildTest<DefaultClause>("switch (x) { default: x = 0; break; }", ["x = 0;", "break;"], SyntaxKind.DefaultClause);
    });

    it("should get the statements of a block", () => {
      doFirstChildTest("function v() {\nvar t; var m;\n}", ["var t;", "var m;"], SyntaxKind.Block);
    });

    it("should get the statements of a module block", () => {
      doFirstChildTest("namespace v {\nvar t; var m;\n}", ["var t;", "var m;"], SyntaxKind.ModuleBlock);
    });
  });

  describe(nameof<StatementedNode>("getStatement"), () => {
    it("should get the statement when it exists", () => {
      const { sourceFile } = getInfoFromText("var t; class T {}");
      const statement = sourceFile.getStatement(Node.isClassDeclaration);
      assert<IsExact<typeof statement, ClassDeclaration | undefined>>(true);
      expect(statement!.getText()).to.equal("class T {}");
    });

    it("should return undefined when it doesn't exist", () => {
      const { sourceFile } = getInfoFromText("var t; class T {}");
      expect(sourceFile.getStatement(s => Node.isInterfaceDeclaration(s))).to.be.undefined;
    });
  });

  describe(nameof<StatementedNode>("getStatementOrThrow"), () => {
    it("should get the statement when it exists", () => {
      const { sourceFile } = getInfoFromText("var t; class T {}");
      const statement = sourceFile.getStatementOrThrow(Node.isClassDeclaration);
      assert<IsExact<typeof statement, ClassDeclaration>>(true);
      expect(statement.getText()).to.equal("class T {}");
    });

    it("should throw when it doesn't exist", () => {
      const { sourceFile } = getInfoFromText("var t; class T {}");
      expect(() => sourceFile.getStatementOrThrow(s => Node.isInterfaceDeclaration(s))).to.throw();
    });
  });

  describe(nameof<StatementedNode>("getStatementByKind"), () => {
    function doTest(text: string, kind: SyntaxKind, expectedNodeText: string | undefined) {
      const { sourceFile } = getInfoFromText(text);
      const node = sourceFile.getStatementByKind(kind);
      expect(node?.getText()).to.equal(expectedNodeText);
    }

    it("should get the statement when it exists", () => {
      doTest("var t; class T {}", SyntaxKind.ClassDeclaration, "class T {}");
    });

    it("should get single line comment trivia", () => {
      doTest("// test", SyntaxKind.SingleLineCommentTrivia, "// test");
    });

    it("should get multi-line comment trivia", () => {
      doTest("/*a*/", SyntaxKind.MultiLineCommentTrivia, "/*a*/");
    });

    it("should return undefined when it doesn't exist", () => {
      doTest("var t; class T {}", SyntaxKind.InterfaceDeclaration, undefined);
    });
  });

  describe(nameof<StatementedNode>("getStatementByKindOrThrow"), () => {
    function doTest(text: string, kind: SyntaxKind, expectedNodeText: string | undefined) {
      const { sourceFile } = getInfoFromText(text);
      const func = () => sourceFile.getStatementByKindOrThrow(kind);
      if (expectedNodeText == null)
        expect(func).to.throw();
      else
        expect(func()!.getText()).to.equal(expectedNodeText);
    }

    it("should get the statement when it exists", () => {
      doTest("var t; class T {}", SyntaxKind.ClassDeclaration, "class T {}");
    });

    it("should return undefined when it doesn't exist", () => {
      doTest("var t; class T {}", SyntaxKind.InterfaceDeclaration, undefined);
    });
  });

  describe(nameof<StatementedNode>("insertStatements"), () => {
    function doSourceFileTest(
      code: string,
      index: number,
      statements: string | WriterFunction | StatementStructures[],
      expectedLength: number,
      expectedCode: string,
    ) {
      const { sourceFile } = getInfoFromText(code);
      const nodes = sourceFile.insertStatements(index, statements);
      expect(nodes.length).to.equal(expectedLength);
      if (nodes.length > 0)
        expect(nodes[0]).to.be.instanceOf(Node);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should insert statements into an empty source file", () => {
      doSourceFileTest(
        "",
        0,
        "newText;\nsecondText;",
        2,
        "newText;\nsecondText;\n",
      );
    });

    it("should insert statements after a utf-8 bom", () => {
      doSourceFileTest("\uFEFF", 0, "newText;", 1, "newText;\n");
    });

    it("should allow inserting nothing", () => {
      doSourceFileTest("", 0, "", 0, "");
    });

    it("should allow inserting whitespace", () => {
      doSourceFileTest("", 0, "    ", 0, "    \n");
    });

    it("should throw when specifying an invalid index", () => {
      const { sourceFile } = getInfoFromText("");
      expect(() => sourceFile.insertStatements(1, "statements;")).to.throw();
    });

    it("should allow writing", () => {
      const { sourceFile } = getInfoFromText("");
      sourceFile.insertStatements(0, writer => writer.writeLine("statements;"));
      expect(sourceFile.getFullText()).to.equal("statements;\n");
    });

    it("should support passing an array of strings or writer functions and write with newlines", () => {
      const { sourceFile } = getInfoFromText("");
      sourceFile.insertStatements(0, [
        writer => writer.writeLine("statements;"),
        "// other",
        writer => writer.writeLine("test;"),
      ]);
      expect(sourceFile.getFullText()).to.equal("statements;\n// other\ntest;\n");
    });

    it("should insert statements at the beginning of a source file", () => {
      doSourceFileTest(
        "function i() {}",
        0,
        "newText;\nsecondText;",
        2,
        "newText;\nsecondText;\nfunction i() {}",
      );
    });

    it("should insert statements in the middle of a source file", () => {
      doSourceFileTest(
        "function a() {}\nfunction b() {}",
        1,
        "newText;\nsecondText;",
        2,
        "function a() {}\nnewText;\nsecondText;\nfunction b() {}",
      );
    });

    it("should insert statements at the end of a source file", () => {
      doSourceFileTest(
        "function a() {}\nfunction b() {}",
        2,
        "newText;\nsecondText;",
        2,
        "function a() {}\nfunction b() {}\nnewText;\nsecondText;",
      );
    });

    it("should insert structures", () => {
      doSourceFileTest(
        "",
        0,
        [{ kind: StructureKind.Function, name: "f" }],
        1,
        "function f() {\n}\n",
      );
    });

    function doFirstChildTest<T extends Node>(
      code: string,
      index: number,
      statements: string,
      expectedLength: number,
      expectedCode: string,
      kind?: SyntaxKind,
    ) {
      const { sourceFile, firstChild } = getInfoFromTextWithSyntax<T>(code, kind);
      const nodes = (firstChild as any as StatementedNode).insertStatements(index, statements);
      expect(nodes.length).to.equal(expectedLength);
      expect(nodes[0]).to.be.instanceOf(Node);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should insert statements into a function with no body", () => {
      doFirstChildTest<FunctionDeclaration>(
        "function i();\n",
        0,
        "statement;",
        1,
        "function i() {\n    statement;\n}\n",
      );
    });

    it("should insert statements into an empty function", () => {
      doFirstChildTest<FunctionDeclaration>(
        "function i() {\n}\n",
        0,
        "statement;",
        1,
        "function i() {\n    statement;\n}\n",
      );
    });

    it("should insert statements at the beginning and into a function", () => {
      doFirstChildTest<FunctionDeclaration>(
        "function i() {\n    var t;\n    var m;\n}",
        0,
        "newText;\nsecondText;",
        2,
        "function i() {\n    newText;\n    secondText;\n    var t;\n    var m;\n}",
      );
    });

    it("should insert statements in the middle and into a namespace", () => {
      doFirstChildTest<ModuleDeclaration>(
        "namespace n {\n    var t;\n    var m;\n}",
        1,
        "newText;\nsecondText;",
        2,
        "namespace n {\n    var t;\n    newText;\n    secondText;\n    var m;\n}",
      );
    });

    it("should insert statements at the end and into a namespace", () => {
      doFirstChildTest<ModuleDeclaration>(
        "namespace n {\n    var t;\n    var m;\n}",
        2,
        "newText;\nsecondText;",
        2,
        "namespace n {\n    var t;\n    var m;\n    newText;\n    secondText;\n}",
      );
    });

    it("should insert past the file's own indentation when it is not a whole number of levels", () => {
      // the file is indented two spaces and the setting is four, so the body sits at half a level
      const { sourceFile } = getInfoFromText("class C {\n  m() {\n    a();\n  }\n}\n");
      sourceFile.getClassOrThrow("C").getMethodOrThrow("m").insertStatements(0, "b();");
      expect(sourceFile.getFullText()).to.equal("class C {\n  m() {\n      b();\n    a();\n  }\n}\n");
    });

    it("should insert between statements right beside each other", () => {
      doFirstChildTest<FunctionDeclaration>(
        "function i() { var t;var m; }",
        1,
        "newText;",
        1,
        "function i() { var t;\n    newText;var m; }",
      );
    });

    const caseClause = "switch (x) {\n    case 1:\n        x = 0;\n        break;\n}";
    it("should insert statements at the beginning and into a case clase", () => {
      doFirstChildTest<CaseClause>(
        caseClause,
        0,
        "newText;\nsecondText;",
        2,
        "switch (x) {\n    case 1:\n        newText;\n        secondText;\n        x = 0;\n        break;\n}",
        SyntaxKind.CaseClause,
      );
    });

    it("should insert statements in the middle and into a case clause", () => {
      doFirstChildTest<CaseClause>(
        caseClause,
        1,
        "newText;\nsecondText;",
        2,
        "switch (x) {\n    case 1:\n        x = 0;\n        newText;\n        secondText;\n        break;\n}",
        SyntaxKind.CaseClause,
      );
    });

    it("should insert statements at the end and into a case clause", () => {
      doFirstChildTest<CaseClause>(
        caseClause,
        2,
        "newText;\nsecondText;",
        2,
        "switch (x) {\n    case 1:\n        x = 0;\n        break;\n        newText;\n        secondText;\n}",
        SyntaxKind.CaseClause,
      );
    });

    it("should insert into a case clause with a block", () => {
      doFirstChildTest<CaseClause>(
        "switch (x) {\n    case 1: {\n    }\n\n}",
        0,
        "newText;",
        1,
        "switch (x) {\n    case 1: {\n        newText;\n    }\n\n}",
        SyntaxKind.CaseClause,
      );
    });

    const defaultClause = "switch (x) {\n    default:\n        x = 0;\n        break;\n}";
    it("should insert statements at the beginning and into a default clause", () => {
      doFirstChildTest<DefaultClause>(
        defaultClause,
        0,
        "newText;\nsecondText;",
        2,
        "switch (x) {\n    default:\n        newText;\n        secondText;\n        x = 0;\n        break;\n}",
        SyntaxKind.DefaultClause,
      );
    });

    it("should insert statements in the middle and into a default clause", () => {
      doFirstChildTest<DefaultClause>(
        defaultClause,
        1,
        "newText;\nsecondText;",
        2,
        "switch (x) {\n    default:\n        x = 0;\n        newText;\n        secondText;\n        break;\n}",
        SyntaxKind.DefaultClause,
      );
    });

    it("should insert statements at the end and into a default clause", () => {
      doFirstChildTest<DefaultClause>(
        defaultClause,
        2,
        "newText;\nsecondText;",
        2,
        "switch (x) {\n    default:\n        x = 0;\n        break;\n        newText;\n        secondText;\n}",
        SyntaxKind.DefaultClause,
      );
    });

    it("should insert into a default clause with a block", () => {
      doFirstChildTest<CaseClause>(
        "switch (x) {\n    default: {\n    }\n\n}",
        0,
        "newText;",
        1,
        "switch (x) {\n    default: {\n        newText;\n    }\n\n}",
        SyntaxKind.DefaultClause,
      );
    });

    it("should insert statements in a Block", () => {
      const { firstChild } = getInfoFromTextWithSyntax<Block>("function():number{const a = 1, b = true;}", SyntaxKind.Block);
      expect(firstChild.getStatementByKind(SyntaxKind.IfStatement)).equals(undefined);
      firstChild.insertStatements(1, "if(b){return 1;}else {return 2;}");
      expect(firstChild.getStatementByKindOrThrow(SyntaxKind.IfStatement).getText()).equals("if(b){return 1;}else {return 2;}");
    });

    it("should insert comments into a function", () => {
      doFirstChildTest<FunctionDeclaration>(
        "function f() {\n}",
        0,
        "// comment",
        1,
        "function f() {\n    // comment\n}",
      );
    });
  });

  describe(nameof<StatementedNode>("addStatements"), () => {
    function doSourceFileTest(code: string, statements: string, expectedLength: number, expectedCode: string) {
      const { sourceFile } = getInfoFromText(code);
      const nodes = sourceFile.addStatements(statements);
      expect(nodes.length).to.equal(expectedLength);
      expect(nodes[0]).to.be.instanceOf(Node);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should add statements at the end of a source file", () => {
      doSourceFileTest(
        "function a() {}\nfunction b() {}",
        "newText;\nsecondText;",
        2,
        "function a() {}\nfunction b() {}\nnewText;\nsecondText;",
      );
    });

    it("should add past the file's own indentation when it is not a whole number of levels", () => {
      // the file is indented two spaces and the setting is four, so the body sits at half a level
      const { sourceFile } = getInfoFromText("class C {\n  m() {\n    a();\n  }\n}\n");
      sourceFile.getClassOrThrow("C").getMethodOrThrow("m").addStatements("b();");
      expect(sourceFile.getFullText()).to.equal("class C {\n  m() {\n    a();\n      b();\n  }\n}\n");
    });

    it("should add past a plain block's own indentation when it is not a whole number of levels", () => {
      const { sourceFile } = getInfoFromText("function f() {\n  if (true) {\n    a();\n  }\n}\n");
      const ifStatement = sourceFile.getFunctionOrThrow("f").getStatementByKindOrThrow(SyntaxKind.IfStatement);
      (ifStatement.getThenStatement() as any as StatementedNode).addStatements("b();");
      expect(sourceFile.getFullText()).to.equal("function f() {\n  if (true) {\n    a();\n      b();\n  }\n}\n");
    });
  });

  describe(nameof<StatementedNode>("removeStatements"), () => {
    function doSourceFileTest(code: string, range: [number, number], expectedCode: string) {
      const { sourceFile } = getInfoFromText(code);
      sourceFile.removeStatements(range);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should throw when specifying an invalid range", () => {
      const { sourceFile } = getInfoFromText("");
      expect(() => sourceFile.removeStatements([5, 7])).to.throw();
    });

    it("should remove statements at the beginning of a source file", () => {
      doSourceFileTest("function a() {}\nfunction b() {}\nfunction c() {}\n", [0, 1], "function c() {}\n");
    });

    it("should remove when there are comment statements", () => {
      doSourceFileTest("/// <reference path='test.ts' />\n//test", [0, 1], "");
    });

    it("should remove statements in the middle of a source file", () => {
      doSourceFileTest("function a() {}\nfunction b() {}\nfunction c() {}\n", [1, 1], "function a() {}\n\nfunction c() {}\n");
    });

    it("should remove statements at the end source file", () => {
      doSourceFileTest("function a() {}\nfunction b() {}\nfunction c() {}\n", [1, 2], "function a() {}\n");
    });

    it("should remove an if statement", () => {
      doSourceFileTest("if (true) {\n    console.log(6);\n}\n", [0, 0], "");
    });

    it("should preserve a blank line when removing consecutive statements adjacent to or spanning a blank line", () => {
      doSourceFileTest("import a from 'a';\nimport b from 'b';\nimport c from 'c';\n\nconst x = 1;\n", [1, 2], "import a from 'a';\n\nconst x = 1;\n");
      doSourceFileTest("import a from 'a';\nimport b from 'b';\n\nconst c = 1;\nconst d = 2;\n", [1, 2], "import a from 'a';\n\nconst d = 2;\n");
    });

    it("should not preserve blank lines that belonged to a removed body declaration", () => {
      doSourceFileTest("const a = 1;\n\nfunction f() {}\n\nconst b = 2;\n", [1, 1], "const a = 1;\nconst b = 2;\n");
    });

    function doFirstChildTest<T extends Node>(code: string, range: [number, number], expectedCode: string, kind?: SyntaxKind) {
      const { sourceFile, firstChild } = getInfoFromTextWithSyntax<T>(code, kind);
      const nodes = (firstChild as any as StatementedNode).removeStatements(range);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    const caseClause = "switch (x) {\n    case 1:\n        x = 0;\n        y = 1;\n        break;\n}";
    it("should remove statements at the beginning of a case clause", () => {
      doFirstChildTest<CaseClause>(caseClause, [0, 1], "switch (x) {\n    case 1:\n        break;\n}", SyntaxKind.CaseClause);
    });

    it("should remove statements in the middle of a case clause", () => {
      doFirstChildTest<CaseClause>(caseClause, [1, 1], "switch (x) {\n    case 1:\n        x = 0;\n        break;\n}", SyntaxKind.CaseClause);
    });

    it("should remove statements at the end case clause", () => {
      doFirstChildTest<CaseClause>(caseClause, [1, 2], "switch (x) {\n    case 1:\n        x = 0;\n}", SyntaxKind.CaseClause);
    });

    const defaultClause = "switch (x) {\n    default:\n        x = 0;\n        y = 1;\n        break;\n}";
    it("should remove statements at the beginning of a default clause", () => {
      doFirstChildTest<DefaultClause>(defaultClause, [0, 1], "switch (x) {\n    default:\n        break;\n}", SyntaxKind.DefaultClause);
    });

    it("should remove statements in the middle of a default clause", () => {
      doFirstChildTest<DefaultClause>(defaultClause, [1, 1], "switch (x) {\n    default:\n        x = 0;\n        break;\n}", SyntaxKind.DefaultClause);
    });

    it("should remove statements at the end default clause", () => {
      doFirstChildTest<DefaultClause>(defaultClause, [1, 2], "switch (x) {\n    default:\n        x = 0;\n}", SyntaxKind.DefaultClause);
    });

    it("should remove statements in a Block", () => {
      const { firstChild } = getInfoFromTextWithSyntax<Block>("function():number{const a = 1, b = true;}", SyntaxKind.Block);
      expect(firstChild.getStatementByKind(SyntaxKind.VariableStatement)).to.not.be.undefined;
      firstChild.removeStatement(0);
      expect(firstChild.getStatementByKind(SyntaxKind.VariableStatement)).to.be.undefined;
    });
  });

  describe(nameof<StatementedNode>("removeStatement"), () => {
    function doSourceFileTest(code: string, index: number, expectedCode: string) {
      const { sourceFile } = getInfoFromText(code);
      sourceFile.removeStatement(index);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should throw when specifying an invalid index", () => {
      const { sourceFile } = getInfoFromText("class myClass {}");
      expect(() => sourceFile.removeStatement(1)).to.throw();
    });

    it("should remove at the specified index", () => {
      doSourceFileTest("function a() {}\nfunction b() {}\nfunction c() {}\n", 1, "function a() {}\n\nfunction c() {}\n");
    });
  });

  describe(nameof<SourceFile>("getStructure"), () => {
    it("should exclude function overloads that have an implementation and allow round-tripping", () => {
      const code = `function foo(x: number, y: string): void;
function foo(x: number): void;
function foo(x: number, y?: string): void {
    void x;
}
`;
      const { sourceFile, project } = getInfoFromText(code);
      const structure = sourceFile.getStructure();

      expect(structure).to.deep.equal({
        kind: StructureKind.SourceFile,
        statements: [fillStructures.functionDeclaration({
          name: "foo",
          parameters: [{ name: "x", type: "number" }, { name: "y", type: "string", hasQuestionToken: true }],
          returnType: "void",
          statements: ["void x;"],
          overloads: [
            {
              parameters: [{ name: "x", type: "number" }, { name: "y", type: "string" }],
              returnType: "void",
            },
            {
              parameters: [{ name: "x", type: "number" }],
              returnType: "void",
            },
          ],
        })],
      });

      const newSourceFile = project.createSourceFile("newFile.ts", structure);
      expect(newSourceFile.getFullText()).to.equal(code);

      sourceFile.set(structure);
      expect(sourceFile.getFullText()).to.equal(code);
    });

    it("should preserve surrounding statements and order around overloaded functions", () => {
      const code = `const a = 1;

function foo(x: number): void;
function foo(x: string): void;
function foo(x: number | string): void {
    void x;
}

const b = 2;
`;
      const { sourceFile } = getInfoFromText(code);
      const structure = sourceFile.getStructure();

      expect(structure).to.deep.equal({
        kind: StructureKind.SourceFile,
        statements: [
          fillStructures.variableStatement({
            declarationKind: VariableDeclarationKind.Const,
            declarations: [fillStructures.variableDeclaration({
              name: "a",
              initializer: "1",
            })],
          }),
          fillStructures.functionDeclaration({
            name: "foo",
            parameters: [{ name: "x", type: "number | string" }],
            returnType: "void",
            statements: ["void x;"],
            overloads: [
              {
                parameters: [{ name: "x", type: "number" }],
                returnType: "void",
              },
              {
                parameters: [{ name: "x", type: "string" }],
                returnType: "void",
              },
            ],
          }),
          fillStructures.variableStatement({
            declarationKind: VariableDeclarationKind.Const,
            declarations: [fillStructures.variableDeclaration({
              name: "b",
              initializer: "2",
            })],
          }),
        ],
      });

      sourceFile.set(structure);
      expect(sourceFile.getFullText()).to.equal(code);
    });

    it("should exclude function overloads with implementations inside nested namespaces", () => {
      const code = `namespace ns {
    function foo(x: number): void;
    function foo(x: string): void;
    function foo(x: number | string): void {
        void x;
    }
}
`;
      const { sourceFile, project } = getInfoFromText(code);
      const structure = sourceFile.getStructure();

      expect(structure).to.deep.equal({
        kind: StructureKind.SourceFile,
        statements: [fillStructures.moduleDeclaration({
          name: "ns",
          statements: [fillStructures.functionDeclaration({
            name: "foo",
            parameters: [{ name: "x", type: "number | string" }],
            returnType: "void",
            statements: ["void x;"],
            overloads: [
              {
                parameters: [{ name: "x", type: "number" }],
                returnType: "void",
              },
              {
                parameters: [{ name: "x", type: "string" }],
                returnType: "void",
              },
            ],
          })],
        })],
      });

      const newSourceFile = project.createSourceFile("newFile.ts", structure);
      expect(newSourceFile.getFullText()).to.equal(code);
    });

    it("should exclude function overloads with implementations inside another function body", () => {
      const code = `function outer() {
    function inner(x: number): void;
    function inner(x: number): void {
        void x;
    }
}
`;
      const { sourceFile, firstChild } = getInfoFromText<FunctionDeclaration>(code);
      const structure = firstChild.getStructure() as StatementedNodeStructure;

      expect(structure.statements).to.deep.equal([fillStructures.functionDeclaration({
        name: "inner",
        parameters: [{ name: "x", type: "number" }],
        returnType: "void",
        statements: ["void x;"],
        overloads: [
          {
            parameters: [{ name: "x", type: "number" }],
            returnType: "void",
          },
        ],
      })]);

      sourceFile.set(sourceFile.getStructure());
      expect(sourceFile.getFullText()).to.equal(code);
    });

    it("should preserve ambient function overloads when there is no implementation", () => {
      const { sourceFile } = getInfoFromText("declare function foo(x: number): void;\ndeclare function foo(x: string): void;\n");

      expect(sourceFile.getStructure()).to.deep.equal({
        kind: StructureKind.SourceFile,
        statements: [
          fillStructures.functionDeclaration({
            hasDeclareKeyword: true,
            name: "foo",
            parameters: [{ name: "x", type: "number" }],
            returnType: "void",
            statements: undefined,
          }),
          fillStructures.functionDeclaration({
            hasDeclareKeyword: true,
            name: "foo",
            parameters: [{ name: "x", type: "string" }],
            returnType: "void",
            statements: undefined,
          }),
        ],
      });
    });

    it("should preserve bodyless function overloads in a declaration file", () => {
      const { sourceFile } = getInfoFromText(
        "function foo(x: number): void;\nfunction foo(x: string): void;\n",
        { isDefinitionFile: true },
      );

      expect(sourceFile.getStructure()).to.deep.equal({
        kind: StructureKind.SourceFile,
        statements: [
          fillStructures.functionDeclaration({
            name: "foo",
            parameters: [{ name: "x", type: "number" }],
            returnType: "void",
            statements: undefined,
          }),
          fillStructures.functionDeclaration({
            name: "foo",
            parameters: [{ name: "x", type: "string" }],
            returnType: "void",
            statements: undefined,
          }),
        ],
      });
    });

    it("should preserve function overloads without implementations in a declare namespace", () => {
      const { sourceFile } = getInfoFromText(
        "declare namespace ns {\n    function foo(x: number): void;\n    function foo(x: string): void;\n}\n",
      );

      expect(sourceFile.getStructure()).to.deep.equal({
        kind: StructureKind.SourceFile,
        statements: [fillStructures.moduleDeclaration({
          hasDeclareKeyword: true,
          name: "ns",
          statements: [
            fillStructures.functionDeclaration({
              name: "foo",
              parameters: [{ name: "x", type: "number" }],
              returnType: "void",
              statements: undefined,
            }),
            fillStructures.functionDeclaration({
              name: "foo",
              parameters: [{ name: "x", type: "string" }],
              returnType: "void",
              statements: undefined,
            }),
          ],
        })],
      });
    });

    it("should preserve bodyless function overloads without an implementation in a source file", () => {
      const { sourceFile } = getInfoFromText("function foo(x: number): void;\nfunction foo(x: string): void;\n");

      expect(sourceFile.getStructure()).to.deep.equal({
        kind: StructureKind.SourceFile,
        statements: [
          fillStructures.functionDeclaration({
            name: "foo",
            parameters: [{ name: "x", type: "number" }],
            returnType: "void",
            statements: undefined,
          }),
          fillStructures.functionDeclaration({
            name: "foo",
            parameters: [{ name: "x", type: "string" }],
            returnType: "void",
            statements: undefined,
          }),
        ],
      });
    });

    it("should return import equals declaration structures in statements and round-trip via set", () => {
      const code = `import a = require("./a");\nexport import type b = Ns.B;\n`;
      const { sourceFile } = getInfoFromText(code);
      const structure = sourceFile.getStructure();

      expect(structure).to.deep.equal({
        kind: StructureKind.SourceFile,
        statements: [
          {
            kind: StructureKind.ImportEquals,
            docs: [],
            isExported: false,
            isDefaultExport: false,
            isTypeOnly: false,
            name: "a",
            moduleReference: `require("./a")`,
          },
          {
            kind: StructureKind.ImportEquals,
            docs: [],
            isExported: true,
            isDefaultExport: false,
            isTypeOnly: true,
            name: "b",
            moduleReference: "Ns.B",
          },
        ],
      });

      sourceFile.set(structure);
      expect(sourceFile.getFullText()).to.equal(code);
    });
  });

  describe(nameof<FunctionDeclaration>("getStructure"), () => {
    describe("BodyableNode", () => {
      function doBodyableTest(startCode: string, statements: StatementStructures[] | undefined) {
        const { firstChild } = getInfoFromText<FunctionDeclaration>(startCode);
        const structure = firstChild.getStructure() as StatementedNodeStructure;

        if (statements == null)
          expect(structure.hasOwnProperty(nameof<StatementedNodeStructure>("statements"))).to.be.true;

        expect(structure.statements).to.deep.equal(statements);
      }

      it("should get the body text when there is none", () => {
        doBodyableTest("function test();", undefined);
      });

      it("should get the body text when there is a lot of whitespace", () => {
        doBodyableTest("function test() {\n   \t\n\r\n   \t}", []);
      });

      it("should get the body text without indentation", () => {
        doBodyableTest("function test() {\n    export class Test {\n        prop: string;\n    }\n}\n}", [fillStructures.classDeclaration({
          name: "Test",
          isExported: true,
          properties: [fillStructures.property({
            name: "prop",
            type: "string",
          })],
        })]);
      });
    });
  });

  describe(nameof<SourceFile>("set"), () => {
    function doTest(startingCode: string, structure: StatementedNodeStructure, expectedCode: string) {
      const { sourceFile } = getInfoFromText(startingCode);
      sourceFile.set(structure);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should do nothing when undefined for a non-bodyable node (source file)", () => {
      const code = "function myFunction() {\n}";
      doTest(code, { statements: undefined }, code);
    });

    it("should remove the statements when empty", () => {
      const code = "function myFunction() {\n}";
      doTest(code, { statements: [] }, "");
    });

    it("should set statements specified", () => {
      const code = "function myFunction() {\n}";
      doTest(code, {
        statements: [
          {
            kind: StructureKind.ImportEquals,
            name: "dep",
            moduleReference: `require("./dep")`,
          },
          "var myVar;",
          writer => writer.writeLine("console.log;"),
          {
            kind: StructureKind.Class,
            name: "MyClass",
          },
        ],
      }, `import dep = require("./dep");\nvar myVar;\nconsole.log;\n\nclass MyClass {\n}\n`);
    });

    it("should support providing just a string", () => {
      doTest("", { statements: "1;" }, "1;\n");
    });

    it("should support providing just a writer function", () => {
      doTest("", { statements: writer => writer.write("1;") }, "1;\n");
    });

    describe("BodyableNode", () => {
      function doBodyableTest(startingCode: string, structure: StatementedNodeStructure, expectedCode: string) {
        const { sourceFile, firstChild } = getInfoFromText<FunctionDeclaration>(startingCode);
        firstChild.set(structure);
        expect(sourceFile.getFullText()).to.equal(expectedCode);
      }

      it("should set the text of a function when using a string", () => {
        doBodyableTest("function myFunction() {\n}", { statements: ["var myVar;"] }, "function myFunction() {\n    var myVar;\n}");
      });

      it("should set the text of a function when using a writer", () => {
        doBodyableTest(
          "function myFunction() {\n}",
          { statements: [writer => writer.writeLine("var myVar;")] },
          "function myFunction() {\n    var myVar;\n}",
        );
      });

      it("should remove the body when it's undefined", () => {
        doBodyableTest("function myFunction() {\n}", { statements: undefined }, "function myFunction();");
      });

      it("should not remove the body when the property doesn't exist", () => {
        doBodyableTest("function myFunction() {\n}", {}, "function myFunction() {\n}");
      });
    });
  });
});
