import { errors, nameof, NewLineKind, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { IfStatement, Node, Statement } from "../../../../compiler";
import { IndentationText } from "../../../../options";
import { getInfoFromText, GetInfoFromTextOptions, getInfoFromTextWithDescendant } from "../../testHelpers";

function getStatement(text: string) {
  return getInfoFromTextWithDescendant<IfStatement>(text, SyntaxKind.IfStatement).descendant;
}

function getIfStatements(text: string, opts?: GetInfoFromTextOptions) {
  const { project, sourceFile } = getInfoFromText(text, opts);
  return { project, sourceFile, ifStatements: sourceFile.getDescendantsOfKind(SyntaxKind.IfStatement) };
}

describe("IfStatement", () => {
  const expression = "1 + 2 === 3";
  const thenStatement = "{ x = 1; }";
  const elseStatement = "{ x = 2; }";
  const statement = `if (${expression}) ${thenStatement} else ${elseStatement}`;

  describe(nameof<IfStatement>("getExpression"), () => {
    function doTest(text: string, expectedText: string) {
      const ifStatement = getStatement(text);
      expect(ifStatement.getExpression().getText()).to.equal(expectedText);
    }

    it("should get the correct expression", () => {
      doTest(statement, expression);
    });
  });

  describe(nameof<IfStatement>("getThenStatement"), () => {
    function doTest(text: string, expectedText: string) {
      const ifStatement = getStatement(text);
      expect(ifStatement.getThenStatement().getText()).to.equal(expectedText);
    }

    it("should get the correct then statement", () => {
      doTest(statement, thenStatement);
    });
  });

  describe(nameof<IfStatement>("getElseStatement"), () => {
    function doTest(text: string, expectedText: string | undefined) {
      const ifStatement = getStatement(text);
      const value = ifStatement.getElseStatement();
      expect(value?.getText()).to.equal(expectedText);
    }

    it("should get the correct else statement", () => {
      doTest(statement, elseStatement);
    });

    it("should get the correct undefined else statement", () => {
      doTest("if (x) { x = 2 }", undefined);
    });
  });

  describe(nameof<IfStatement>("getElseStatementOrThrow"), () => {
    it("should get the else statement when it exists", () => {
      const ifStatement = getStatement(statement);
      expect(ifStatement.getElseStatementOrThrow().getText()).to.equal(elseStatement);
    });

    it("should get the else-if statement when it exists", () => {
      const ifStatement = getStatement("if (a) { x(); } else if (b) { y(); }");
      const elseStmt = ifStatement.getElseStatementOrThrow();
      expect(Node.isIfStatement(elseStmt)).to.be.true;
      expect(elseStmt.getText()).to.equal("if (b) { y(); }");
    });

    it("should throw with the default message when there is no else statement", () => {
      const ifStatement = getStatement("if (a) { x(); }");
      expect(() => ifStatement.getElseStatementOrThrow()).to.throw(errors.InvalidOperationError, "Expected to find an else statement.");
    });

    it("should throw with a custom message or message factory when there is no else statement", () => {
      const ifStatement = getStatement("if (a) { x(); }");
      expect(() => ifStatement.getElseStatementOrThrow("custom error")).to.throw(errors.InvalidOperationError, "custom error");
      expect(() => ifStatement.getElseStatementOrThrow(() => "lazy error")).to.throw(errors.InvalidOperationError, "lazy error");
    });
  });

  describe(nameof<IfStatement>("isElseIf"), () => {
    it("should return false for a standalone if statement", () => {
      const ifStatement = getStatement("if (a) { x(); }");
      expect(ifStatement.isElseIf()).to.be.false;
    });

    it("should return true for chained else-if statements and false for the root", () => {
      const { ifStatements } = getIfStatements("if (a) {\n} else if (b) {\n} else if (c) {\n} else {\n}");
      expect(ifStatements.map(s => s.isElseIf())).to.deep.equal([false, true, true]);
    });

    it("should return false for an if statement nested as a then statement or inside a block", () => {
      const { ifStatements } = getIfStatements("if (a) if (b) { if (c) x(); }");
      expect(ifStatements.map(s => s.isElseIf())).to.deep.equal([false, false, false]);
    });

    it("should return true when else and if are on separate lines", () => {
      const { ifStatements } = getIfStatements("if (a)\n    x();\nelse\n    if (b)\n        y();");
      expect(ifStatements.map(s => s.isElseIf())).to.deep.equal([false, true]);
    });
  });

  describe(nameof<IfStatement>("getElseIfStatements"), () => {
    it("should return an empty array when there is no else statement", () => {
      expect(getStatement("if (a) { x(); }").getElseIfStatements()).to.deep.equal([]);
    });

    it("should return an empty array when there is only a non-if else statement", () => {
      expect(getStatement("if (a) { x(); } else { y(); }").getElseIfStatements()).to.deep.equal([]);
    });

    it("should return all chained else-if statements following the current if statement", () => {
      const { ifStatements } = getIfStatements("if (a) { w(); } else if (b) { x(); } else if (c) { y(); } else { z(); }");
      expect(ifStatements[0].getElseIfStatements()).to.deep.equal([ifStatements[1], ifStatements[2]]);
      expect(ifStatements[1].getElseIfStatements()).to.deep.equal([ifStatements[2]]);
      expect(ifStatements[2].getElseIfStatements()).to.deep.equal([]);
    });
  });

  describe(nameof<IfStatement>("setThenStatement"), () => {
    it("should replace a block then statement with another block and preserve sibling nodes", () => {
      const { sourceFile, ifStatements } = getIfStatements("if (a) {\n    x();\n} else {\n    y();\n}\n");
      const ifStmt = ifStatements[0];
      const expr = ifStmt.getExpression();
      const oldThen = ifStmt.getThenStatement();
      const elseStmt = ifStmt.getElseStatementOrThrow();

      const result = ifStmt.setThenStatement("{\n    z();\n}");
      expect(result).to.equal(ifStmt);
      expect(sourceFile.getFullText()).to.equal("if (a) {\n    z();\n} else {\n    y();\n}\n");
      expect(ifStmt.wasForgotten()).to.be.false;
      expect(expr.wasForgotten()).to.be.false;
      expect(elseStmt.wasForgotten()).to.be.false;
      expect(oldThen.wasForgotten()).to.be.true;
      expect(ifStmt.getThenStatement().getText()).to.equal("{\n    z();\n}");
      expect(ifStmt.getElseStatement()).to.equal(elseStmt);
    });

    it("should replace a block then statement with a single statement with semicolon", () => {
      const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); } else { y(); }\n");
      ifStatements[0].setThenStatement("doSomething();");
      expect(sourceFile.getFullText()).to.equal("if (a) doSomething(); else { y(); }\n");
      expect(ifStatements[0].wasForgotten()).to.be.false;
      expect(ifStatements[0].getThenStatement().getText()).to.equal("doSomething();");
    });

    it("should insert a newline before a same-line else when setting a statement without a semicolon", () => {
      const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); } else { y(); }\n");
      const elseStmt = ifStatements[0].getElseStatementOrThrow();
      ifStatements[0].setThenStatement("doSomething()");
      expect(sourceFile.getFullText()).to.equal("if (a) doSomething()\nelse { y(); }\n");
      expect(ifStatements[0].wasForgotten()).to.be.false;
      expect(elseStmt.wasForgotten()).to.be.false;
      expect(ifStatements[0].getThenStatement().getText()).to.equal("doSomething()");
    });

    it("should indent the inserted newline before else when inside an indented block", () => {
      const { sourceFile, ifStatements } = getIfStatements("function f() {\n    if (a) {\n        x();\n    } else {\n        y();\n    }\n}\n");
      ifStatements[0].setThenStatement("doSomething()");
      expect(sourceFile.getFullText()).to.equal("function f() {\n    if (a) doSomething()\n    else {\n        y();\n    }\n}\n");
    });

    it("should handle statements like return, break, and nested if-else without semicolons before else", () => {
      {
        const { sourceFile, ifStatements } = getIfStatements("function f(a: boolean) {\n    if (a) { return 0; } else { return 2; }\n}\n", {
          includeLibDts: true,
        });
        ifStatements[0].setThenStatement("return 1");
        expect(sourceFile.getFullText()).to.equal("function f(a: boolean) {\n    if (a) return 1\n    else { return 2; }\n}\n");
        expect(sourceFile.getPreEmitDiagnostics()).to.have.lengthOf(0);
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("while (true) { if (true) { continue; } else { break; } }\n", {
          includeLibDts: true,
        });
        ifStatements[0].setThenStatement("break");
        expect(sourceFile.getFullText()).to.equal("while (true) { if (true) break\nelse { break; } }\n");
        expect(sourceFile.getPreEmitDiagnostics()).to.have.lengthOf(0);
      }
      {
        const { sourceFile, ifStatements } = getIfStatements(
          "declare const a: boolean, b: boolean;\ndeclare function x(): void;\ndeclare function y(): void;\ndeclare function z(): void;\nif (a) { x(); } else { z(); }\n",
          { includeLibDts: true },
        );
        ifStatements[0].setThenStatement("if (b) x(); else y()");
        expect(sourceFile.getFullText()).to.equal(
          "declare const a: boolean, b: boolean;\ndeclare function x(): void;\ndeclare function y(): void;\ndeclare function z(): void;\nif (a) if (b) x(); else y()\nelse { z(); }\n",
        );
        expect(sourceFile.getPreEmitDiagnostics()).to.have.lengthOf(0);
      }
    });

    it("should not insert an unnecessary newline before else for statements that do not require one", () => {
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); } else { y(); }\n");
        ifStatements[0].setThenStatement("do {} while (c)");
        expect(sourceFile.getFullText()).to.equal("if (a) do {} while (c) else { y(); }\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); } else { y(); }\n");
        ifStatements[0].setThenStatement(";");
        expect(sourceFile.getFullText()).to.equal("if (a) ; else { y(); }\n");
      }
    });

    it("should add a space after closing paren when replacing a tight block with a single statement", () => {
      const { sourceFile, ifStatements } = getIfStatements("if (a){ x(); }\n");
      ifStatements[0].setThenStatement("doSomething();");
      expect(sourceFile.getFullText()).to.equal("if (a) doSomething();\n");
    });

    it("should support writer functions with proper indentation inside nested blocks", () => {
      const { sourceFile, ifStatements } = getIfStatements("function f() {\n    if (a) {\n        x();\n    }\n}\n");
      ifStatements[0].setThenStatement(writer =>
        writer.block(() => {
          writer.writeLine("const v = 1;");
          writer.writeLine("use(v);");
        })
      );
      expect(sourceFile.getFullText()).to.equal("function f() {\n    if (a) {\n        const v = 1;\n        use(v);\n    }\n}\n");
    });

    it("should preserve multi-line template literal contents without extra indentation", () => {
      const { sourceFile, ifStatements } = getIfStatements("function f() {\n    if (a) {\n        x();\n    }\n}\n");
      ifStatements[0].setThenStatement("{\n    const s = `a\nb`;\n}");
      expect(sourceFile.getFullText()).to.equal("function f() {\n    if (a) {\n        const s = `a\nb`;\n    }\n}\n");
    });

    it("should replace a single statement on a new line with a multi-line statement aligned to its line", () => {
      const { sourceFile, ifStatements } = getIfStatements("function f() {\n    if (a)\n        x();\n}\n");
      ifStatements[0].setThenStatement("foo(\n    1\n);");
      expect(sourceFile.getFullText()).to.equal("function f() {\n    if (a)\n        foo(\n            1\n        );\n}\n");
    });

    it("should replace a then statement on an else-if branch while preserving the chain", () => {
      const { sourceFile, ifStatements } = getIfStatements(
        "function f() {\n    if (a) {\n        w();\n    } else if (b) {\n        x();\n    } else {\n        y();\n    }\n}\n",
      );
      const ifA = ifStatements[0];
      const ifB = ifStatements[1];
      const elseY = ifB.getElseStatementOrThrow();

      ifB.setThenStatement(writer => writer.block(() => writer.write("z();")));
      expect(sourceFile.getFullText()).to.equal(
        "function f() {\n    if (a) {\n        w();\n    } else if (b) {\n        z();\n    } else {\n        y();\n    }\n}\n",
      );
      expect(ifA.wasForgotten()).to.be.false;
      expect(ifB.wasForgotten()).to.be.false;
      expect(elseY.wasForgotten()).to.be.false;
    });

    it("should handle trailing single-line comments before else and before same-line following tokens", () => {
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); } else { y(); }\n");
        ifStatements[0].setThenStatement("doSomething(); // done");
        expect(sourceFile.getFullText()).to.equal("if (a) doSomething(); // done\nelse { y(); }\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("{ if (a) { x(); } }\n");
        ifStatements[0].setThenStatement("doSomething(); // done");
        expect(sourceFile.getFullText()).to.equal("{ if (a) doSomething(); // done\n}\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); } /* multi\nline */\n// next\nfoo();\n");
        const nextComment = sourceFile.getStatementsWithComments()[1];
        const fooStmt = sourceFile.getStatements()[1];
        ifStatements[0].setThenStatement("doSomething(); // done");
        expect(sourceFile.getFullText()).to.equal("if (a) doSomething(); // done\n/* multi\nline */\n// next\nfoo();\n");
        expect(ifStatements[0].wasForgotten()).to.be.false;
        expect(nextComment.wasForgotten()).to.be.false;
        expect(fooStmt.wasForgotten()).to.be.false;
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); } /** doc */\nfoo();\n");
        const fooStmt = sourceFile.getStatements()[1];
        const fooCall = fooStmt.getFirstDescendantOrThrow();
        ifStatements[0].setThenStatement("doSomething(); // done");
        expect(sourceFile.getFullText()).to.equal("if (a) doSomething(); // done\n/** doc */\nfoo();\n");
        expect(ifStatements[0].wasForgotten()).to.be.false;
        expect(fooStmt.wasForgotten()).to.be.false;
        expect(fooCall.wasForgotten()).to.be.false;
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); } /** doc */\n/** doc2 */\nfoo();\n");
        const fooStmt = sourceFile.getStatements()[1];
        const doc2 = fooStmt.getChildrenOfKind(SyntaxKind.JSDoc)[0];
        const fooCall = fooStmt.getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression);
        ifStatements[0].setThenStatement("doSomething(); // done");
        expect(sourceFile.getFullText()).to.equal("if (a) doSomething(); // done\n/** doc */\n/** doc2 */\nfoo();\n");
        expect(fooStmt.wasForgotten()).to.be.false;
        expect(doc2.wasForgotten()).to.be.false;
        expect(fooCall.wasForgotten()).to.be.false;
        expect(fooStmt.getChildrenOfKind(SyntaxKind.JSDoc).map(d => d.getText())).to.deep.equal(["/** doc */", "/** doc2 */"]);
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); } /** doc */\n// comment\nfoo();\n");
        const commentStmt = sourceFile.getStatementsWithComments()[1];
        const fooStmt = sourceFile.getStatements()[1];
        const fooCall = fooStmt.getFirstDescendantOrThrow();
        ifStatements[0].setThenStatement("doSomething(); // done");
        expect(sourceFile.getFullText()).to.equal("if (a) doSomething(); // done\n/** doc */\n// comment\nfoo();\n");
        expect(commentStmt.wasForgotten()).to.be.true;
        expect(fooStmt.wasForgotten()).to.be.false;
        expect(fooCall.wasForgotten()).to.be.false;
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); } /* c1 */ /** doc */\n// comment\nfoo();\n");
        const commentStmt = sourceFile.getStatementsWithComments()[1];
        const fooStmt = sourceFile.getStatements()[1];
        const fooCall = fooStmt.getFirstDescendantOrThrow();
        ifStatements[0].setThenStatement("doSomething(); // done");
        expect(sourceFile.getFullText()).to.equal("if (a) doSomething(); // done\n/* c1 */ /** doc */\n// comment\nfoo();\n");
        expect(ifStatements[0].wasForgotten()).to.be.false;
        expect(commentStmt.wasForgotten()).to.be.false;
        expect(fooStmt.wasForgotten()).to.be.false;
        expect(fooCall.wasForgotten()).to.be.false;
        expect(fooStmt.getChildrenOfKind(SyntaxKind.JSDoc).map(d => d.getText())).to.deep.equal(["/** doc */"]);
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); } /** doc */\n/** eofDoc */\n");
        sourceFile.getDescendants();
        const eofToken = sourceFile.getLastChildByKindOrThrow(SyntaxKind.EndOfFileToken);
        const eofDoc = eofToken.getChildrenOfKind(SyntaxKind.JSDoc)[0];
        ifStatements[0].setThenStatement("doSomething(); // done");
        expect(sourceFile.getFullText()).to.equal("if (a) doSomething(); // done\n/** doc */\n/** eofDoc */\n");
        expect(ifStatements[0].wasForgotten()).to.be.false;
        expect(eofToken.wasForgotten()).to.be.false;
        expect(eofDoc.wasForgotten()).to.be.false;
        expect(eofToken.getChildrenOfKind(SyntaxKind.JSDoc).map(d => d.getText())).to.deep.equal(["/** doc */", "/** eofDoc */"]);
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); }else { y(); }\n");
        ifStatements[0].setThenStatement("doSomething()");
        expect(sourceFile.getFullText()).to.equal("if (a) doSomething()\nelse { y(); }\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); } foo();\n");
        ifStatements[0].setThenStatement("doSomething()");
        expect(sourceFile.getFullText()).to.equal("if (a) doSomething()\nfoo();\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("{ if (a) { x(); } }\n");
        ifStatements[0].setThenStatement("doSomething()");
        expect(sourceFile.getFullText()).to.equal("{ if (a) doSomething() }\n");
      }
    });

    it("should terminate unsemicoloned statements when followed by ASI-continuation tokens or semicolons", () => {
      const cases: [string, string, string, { isJsx?: boolean }?][] = [
        ["if (a) { x(); }\n(foo());\n", "bar()", "if (a) bar();\n(foo());\n"],
        ["if (a) { x(); } (foo());\n", "bar()", "if (a) bar(); (foo());\n"],
        ["if (a) { x(); }\n[1];\n", "bar()", "if (a) bar();\n[1];\n"],
        ["if (a) { x(); }\n`tpl`;\n", "bar()", "if (a) bar();\n`tpl`;\n"],
        ["if (a) { x(); }\n/re/.test(s);\n", "bar()", "if (a) bar();\n/re/.test(s);\n"],
        ["if (a) { x(); }\n+x;\n", "bar()", "if (a) bar();\n+x;\n"],
        ["if (a) { x(); }\n-x;\n", "bar()", "if (a) bar();\n-x;\n"],
        ["if (a) { x(); }\n<T>x;\n", "bar()", "if (a) bar();\n<T>x;\n"],
        ["if (a) { x(); }\n<div />;\n", "bar()", "if (a) bar();\n<div />;\n", { isJsx: true }],
        ["if (a) { x(); }\n/* comment */\n(foo());\n", "bar()", "if (a) bar();\n/* comment */\n(foo());\n"],
        ["if (a) { x(); };\n", "bar()", "if (a) bar();;\n"],
        ["if (a) { x(); }\n;\n", "bar()", "if (a) bar();\n;\n"],
        ["if (a) { x(); };\n", "do { x(); } while (b)", "if (a) do { x(); } while (b);;\n"],
        ["if (a) { x(); }\n;\n", "do { x(); } while (b)", "if (a) do { x(); } while (b);\n;\n"],
        ["if (a) { x(); }\n(foo());\n", "bar() // done", "if (a) bar(); // done\n(foo());\n"],
        ["if (a) { x(); } (foo());\n", "bar() // done", "if (a) bar(); // done\n(foo());\n"],
        ["if (a) { x(); }\n++x;\n", "bar()", "if (a) bar()\n++x;\n"],
        ["if (a) { x(); } ++x;\n", "bar()", "if (a) bar()\n++x;\n"],
      ];

      for (const [input, replacement, expected, opts] of cases) {
        const { sourceFile, ifStatements } = getIfStatements(input, opts);
        const siblingStmt = sourceFile.getStatements()[1];
        ifStatements[0].setThenStatement(replacement);
        expect(sourceFile.getFullText()).to.equal(expected);
        expect(ifStatements[0].wasForgotten()).to.be.false;
        expect(siblingStmt.wasForgotten()).to.be.false;
        expect(sourceFile.getStatements()).to.have.lengthOf(2);
      }
    });

    it("should preserve surrounding comments", () => {
      const { sourceFile, ifStatements } = getIfStatements("if (a) /* before */ { x(); } /* after */ else { y(); }\n");
      ifStatements[0].setThenStatement("doSomething();");
      expect(sourceFile.getFullText()).to.equal("if (a) /* before */ doSomething(); /* after */ else { y(); }\n");
    });

    it("should not reparse when setting the same then statement text", () => {
      const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); }\n");
      const originalCompilerNode = sourceFile.compilerNode;
      const originalThen = ifStatements[0].getThenStatement();

      expect(ifStatements[0].setThenStatement("{ x(); }")).to.equal(ifStatements[0]);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
      expect(originalThen.wasForgotten()).to.be.false;

      expect(ifStatements[0].setThenStatement(writer => writer.writeLine("{ x(); }"))).to.equal(ifStatements[0]);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
      expect(originalThen.wasForgotten()).to.be.false;
    });

    it("should work inside generator functions, top-level ES modules, and TSX files", () => {
      {
        const { sourceFile, ifStatements } = getIfStatements("function* g(a: boolean) {\n    if (a) { yield 1; } else { yield 2; }\n}\n", {
          includeLibDts: true,
        });
        ifStatements[0].setThenStatement("yield 3");
        expect(sourceFile.getFullText()).to.equal("function* g(a: boolean) {\n    if (a) yield 3\n    else { yield 2; }\n}\n");
        expect(sourceFile.getPreEmitDiagnostics()).to.have.lengthOf(0);
      }
      {
        const { sourceFile, ifStatements } = getIfStatements(
          "export {};\ndeclare const a: boolean;\ndeclare function foo(): Promise<void>;\nif (a) { void 0; }\n",
          { includeLibDts: true },
        );
        ifStatements[0].setThenStatement("await\nfoo();");
        expect(sourceFile.getFullText()).to.equal(
          "export {};\ndeclare const a: boolean;\ndeclare function foo(): Promise<void>;\nif (a) await\nfoo();\n",
        );
        expect(sourceFile.getPreEmitDiagnostics()).to.have.lengthOf(0);
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); }", { isJsx: true });
        ifStatements[0].setThenStatement("render(<div />);");
        expect(sourceFile.getFullText()).to.equal("if (a) render(<div />);");
      }
    });

    it("should reject top-level await syntax inside class static blocks", () => {
      for (
        const code of [
          "async function f() {\n    class C {\n        static {\n            if (a) { x(); }\n        }\n    }\n}\n",
          "export {};\nclass C {\n    static {\n        if (a) { x(); }\n    }\n}\n",
        ]
      ) {
        const { sourceFile, ifStatements } = getIfStatements(code);
        expect(() => ifStatements[0].setThenStatement("await\nfoo();")).to.throw(errors.InvalidOperationError);
        expect(sourceFile.getFullText()).to.equal(code);
      }
    });

    it("should preserve CRLF line endings when inserting a newline before else", () => {
      const { project, sourceFile, ifStatements } = getIfStatements("if (a) { x(); } else { y(); }\r\n");
      project.manipulationSettings.set({ newLineKind: NewLineKind.CarriageReturnLineFeed });
      ifStatements[0].setThenStatement("doSomething()");
      expect(sourceFile.getFullText()).to.equal("if (a) doSomething()\r\nelse { y(); }\r\n");
    });

    it("should throw on empty or whitespace input without modifying the source file", () => {
      const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); }");
      const originalCompilerNode = sourceFile.compilerNode;

      expect(() => ifStatements[0].setThenStatement("")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => ifStatements[0].setThenStatement("   \n  ")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => ifStatements[0].setThenStatement(writer => writer.write(""))).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
    });

    it("should throw when given multiple statements, comment-only, or malformed syntax without modifying the source file", () => {
      const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); }");
      const originalCompilerNode = sourceFile.compilerNode;

      expect(() => ifStatements[0].setThenStatement("x(); y();")).to.throw(errors.InvalidOperationError);
      expect(() => ifStatements[0].setThenStatement("{ x(); };")).to.throw(errors.InvalidOperationError);
      expect(() => ifStatements[0].setThenStatement("/* comment */")).to.throw(errors.InvalidOperationError);
      expect(() => ifStatements[0].setThenStatement("/* unclosed")).to.throw(errors.InvalidOperationError);
      expect(() => ifStatements[0].setThenStatement("if (b) x(); )")).to.throw(errors.InvalidOperationError);
      expect(() => ifStatements[0].setThenStatement("x(); y(); )")).to.throw(errors.InvalidOperationError);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
    });

    it("should throw on dangling-else hazards when this if statement has an else clause", () => {
      const danglingStatements = [
        "if (b) z();",
        "while (c) if (b) z();",
        "for (;;) if (b) z();",
        "for (const k in o) if (b) z();",
        "for (const k of o) if (b) z();",
        "label: if (b) z();",
        "if (b) x(); else if (c) y();",
        "if (b) if (c) x(); else y();",
      ];

      for (const candidate of danglingStatements) {
        const text = "if (a) { x(); } else { y(); }\n";
        const { sourceFile, ifStatements } = getIfStatements(text);
        expect(() => ifStatements[0].setThenStatement(candidate))
          .to.throw(errors.InvalidOperationError, "Cannot set the then statement because this if statement's else clause would belong to the new statement.");
        expect(sourceFile.getFullText()).to.equal(text);
      }
    });

    it("should allow unbraced if statements when there is no else clause or when the inner if is closed", () => {
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); }\n");
        ifStatements[0].setThenStatement("if (b) z();");
        expect(sourceFile.getFullText()).to.equal("if (a) if (b) z();\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); } else { y(); }\n");
        ifStatements[0].setThenStatement("{ if (b) z(); }");
        expect(sourceFile.getFullText()).to.equal("if (a) { if (b) z(); } else { y(); }\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); } else { y(); }\n");
        ifStatements[0].setThenStatement("if (b) w(); else z();");
        expect(sourceFile.getFullText()).to.equal("if (a) if (b) w(); else z(); else { y(); }\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); } else { y(); }\n");
        ifStatements[0].setThenStatement("do if (b) z(); while (c);");
        expect(sourceFile.getFullText()).to.equal("if (a) do if (b) z(); while (c); else { y(); }\n");
      }
    });
  });

  describe(nameof<IfStatement>("setElseStatement"), () => {
    it("should replace an existing block else statement and preserve sibling nodes", () => {
      const { sourceFile, ifStatements } = getIfStatements("if (a) {\n    x();\n} else {\n    y();\n}\n");
      const ifStmt = ifStatements[0];
      const expr = ifStmt.getExpression();
      const thenStmt = ifStmt.getThenStatement();
      const oldElse = ifStmt.getElseStatementOrThrow();

      const result = ifStmt.setElseStatement(writer => writer.block(() => writer.write("z();")));
      expect(result).to.equal(ifStmt);
      expect(sourceFile.getFullText()).to.equal("if (a) {\n    x();\n} else {\n    z();\n}\n");
      expect(ifStmt.wasForgotten()).to.be.false;
      expect(expr.wasForgotten()).to.be.false;
      expect(thenStmt.wasForgotten()).to.be.false;
      expect(oldElse.wasForgotten()).to.be.true;
      expect(ifStmt.getElseStatementOrThrow().getText()).to.equal("{\n    z();\n}");
    });

    it("should replace an existing else statement with an else-if statement", () => {
      const { sourceFile, ifStatements } = getIfStatements("function f() {\n    if (a) {\n        x();\n    } else {\n        y();\n    }\n}\n");
      ifStatements[0].setElseStatement("if (b) {\n    z();\n}");
      expect(sourceFile.getFullText()).to.equal(
        "function f() {\n    if (a) {\n        x();\n    } else if (b) {\n        z();\n    }\n}\n",
      );
      expect(Node.isIfStatement(ifStatements[0].getElseStatement())).to.be.true;
    });

    it("should replace an existing else-if chain when called on the root if statement", () => {
      const { sourceFile, ifStatements } = getIfStatements("if (a) { w(); } else if (b) { x(); } else { y(); }\n");
      const ifB = ifStatements[1];
      ifStatements[0].setElseStatement("{ z(); }");
      expect(sourceFile.getFullText()).to.equal("if (a) { w(); } else { z(); }\n");
      expect(ifB.wasForgotten()).to.be.true;
      expect(ifStatements[0].wasForgotten()).to.be.false;
    });

    it("should add a space after else when original had no space before a block", () => {
      const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); } else{ y(); }\n");
      ifStatements[0].setElseStatement("doSomething();");
      expect(sourceFile.getFullText()).to.equal("if (a) { x(); } else doSomething();\n");
    });

    it("should add an else statement to a multi-line block if statement", () => {
      const { sourceFile, ifStatements } = getIfStatements("function f() {\n    if (a) {\n        x();\n    }\n}\n");
      const ifStmt = ifStatements[0];
      const thenStmt = ifStmt.getThenStatement();

      ifStmt.setElseStatement(writer => writer.block(() => writer.write("y();")));
      expect(sourceFile.getFullText()).to.equal("function f() {\n    if (a) {\n        x();\n    } else {\n        y();\n    }\n}\n");
      expect(ifStmt.wasForgotten()).to.be.false;
      expect(thenStmt.wasForgotten()).to.be.false;
      expect(ifStmt.getElseStatementOrThrow().getText()).to.equal("{\n        y();\n    }");
    });

    it("should add an else statement to a single-line block or semicolon-terminated statement", () => {
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); }\n");
        ifStatements[0].setElseStatement("{ y(); }");
        expect(sourceFile.getFullText()).to.equal("if (a) { x(); } else { y(); }\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) x();\n");
        ifStatements[0].setElseStatement("y();");
        expect(sourceFile.getFullText()).to.equal("if (a) x(); else y();\n");
      }
    });

    it("should place else on a new line when the single-line then statement has no semicolon", () => {
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) x()\n");
        ifStatements[0].setElseStatement("y()");
        expect(sourceFile.getFullText()).to.equal("if (a) x()\nelse y()\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("function f(a: boolean, x: () => void, y: () => void) {\n    if (a) x()\n}\n", {
          includeLibDts: true,
        });
        ifStatements[0].setElseStatement("y()");
        expect(sourceFile.getFullText()).to.equal("function f(a: boolean, x: () => void, y: () => void) {\n    if (a) x()\n    else y()\n}\n");
        expect(sourceFile.getPreEmitDiagnostics()).to.have.lengthOf(0);
      }
    });

    it("should respect custom indentation settings and invoke writer functions only once", () => {
      {
        const { project, sourceFile, ifStatements } = getIfStatements("function f() {\n\tif (a)\n\t\tx();\n}\n");
        project.manipulationSettings.set({ indentationText: IndentationText.Tab });
        let calls = 0;
        ifStatements[0].setElseStatement(writer => {
          calls++;
          writer.write("y();");
        });
        expect(calls).to.equal(1);
        expect(sourceFile.getFullText()).to.equal("function f() {\n\tif (a)\n\t\tx();\n\telse\n\t\ty();\n}\n");
      }
      {
        const { project, sourceFile, ifStatements } = getIfStatements("function f() {\n  if (a) {\n    x();\n  }\n}\n");
        project.manipulationSettings.set({ indentationText: IndentationText.TwoSpaces });
        ifStatements[0].setElseStatement(writer => writer.block(() => writer.write("y();")));
        expect(sourceFile.getFullText()).to.equal("function f() {\n  if (a) {\n    x();\n  } else {\n    y();\n  }\n}\n");
      }
    });

    it("should match multi-line unbraced style when adding an else statement", () => {
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a)\n    x();\n");
        ifStatements[0].setElseStatement("y();");
        expect(sourceFile.getFullText()).to.equal("if (a)\n    x();\nelse\n    y();\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("function f() {\n    if (a)\n        x();\n}\n");
        ifStatements[0].setElseStatement("y();");
        expect(sourceFile.getFullText()).to.equal("function f() {\n    if (a)\n        x();\n    else\n        y();\n}\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("function f() {\n    if (a)\n        x();\n}\n");
        ifStatements[0].setElseStatement("{\n    y();\n}");
        expect(sourceFile.getFullText()).to.equal("function f() {\n    if (a)\n        x();\n    else {\n        y();\n    }\n}\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a)\n    x();\n");
        ifStatements[0].setElseStatement("if (b)\n    y();");
        expect(sourceFile.getFullText()).to.equal("if (a)\n    x();\nelse if (b)\n    y();\n");
      }
    });

    it("should preserve trailing comments on the then statement when adding an else statement", () => {
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) {\n    x();\n} // comment\n");
        ifStatements[0].setElseStatement("{\n    y();\n}");
        expect(sourceFile.getFullText()).to.equal("if (a) {\n    x();\n} // comment\nelse {\n    y();\n}\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) {\n    x();\n} /* comment */\n");
        ifStatements[0].setElseStatement("{\n    y();\n}");
        expect(sourceFile.getFullText()).to.equal("if (a) {\n    x();\n} /* comment */ else {\n    y();\n}\n");
      }
    });

    it("should insert a newline after an unsemicoloned else statement followed by code on the same line", () => {
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) if (b) x(); else { y(); } else z();\n");
        ifStatements[1].setElseStatement("bar()");
        expect(sourceFile.getFullText()).to.equal("if (a) if (b) x(); else bar()\nelse z();\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); } foo();\n");
        ifStatements[0].setElseStatement("bar()");
        expect(sourceFile.getFullText()).to.equal("if (a) { x(); } else bar()\nfoo();\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); }\n(foo());\n");
        ifStatements[0].setElseStatement("bar()");
        expect(sourceFile.getFullText()).to.equal("if (a) { x(); } else bar();\n(foo());\n");
        expect(sourceFile.getStatements()).to.have.lengthOf(2);
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); } else { y(); }\n(foo());\n");
        ifStatements[0].setElseStatement("bar()");
        expect(sourceFile.getFullText()).to.equal("if (a) { x(); } else bar();\n(foo());\n");
        expect(sourceFile.getStatements()).to.have.lengthOf(2);
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); }\n;\n");
        ifStatements[0].setElseStatement("bar()");
        expect(sourceFile.getFullText()).to.equal("if (a) { x(); } else bar();\n;\n");
        expect(sourceFile.getStatements()).to.have.lengthOf(2);
      }
    });

    it("should not reparse when setting the same else statement text", () => {
      const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); } else { y(); }\n");
      const originalCompilerNode = sourceFile.compilerNode;
      const originalElse = ifStatements[0].getElseStatementOrThrow();

      expect(ifStatements[0].setElseStatement("{ y(); }")).to.equal(ifStatements[0]);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
      expect(originalElse.wasForgotten()).to.be.false;
    });

    it("should throw on empty, whitespace, or multi-statement input without modifying the source file", () => {
      const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); }");
      const originalCompilerNode = sourceFile.compilerNode;

      expect(() => ifStatements[0].setElseStatement("")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => ifStatements[0].setElseStatement("   ")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => ifStatements[0].setElseStatement(w => w.write(" \t "))).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => ifStatements[0].setElseStatement("x(); y();")).to.throw(errors.InvalidOperationError);
      expect(() => ifStatements[0].setElseStatement("/* comment */")).to.throw(errors.InvalidOperationError);
      expect(() => ifStatements[0].setElseStatement("/* unclosed")).to.throw(errors.InvalidOperationError);
      expect(() => ifStatements[0].setElseStatement("if (b) x(); )")).to.throw(errors.InvalidOperationError);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
    });

    it("should throw when adding an else statement to an if whose then statement ends with an open if", () => {
      for (
        const text of [
          "if (a) if (b) x();\n",
          "if (a) while (c) if (b) x();\n",
          "if (a) if (b) x(); else if (c) w();\n",
        ]
      ) {
        const { sourceFile, ifStatements } = getIfStatements(text);
        expect(() => ifStatements[0].setElseStatement("y();"))
          .to.throw(errors.InvalidOperationError, "Cannot add an else statement because it would belong to an inner if statement.");
        expect(sourceFile.getFullText()).to.equal(text);
      }

      // allowed when the inner if already has an else clause
      const { sourceFile, ifStatements } = getIfStatements("if (a) if (b) x(); else w();\n");
      ifStatements[0].setElseStatement("y();");
      expect(sourceFile.getFullText()).to.equal("if (a) if (b) x(); else w(); else y();\n");
      expect(ifStatements[0].getElseStatementOrThrow().getText()).to.equal("y();");
    });

    it("should throw on dangling-else hazards when followed by an outer else", () => {
      const text = "if (a) if (b) x(); else y(); else z();\n";
      {
        const { sourceFile, ifStatements } = getIfStatements(text);
        expect(() => ifStatements[1].setElseStatement("if (c) w();"))
          .to.throw(errors.InvalidOperationError, "Cannot set the else statement because an outer else would belong to the new statement.");
        expect(sourceFile.getFullText()).to.equal(text);
      }
      {
        const { sourceFile, ifStatements } = getIfStatements(text);
        expect(() => ifStatements[1].setElseStatement("while (d) if (c) w();"))
          .to.throw(errors.InvalidOperationError, "Cannot set the else statement because an outer else would belong to the new statement.");
        expect(sourceFile.getFullText()).to.equal(text);
      }
      {
        const { sourceFile, ifStatements } = getIfStatements(text);
        ifStatements[1].setElseStatement("{ if (c) w(); }");
        expect(sourceFile.getFullText()).to.equal("if (a) if (b) x(); else { if (c) w(); } else z();\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements(text);
        ifStatements[1].setElseStatement("if (c) w(); else q();");
        expect(sourceFile.getFullText()).to.equal("if (a) if (b) x(); else if (c) w(); else q(); else z();\n");
      }
    });
  });

  describe(nameof<IfStatement>("removeElseStatement"), () => {
    it("should be a no-op returning this when there is no else statement", () => {
      const { sourceFile, ifStatements } = getIfStatements("if (a) {\n    x();\n}\n");
      const originalCompilerNode = sourceFile.compilerNode;
      const result = ifStatements[0].removeElseStatement();

      expect(result).to.equal(ifStatements[0]);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
      expect(sourceFile.getFullText()).to.equal("if (a) {\n    x();\n}\n");
    });

    it("should remove an else statement, return this, and preserve this and then statement", () => {
      const { sourceFile, ifStatements } = getIfStatements("if (a) {\n    x();\n} else {\n    y();\n}\n");
      const ifStmt = ifStatements[0];
      const thenStmt = ifStmt.getThenStatement();
      const elseStmt = ifStmt.getElseStatementOrThrow();

      const result = ifStmt.removeElseStatement();
      expect(result).to.equal(ifStmt);
      expect(sourceFile.getFullText()).to.equal("if (a) {\n    x();\n}\n");
      expect(ifStmt.wasForgotten()).to.be.false;
      expect(thenStmt.wasForgotten()).to.be.false;
      expect(elseStmt.wasForgotten()).to.be.true;
      expect(ifStmt.getElseStatement()).to.be.undefined;
    });

    it("should remove the trailing else on an else-if branch", () => {
      const { sourceFile, ifStatements } = getIfStatements("if (a) {\n    x();\n} else if (b) {\n    y();\n} else {\n    z();\n}\n");
      ifStatements[1].removeElseStatement();
      expect(sourceFile.getFullText()).to.equal("if (a) {\n    x();\n} else if (b) {\n    y();\n}\n");
      expect(ifStatements[0].wasForgotten()).to.be.false;
      expect(ifStatements[1].wasForgotten()).to.be.false;
    });

    it("should throw when removing the else statement would bind an outer else to this if statement", () => {
      const text = "if (a) if (b) x(); else y(); else z();\n";
      const { sourceFile, ifStatements } = getIfStatements(text);
      expect(() => ifStatements[1].removeElseStatement())
        .to.throw(errors.InvalidOperationError, "Cannot remove the else statement because an outer else would then belong to this if statement.");
      expect(sourceFile.getFullText()).to.equal(text);
    });
  });

  describe(nameof<IfStatement>("addElseIf"), () => {
    it("should append an else-if to an if statement without an else clause", () => {
      const { sourceFile, ifStatements } = getIfStatements("if (a) {\n    x();\n}\n");
      const ifA = ifStatements[0];
      const thenA = ifA.getThenStatement();

      const ifB = ifA.addElseIf("b", "{\n    y();\n}");
      expect(sourceFile.getFullText()).to.equal("if (a) {\n    x();\n} else if (b) {\n    y();\n}\n");
      expect(ifA.wasForgotten()).to.be.false;
      expect(thenA.wasForgotten()).to.be.false;
      expect(ifB.wasForgotten()).to.be.false;
      expect(ifB.isElseIf()).to.be.true;
      expect(ifB.getExpression().getText()).to.equal("b");
      expect(ifB.getThenStatement().getText()).to.equal("{\n    y();\n}");
      expect(ifA.getElseStatement()).to.equal(ifB);
    });

    it("should walk an existing else-if chain and append to the end", () => {
      const { sourceFile, ifStatements } = getIfStatements("function f() {\n    if (a) {\n        w();\n    } else if (b) {\n        x();\n    }\n}\n");
      const [ifA, ifB] = ifStatements;

      const ifC = ifA.addElseIf("c", writer => writer.block(() => writer.write("y();")));
      expect(sourceFile.getFullText()).to.equal(
        "function f() {\n    if (a) {\n        w();\n    } else if (b) {\n        x();\n    } else if (c) {\n        y();\n    }\n}\n",
      );
      expect(ifA.wasForgotten()).to.be.false;
      expect(ifB.wasForgotten()).to.be.false;
      expect(ifC.wasForgotten()).to.be.false;
      expect(ifB.getElseStatement()).to.equal(ifC);
      expect(ifA.getElseIfStatements()).to.deep.equal([ifB, ifC]);
    });

    it("should insert before a trailing else clause and preserve existing nodes including the trailing else", () => {
      const { sourceFile, ifStatements } = getIfStatements(
        "function f() {\n    if (a) {\n        x();\n    } else {\n        z();\n    }\n}\n",
      );
      const ifA = ifStatements[0];
      const thenA = ifA.getThenStatement();
      const elseZ = ifA.getElseStatementOrThrow();
      const innerZ = elseZ.asKindOrThrow(SyntaxKind.Block).getStatements()[0];

      const ifB = ifA.addElseIf("b", writer => writer.block(() => writer.write("y();")));
      expect(sourceFile.getFullText()).to.equal(
        "function f() {\n    if (a) {\n        x();\n    } else if (b) {\n        y();\n    } else {\n        z();\n    }\n}\n",
      );
      expect(ifA.wasForgotten()).to.be.false;
      expect(thenA.wasForgotten()).to.be.false;
      expect(ifB.wasForgotten()).to.be.false;
      expect(elseZ.wasForgotten()).to.be.false;
      expect(innerZ.wasForgotten()).to.be.false;
      expect(ifA.getElseStatement()).to.equal(ifB);
      expect(ifB.getElseStatement()).to.equal(elseZ);
      expect(elseZ.getParent()).to.equal(ifB);
    });

    it("should insert before a trailing else at the end of a multi-branch chain", () => {
      const { sourceFile, ifStatements } = getIfStatements(
        "declare const a: boolean, b: boolean, c: boolean, d: boolean;\ndeclare function f(n: number): void;\nif (a) {\n    f(1);\n} else if (b) {\n    f(2);\n} else {\n    f(4);\n}\n",
        { includeLibDts: true },
      );
      const [ifA, ifB] = ifStatements;
      const elseBlock = ifB.getElseStatementOrThrow();

      const ifC = ifA.addElseIf("c", "{\n    f(3);\n}");
      const ifD = ifB.addElseIf("d", "{\n    f(3.5);\n}");
      expect(sourceFile.getFullText()).to.equal(
        "declare const a: boolean, b: boolean, c: boolean, d: boolean;\ndeclare function f(n: number): void;\nif (a) {\n    f(1);\n} else if (b) {\n    f(2);\n} else if (c) {\n    f(3);\n} else if (d) {\n    f(3.5);\n} else {\n    f(4);\n}\n",
      );
      expect(ifA.wasForgotten()).to.be.false;
      expect(ifB.wasForgotten()).to.be.false;
      expect(ifC.wasForgotten()).to.be.false;
      expect(ifD.wasForgotten()).to.be.false;
      expect(elseBlock.wasForgotten()).to.be.false;
      expect(ifA.getElseIfStatements()).to.deep.equal([ifB, ifC, ifD]);
      expect(ifD.getElseStatement()).to.equal(elseBlock);
      expect(sourceFile.getPreEmitDiagnostics()).to.have.lengthOf(0);
    });

    it("should handle single-line, unsemicoloned, and multi-line unbraced styles", () => {
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); }else { z(); }\n");
        ifStatements[0].addElseIf("b", "{ y(); }");
        expect(sourceFile.getFullText()).to.equal("if (a) { x(); } else if (b) { y(); } else { z(); }\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) x(); else z();\n");
        ifStatements[0].addElseIf("b", "y();");
        expect(sourceFile.getFullText()).to.equal("if (a) x(); else if (b) y(); else z();\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) x()\n");
        ifStatements[0].addElseIf("b", "y()");
        expect(sourceFile.getFullText()).to.equal("if (a) x()\nelse if (b) y()\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); } else { z(); }\n");
        ifStatements[0].addElseIf("b", "y()");
        expect(sourceFile.getFullText()).to.equal("if (a) { x(); } else if (b) y()\nelse { z(); }\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a)\n    x();\nelse\n    z();\n");
        ifStatements[0].addElseIf("b", "y();");
        expect(sourceFile.getFullText()).to.equal("if (a)\n    x();\nelse if (b)\n    y();\nelse\n    z();\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a)\n    x();\n");
        ifStatements[0].addElseIf("b", "{\n    y();\n}");
        expect(sourceFile.getFullText()).to.equal("if (a)\n    x();\nelse if (b) {\n    y();\n}\n");
      }
    });

    it("should support writer functions for both expression and then statement, including comments", () => {
      {
        const { sourceFile, ifStatements } = getIfStatements("function f() {\n    if (a) {\n        x();\n    }\n}\n");
        ifStatements[0].addElseIf(
          writer => writer.writeLine("b &&").indent().write("c"),
          writer => writer.block(() => writer.write("y();")),
        );
        expect(sourceFile.getFullText()).to.equal(
          "function f() {\n    if (a) {\n        x();\n    } else if (b &&\n        c) {\n        y();\n    }\n}\n",
        );
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); }\n");
        ifStatements[0].addElseIf("b // check b", "{ y(); }");
        expect(sourceFile.getFullText()).to.equal("if (a) { x(); } else if (b // check b\n) { y(); }\n");
      }
    });

    it("should preserve comments around the trailing else clause and explicit newline else style", () => {
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) {\n    x();\n}\n// fallback\nelse {\n    z();\n}\n");
        ifStatements[0].addElseIf("b", "{\n    y();\n}");
        expect(sourceFile.getFullText()).to.equal("if (a) {\n    x();\n} else if (b) {\n    y();\n}\n// fallback\nelse {\n    z();\n}\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) {\n    x();\n}\nelse {\n    z();\n}\n");
        ifStatements[0].addElseIf("b", "{\n    y();\n}");
        expect(sourceFile.getFullText()).to.equal("if (a) {\n    x();\n}\nelse if (b) {\n    y();\n}\nelse {\n    z();\n}\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) {\n    x();\n} // on a\nelse {\n    z();\n}\n");
        ifStatements[0].addElseIf("b", "{\n    y();\n}");
        expect(sourceFile.getFullText()).to.equal("if (a) {\n    x();\n} // on a\nelse if (b) {\n    y();\n}\nelse {\n    z();\n}\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements(
          "declare const a: boolean, b: boolean;\ndeclare function x(): void;\ndeclare function y(): void;\ndeclare function z(): void;\nif (a) { x(); } /* line1\nline2 */ else { z(); }\n",
          { includeLibDts: true },
        );
        ifStatements[0].addElseIf("b", "y()");
        expect(sourceFile.getFullText()).to.equal(
          "declare const a: boolean, b: boolean;\ndeclare function x(): void;\ndeclare function y(): void;\ndeclare function z(): void;\nif (a) { x(); } /* line1\nline2 */ else if (b) y()\nelse { z(); }\n",
        );
        expect(sourceFile.getPreEmitDiagnostics()).to.have.lengthOf(0);
      }
    });

    it("should terminate unsemicoloned else-if statements before ASI-continuation tokens or semicolons", () => {
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); }\n(foo());\n");
        ifStatements[0].addElseIf("b", "bar()");
        expect(sourceFile.getFullText()).to.equal("if (a) { x(); } else if (b) bar();\n(foo());\n");
        expect(sourceFile.getStatements()).to.have.lengthOf(2);
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); }\n;\n");
        ifStatements[0].addElseIf("b", "bar()");
        expect(sourceFile.getFullText()).to.equal("if (a) { x(); } else if (b) bar();\n;\n");
        expect(sourceFile.getStatements()).to.have.lengthOf(2);
      }
    });

    it("should support await and yield expressions in addElseIf when in valid contexts", () => {
      {
        const { sourceFile, ifStatements } = getIfStatements(
          "export {};\ndeclare const a: boolean;\ndeclare function check(): Promise<boolean>;\ndeclare function x(): void;\nif (a) { x(); }\n",
          { includeLibDts: true },
        );
        ifStatements[0].addElseIf("await check()", "{ x(); }");
        expect(sourceFile.getFullText()).to.equal(
          "export {};\ndeclare const a: boolean;\ndeclare function check(): Promise<boolean>;\ndeclare function x(): void;\nif (a) { x(); } else if (await check()) { x(); }\n",
        );
        expect(sourceFile.getPreEmitDiagnostics()).to.have.lengthOf(0);
      }
      {
        const { sourceFile, ifStatements } = getIfStatements(
          "function* g(a: boolean): Generator<number, void, boolean> {\n    if (a) { yield 1; }\n}\n",
          { includeLibDts: true },
        );
        ifStatements[0].addElseIf("yield 2", "{ yield 3; }");
        expect(sourceFile.getFullText()).to.equal(
          "function* g(a: boolean): Generator<number, void, boolean> {\n    if (a) { yield 1; } else if (yield 2) { yield 3; }\n}\n",
        );
        expect(sourceFile.getPreEmitDiagnostics()).to.have.lengthOf(0);
      }
    });

    it("should preserve CRLF line endings and invoke writer functions once", () => {
      const { project, sourceFile, ifStatements } = getIfStatements("if (a)\r\n    x();\r\nelse\r\n    z();\r\n");
      project.manipulationSettings.set({ newLineKind: NewLineKind.CarriageReturnLineFeed });
      let calls = 0;
      ifStatements[0].addElseIf("b", writer => {
        calls++;
        writer.write("y();");
      });
      expect(calls).to.equal(1);
      expect(sourceFile.getFullText()).to.equal("if (a)\r\n    x();\r\nelse if (b)\r\n    y();\r\nelse\r\n    z();\r\n");
    });

    it("should preserve outer else binding when adding an else-if to a nested then-position if statement", () => {
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) if (b) x(); else y(); else z();\n");
        ifStatements[1].addElseIf("c", "w();");
        expect(sourceFile.getFullText()).to.equal("if (a) if (b) x(); else if (c) w(); else y(); else z();\n");
      }
      {
        const text = "if (a) if (b) x(); else y(); else z();\n";
        const { sourceFile, ifStatements } = getIfStatements(text);
        expect(() => ifStatements[1].addElseIf("c", "if (d) w();"))
          .to.throw(errors.InvalidOperationError, "Cannot add an else-if statement because the trailing else clause would belong to the new then statement.");
        expect(sourceFile.getFullText()).to.equal(text);
      }
    });

    it("should throw on empty or whitespace expression or then statement without modifying the source file", () => {
      const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); }");
      const originalCompilerNode = sourceFile.compilerNode;

      expect(() => ifStatements[0].addElseIf("", "{ y(); }")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => ifStatements[0].addElseIf("   ", "{ y(); }")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => ifStatements[0].addElseIf(w => w.write(""), "{ y(); }")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => ifStatements[0].addElseIf("b", "")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => ifStatements[0].addElseIf("b", "  \n  ")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => ifStatements[0].addElseIf("b", w => w.write(" "))).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => ifStatements[0].addElseIf("b", "x(); y();")).to.throw(errors.InvalidOperationError);
      expect(() => ifStatements[0].addElseIf("b", "/* unclosed")).to.throw(errors.InvalidOperationError);
      expect(() => ifStatements[0].addElseIf("b", "if (c) y(); )")).to.throw(errors.InvalidOperationError);
      expect(() => ifStatements[0].addElseIf("/* comment */", "{ y(); }")).to.throw(errors.InvalidOperationError);
      expect(() => ifStatements[0].addElseIf("// comment", "{ y(); }")).to.throw(errors.InvalidOperationError);
      expect(() => ifStatements[0].addElseIf("b) { evil(); } if (c", "{ y(); }")).to.throw(errors.InvalidOperationError);
      expect(() => ifStatements[0].addElseIf("b) ; else if (c", "{ y(); }")).to.throw(errors.InvalidOperationError);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
    });

    it("should throw when adding an else-if to an if whose then statement ends with an open if", () => {
      for (
        const text of [
          "if (a) if (b) x();\n",
          "if (a) while (c) if (b) x();\n",
          "if (a) if (b) x(); else if (c) w();\n",
        ]
      ) {
        const { sourceFile, ifStatements } = getIfStatements(text);
        expect(() => ifStatements[0].addElseIf("d", "y();"))
          .to.throw(errors.InvalidOperationError, "Cannot add an else-if statement because it would belong to an inner if statement.");
        expect(sourceFile.getFullText()).to.equal(text);
      }

      // allowed when the inner if already has an else clause
      const { sourceFile, ifStatements } = getIfStatements("if (a) if (b) x(); else w();\n");
      const added = ifStatements[0].addElseIf("c", "y();");
      expect(sourceFile.getFullText()).to.equal("if (a) if (b) x(); else w(); else if (c) y();\n");
      expect(ifStatements[0].getElseStatement()).to.equal(added);
    });

    it("should throw on dangling-else hazards when inserting before a trailing else", () => {
      const text = "if (a) { x(); } else { z(); }\n";
      {
        const { sourceFile, ifStatements } = getIfStatements(text);
        expect(() => ifStatements[0].addElseIf("b", "if (c) y();"))
          .to.throw(errors.InvalidOperationError, "Cannot add an else-if statement because the trailing else clause would belong to the new then statement.");
        expect(sourceFile.getFullText()).to.equal(text);
      }
      {
        const { sourceFile, ifStatements } = getIfStatements(text);
        expect(() => ifStatements[0].addElseIf("b", "while (d) if (c) y();"))
          .to.throw(errors.InvalidOperationError, "Cannot add an else-if statement because the trailing else clause would belong to the new then statement.");
        expect(sourceFile.getFullText()).to.equal(text);
      }
      // allowed when there is no trailing else
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); }\n");
        ifStatements[0].addElseIf("b", "if (c) y();");
        expect(sourceFile.getFullText()).to.equal("if (a) { x(); } else if (b) if (c) y();\n");
      }
    });
  });

  describe(nameof<IfStatement>("removeIfBlock"), () => {
    it("should remove a standalone if statement with no else and return undefined", () => {
      const { sourceFile, ifStatements } = getIfStatements("if (a) {\n    x();\n}\nfoo();\n");
      const ifA = ifStatements[0];
      const result = ifA.removeIfBlock();
      expect(result).to.be.undefined;
      expect(ifA.wasForgotten()).to.be.true;
      expect(sourceFile.getFullText()).to.equal("foo();\n");
    });

    it("should throw when removing a bare if statement that is a then statement of an outer if", () => {
      const text = "if (outer) if (a) x();\n";
      const { sourceFile, ifStatements } = getIfStatements(text);
      expect(() => ifStatements[1].removeIfBlock())
        .to.throw(errors.InvalidOperationError, "Cannot remove the then statement of an if statement.");
      expect(sourceFile.getFullText()).to.equal(text);
    });

    it("should remove a trailing else-if with no else and return undefined", () => {
      const { sourceFile, ifStatements } = getIfStatements("if (a) {\n    w();\n} else if (b) {\n    x();\n}\n");
      const [ifA, ifB] = ifStatements;
      const result = ifB.removeIfBlock();
      expect(result).to.be.undefined;
      expect(ifB.wasForgotten()).to.be.true;
      expect(ifA.wasForgotten()).to.be.false;
      expect(ifA.getElseStatement()).to.be.undefined;
      expect(sourceFile.getFullText()).to.equal("if (a) {\n    w();\n}\n");
    });

    it("should promote the next else-if when removing the root if branch", () => {
      const { sourceFile, ifStatements } = getIfStatements(
        "function f() {\n    if (a) {\n        x();\n    } else if (b) {\n        y();\n    } else {\n        z();\n    }\n}\n",
      );
      const [ifA, ifB] = ifStatements;
      const elseZ = ifB.getElseStatementOrThrow();

      const promoted = ifA.removeIfBlock();
      expect(promoted).to.equal(ifB);
      expect(ifA.wasForgotten()).to.be.true;
      expect(ifB.wasForgotten()).to.be.false;
      expect(ifB.isElseIf()).to.be.false;
      expect(elseZ.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(
        "function f() {\n    if (b) {\n        y();\n    } else {\n        z();\n    }\n}\n",
      );
    });

    it("should promote the next else-if when removing a middle else-if branch", () => {
      const { sourceFile, ifStatements } = getIfStatements(
        "if (a) {\n    w();\n} else if (b) {\n    x();\n} else if (c) {\n    y();\n} else {\n    z();\n}\n",
      );
      const [ifA, ifB, ifC] = ifStatements;
      const elseZ = ifC.getElseStatementOrThrow();

      const promoted = ifB.removeIfBlock();
      expect(promoted).to.equal(ifC);
      expect(ifB.wasForgotten()).to.be.true;
      expect(ifA.wasForgotten()).to.be.false;
      expect(ifC.wasForgotten()).to.be.false;
      expect(ifC.isElseIf()).to.be.true;
      expect(elseZ.wasForgotten()).to.be.false;
      expect(ifA.getElseStatement()).to.equal(ifC);
      expect(sourceFile.getFullText()).to.equal(
        "if (a) {\n    w();\n} else if (c) {\n    y();\n} else {\n    z();\n}\n",
      );
    });

    it("should promote the trailing else when removing the last else-if branch", () => {
      const { sourceFile, ifStatements } = getIfStatements(
        "if (a) {\n    w();\n} else if (b) {\n    x();\n} else {\n    z();\n}\n",
      );
      const [ifA, ifB] = ifStatements;
      const elseZ = ifB.getElseStatementOrThrow();

      const promoted = ifB.removeIfBlock();
      expect(promoted).to.equal(elseZ);
      expect(ifB.wasForgotten()).to.be.true;
      expect(ifA.wasForgotten()).to.be.false;
      expect(elseZ.wasForgotten()).to.be.false;
      expect(ifA.getElseStatement()).to.equal(elseZ);
      expect(sourceFile.getFullText()).to.equal("if (a) {\n    w();\n} else {\n    z();\n}\n");
    });

    it("should replace a standalone if-else with its else block preserving block scoping", () => {
      const { sourceFile, ifStatements } = getIfStatements(
        "function f(a: boolean) {\n    const v = 1;\n    if (a) {\n        const v = 2;\n        return v;\n    } else {\n        const v = 3;\n        return v;\n    }\n}\n",
        { includeLibDts: true },
      );
      const ifA = ifStatements[0];
      const elseZ = ifA.getElseStatementOrThrow();

      const promoted = ifA.removeIfBlock();
      expect(promoted).to.equal(elseZ);
      expect(ifA.wasForgotten()).to.be.true;
      expect(elseZ.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(
        "function f(a: boolean) {\n    const v = 1;\n    {\n        const v = 3;\n        return v;\n    }\n}\n",
      );
      expect(sourceFile.getPreEmitDiagnostics()).to.have.lengthOf(0);
    });

    it("should replace a standalone if-else with a single-statement else and work inside single-statement parents", () => {
      {
        const { sourceFile, ifStatements } = getIfStatements(
          "switch (v) {\n    case 1:\n        if (a) {\n            x();\n        } else if (b) {\n            y();\n        }\n        break;\n}\n",
        );
        const promoted = ifStatements[0].removeIfBlock();
        expect(promoted).to.equal(ifStatements[1]);
        expect(sourceFile.getFullText()).to.equal("switch (v) {\n    case 1:\n        if (b) {\n            y();\n        }\n        break;\n}\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) x(); else z();\n");
        const elseZ = ifStatements[0].getElseStatementOrThrow();
        const promoted = ifStatements[0].removeIfBlock();
        expect(promoted).to.equal(elseZ);
        expect(sourceFile.getFullText()).to.equal("z();\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("while (c) if (a) { x(); } else { z(); }\n");
        const promoted = ifStatements[0].removeIfBlock();
        expect(promoted?.getText()).to.equal("{ z(); }");
        expect(sourceFile.getFullText()).to.equal("while (c) { z(); }\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (outer) if (a) x(); else y(); else z();\n");
        const promoted = ifStatements[1].removeIfBlock();
        expect(promoted?.getText()).to.equal("y();");
        expect(sourceFile.getFullText()).to.equal("if (outer) y(); else z();\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (outer) if (a) x(); else if (b) y(); else z(); else w();\n");
        const promoted = ifStatements[2].removeIfBlock();
        expect(promoted?.getText()).to.equal("z();");
        expect(sourceFile.getFullText()).to.equal("if (outer) if (a) x(); else z(); else w();\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (outer) if (a) x(); else if (b) y(); else z(); else w();\n");
        const promoted = ifStatements[1].removeIfBlock();
        expect(promoted?.getText()).to.equal("if (b) y(); else z();");
        expect(sourceFile.getFullText()).to.equal("if (outer) if (b) y(); else z(); else w();\n");
      }
    });

    it("should support stripping a multi-branch chain step by step", () => {
      const { sourceFile, ifStatements } = getIfStatements(
        "if (a) {\n    w();\n} else if (b) {\n    x();\n} else if (c) {\n    y();\n} else {\n    z();\n}\n",
      );
      const [ifA, ifB, ifC] = ifStatements;
      const elseZ = ifC.getElseStatementOrThrow();

      expect(ifA.removeIfBlock()).to.equal(ifB);
      expect(ifB.removeIfBlock()).to.equal(ifC);
      expect(ifC.removeIfBlock()).to.equal(elseZ);
      expect(elseZ.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal("{\n    z();\n}\n");
    });

    it("should handle multi-line unbraced chains and dedent deeper else-if blocks cleanly", () => {
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a)\n    w();\nelse if (b)\n    x();\nelse\n    z();\n");
        ifStatements[1].removeIfBlock();
        expect(sourceFile.getFullText()).to.equal("if (a)\n    w();\nelse\n    z();\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements(
          "function f() {\n    if (a)\n        x();\n    else\n        if (b) {\n            const s = `line1\n        line2`;\n            use(s);\n        }\n}\n",
        );
        ifStatements[0].removeIfBlock();
        expect(sourceFile.getFullText()).to.equal(
          "function f() {\n    if (b) {\n        const s = `line1\n        line2`;\n        use(s);\n    }\n}\n",
        );
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a)\n    w();\nelse\n    if (b)\n        x();\n    else\n        z();\n");
        ifStatements[1].removeIfBlock();
        expect(sourceFile.getFullText()).to.equal("if (a)\n    w();\nelse\n    z();\n");
      }
    });

    it("should handle leading, trailing, and JSDoc comments cleanly", () => {
      {
        const { sourceFile, ifStatements } = getIfStatements("// leading\nif (a) {\n    x();\n} else if (b) {\n    y();\n}\n");
        ifStatements[0].removeIfBlock();
        expect(sourceFile.getFullText()).to.equal("// leading\nif (b) {\n    y();\n}\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) {\n    w();\n} // on a\nelse if (b) {\n    x();\n} else {\n    z();\n}\n");
        ifStatements[1].removeIfBlock();
        expect(sourceFile.getFullText()).to.equal("if (a) {\n    w();\n} // on a\nelse {\n    z();\n}\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) {\n    w();\n}\n// on b\nelse if (b) {\n    x();\n} else {\n    z();\n}\n");
        ifStatements[1].removeIfBlock();
        expect(sourceFile.getFullText()).to.equal("if (a) {\n    w();\n} else {\n    z();\n}\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a)\n    w();\n// on b\nelse if (b) {\n    x();\n} else {\n    z();\n}\n");
        ifStatements[1].removeIfBlock();
        expect(sourceFile.getFullText()).to.equal("if (a)\n    w();\nelse {\n    z();\n}\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) {\n    w();\n} else if (b) {\n    x();\n}\n// on z\nelse {\n    z();\n}\n");
        ifStatements[1].removeIfBlock();
        expect(sourceFile.getFullText()).to.equal("if (a) {\n    w();\n}\n// on z\nelse {\n    z();\n}\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) {\n    w();\n}\n// on b\nelse if (b) {\n    x();\n}\n// on z\nelse {\n    z();\n}\n");
        ifStatements[1].removeIfBlock();
        expect(sourceFile.getFullText()).to.equal("if (a) {\n    w();\n}\n// on z\nelse {\n    z();\n}\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("/** doc */\nif (a) {\n    x();\n} else {\n    y();\n}\n");
        const elseBlock = ifStatements[0].getElseStatementOrThrow().asKindOrThrow(SyntaxKind.Block);
        const innerStmt = elseBlock.getStatements()[0];
        const promoted = ifStatements[0].removeIfBlock();
        expect(promoted).to.equal(elseBlock);
        expect(elseBlock.wasForgotten()).to.be.false;
        expect(innerStmt.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("/** doc */\n{\n    y();\n}\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("/** doc */\nif (a) {\n    x();\n} else if (b) {\n    y();\n}\n");
        const ifB = ifStatements[1];
        const bExpr = ifB.getExpression();
        const promoted = ifStatements[0].removeIfBlock();
        expect(promoted).to.equal(ifB);
        expect(ifB.wasForgotten()).to.be.false;
        expect(bExpr.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("/** doc */\nif (b) {\n    y();\n}\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("/** doc */\nif (a) x(); else y();\n");
        const elseY = ifStatements[0].getElseStatementOrThrow();
        const innerCall = elseY.getFirstDescendantOrThrow();
        const promoted = ifStatements[0].removeIfBlock();
        expect(promoted).to.equal(elseY);
        expect(elseY.wasForgotten()).to.be.false;
        expect(innerCall.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("/** doc */\ny();\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); } else\n/** else doc */\nif (b) { y(); }\n");
        const ifB = ifStatements[1];
        const elseDoc = ifB.getJsDocs()[0];
        const bExpr = ifB.getExpression();
        const promoted = ifStatements[0].removeIfBlock();
        expect(promoted).to.equal(ifB);
        expect(ifB.wasForgotten()).to.be.false;
        expect(bExpr.wasForgotten()).to.be.false;
        expect(elseDoc.wasForgotten()).to.be.true;
        expect(sourceFile.getFullText()).to.equal("if (b) { y(); }\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { x(); } else\n/** else doc */\ny();\n");
        const elseY = ifStatements[0].getElseStatementOrThrow();
        const elseDoc = elseY.getChildrenOfKind(SyntaxKind.JSDoc)[0];
        const innerCall = elseY.getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression);
        const promoted = ifStatements[0].removeIfBlock();
        expect(promoted).to.equal(elseY);
        expect(elseY.wasForgotten()).to.be.false;
        expect(innerCall.wasForgotten()).to.be.false;
        expect(elseDoc.wasForgotten()).to.be.true;
        expect(sourceFile.getFullText()).to.equal("y();\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("/** docA */\nif (a) { x(); } else\n/** docB @param x */\nif (b) { y(); }\n");
        const ifB = ifStatements[1];
        const docB = ifB.getJsDocs()[0];
        const docBTag = docB.getTags()[0];
        const bExpr = ifB.getExpression();
        const promoted = ifStatements[0].removeIfBlock();
        expect(promoted).to.equal(ifB);
        expect(ifB.wasForgotten()).to.be.false;
        expect(bExpr.wasForgotten()).to.be.false;
        expect(docB.wasForgotten()).to.be.true;
        expect(docBTag.wasForgotten()).to.be.true;
        expect(ifB.getJsDocs().map(d => d.getText())).to.deep.equal(["/** docA */"]);
        expect(sourceFile.getFullText()).to.equal("/** docA */\nif (b) { y(); }\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("/** same */\nif (a) { x(); } else\n/** same */\nif (b) { y(); }\n");
        const ifB = ifStatements[1];
        const docB = ifB.getJsDocs()[0];
        ifStatements[0].removeIfBlock();
        expect(ifB.wasForgotten()).to.be.false;
        expect(docB.wasForgotten()).to.be.true;
        expect(sourceFile.getFullText()).to.equal("/** same */\nif (b) { y(); }\n");
      }
      {
        const { sourceFile, ifStatements } = getIfStatements("if (a) { w(); } else if (b) { x(); } else\n/** docZ */\n{ z(); }\n");
        const elseZ = ifStatements[1].getElseStatementOrThrow().asKindOrThrow(SyntaxKind.Block);
        const docZ = elseZ.getJsDocs()[0];
        const promoted = ifStatements[1].removeIfBlock();
        expect(promoted).to.equal(elseZ);
        expect(elseZ.wasForgotten()).to.be.false;
        expect(docZ.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("if (a) { w(); } else\n/** docZ */\n{ z(); }\n");
      }
    });

    it("should preserve CRLF line endings", () => {
      const { sourceFile, ifStatements } = getIfStatements("if (a) {\r\n    w();\r\n} else if (b) {\r\n    x();\r\n} else {\r\n    z();\r\n}\r\n");
      ifStatements[1].removeIfBlock();
      expect(sourceFile.getFullText()).to.equal("if (a) {\r\n    w();\r\n} else {\r\n    z();\r\n}\r\n");
    });
  });

  describe(nameof<Statement>("remove"), () => {
    describe("else statement", () => {
      function doTest(text: string, expectedText: string, index = 0) {
        const { sourceFile, ifStatements } = getIfStatements(text);
        const ifStatement = ifStatements[index];
        const thenStatement = ifStatement.getThenStatement();
        const elseStatement = ifStatement.getElseStatement()!;
        const elseDescendant = elseStatement.getFirstDescendant();
        elseStatement.remove();
        expect(sourceFile.getFullText()).to.equal(expectedText);
        expect(elseStatement.wasForgotten()).to.be.true;
        expect(elseDescendant?.wasForgotten() ?? true).to.be.true;
        expect(ifStatement.wasForgotten()).to.be.false;
        expect(thenStatement.wasForgotten()).to.be.false;
        expect(ifStatement.getElseStatement()).to.be.undefined;
      }

      it("should remove a block else statement along with the else keyword", () => {
        doTest("if (a) {\n    x;\n} else {\n    y;\n}\n", "if (a) {\n    x;\n}\n");
      });

      it("should remove a block else statement on the same line", () => {
        doTest("if (a) { x; } else { y; }\n", "if (a) { x; }\n");
      });

      it("should remove an else statement when there is a statement after the if statement", () => {
        doTest("if (a) {\n} else {\n}\nfoo;\n", "if (a) {\n}\nfoo;\n");
      });

      it("should remove a single statement else statement on the same line", () => {
        doTest("if (a) x; else y;\n", "if (a) x;\n");
      });

      it("should remove a single statement else statement on separate lines", () => {
        doTest("if (a)\n    x;\nelse\n    y;\n", "if (a)\n    x;\n");
      });

      it("should remove an else statement in an indented block", () => {
        doTest(
          "function f() {\n    if (a) {\n        x;\n    } else {\n        y;\n    }\n}\n",
          "function f() {\n    if (a) {\n        x;\n    }\n}\n",
        );
      });

      it("should only remove the last else statement of an else if chain", () => {
        doTest("if (a) {\n} else if (b) {\n} else {\n}\n", "if (a) {\n} else if (b) {\n}\n", 1);
      });

      it("should remove an else if statement and everything after it", () => {
        doTest("if (a) {\n} else if (b) {\n} else {\n}\n", "if (a) {\n}\n");
      });

      it("should remove a comment inside the else block", () => {
        doTest("if (a) {\n} else { // comment\n    y;\n}\n", "if (a) {\n}\n");
      });

      it("should remove a comment between the else keyword and the else statement", () => {
        doTest("if (a) {\n} else /* comment */ {\n}\n", "if (a) {\n}\n");
      });

      it("should keep a trailing comment of the then statement", () => {
        doTest("if (a) {\n} // comment\nelse {\n}\n", "if (a) {\n} // comment\n");
      });

      it("should keep a trailing comment of the else statement on the then statement's line", () => {
        // same as when removing an else if statement
        doTest("if (a) {\n} else {\n} // comment\nfoo;\n", "if (a) {\n} // comment\nfoo;\n");
      });

      it("should remove a comment on the line before the else keyword", () => {
        // same as when removing an else if statement
        doTest("if (a) {\n}\n// comment\nelse {\n}\n", "if (a) {\n}\n");
      });

      it("should remove the else statement of a nested if statement", () => {
        doTest(
          "if (a) {\n    if (b) {\n        x;\n    } else {\n        y;\n    }\n} else {\n    z;\n}\n",
          "if (a) {\n    if (b) {\n        x;\n    }\n} else {\n    z;\n}\n",
          1,
        );
      });

      it("should remove the else statement of an outer if statement", () => {
        doTest(
          "if (a) {\n    if (b) {\n        x;\n    } else {\n        y;\n    }\n} else {\n    z;\n}\n",
          "if (a) {\n    if (b) {\n        x;\n    } else {\n        y;\n    }\n}\n",
        );
      });

      it("should remove the else statement of an if statement that is a then statement", () => {
        doTest("if (a) if (b) x; else y;\n", "if (a) if (b) x;\n", 1);
      });

      it("should remove the outer else statement when the then statement is an if statement with an else", () => {
        doTest("if (a) if (b) x; else y; else z;\n", "if (a) if (b) x; else y;\n");
      });

      it("should remove the else statement of an if statement in a then block when the outer if has an else", () => {
        doTest("if (a) {\n    if (b) x; else y;\n} else z;\n", "if (a) {\n    if (b) x;\n} else z;\n", 1);
      });

      it("should remove a function declaration else statement", () => {
        doTest("if (a) x; else function f() {}\n", "if (a) x;\n");
      });

      it("should remove a function declaration else statement without removing a same-named then function", () => {
        doTest("if (a) function f(); else function f() {}\n", "if (a) function f();\n");
      });

      it("should remove the else statement of an if statement inside a do-while when the outer if has an else", () => {
        doTest("if (a) do if (b) x; else y; while (c); else z;\n", "if (a) do if (b) x; while (c); else z;\n", 1);
      });

      it("should remove an else statement with CRLF line endings", () => {
        doTest("if (a)\r\n    x;\r\nelse\r\n    y;\r\n", "if (a)\r\n    x;\r\n");
      });
    });

    describe("if statement", () => {
      it("should remove a standalone if statement with an else branch", () => {
        const { sourceFile, ifStatements } = getIfStatements("if (a) {\n    x;\n} else {\n    y;\n}\nfoo;\n");
        ifStatements[0].remove();
        expect(sourceFile.getFullText()).to.equal("foo;\n");
      });

      it("should remove a standalone if statement without an else branch", () => {
        const { sourceFile, ifStatements } = getIfStatements("if (a) {\n    x;\n}\nfoo;\n");
        ifStatements[0].remove();
        expect(sourceFile.getFullText()).to.equal("foo;\n");
      });
    });

    describe("else statement followed by an outer else", () => {
      function doTest(text: string, index: number) {
        const { sourceFile, ifStatements } = getIfStatements(text);
        expect(() => ifStatements[index].getElseStatement()!.remove())
          .to.throw(errors.InvalidOperationError, "Cannot remove the else statement because an outer else would then belong to this if statement.");
        expect(sourceFile.getFullText()).to.equal(text);
      }

      it("should throw when removing the else statement of an if statement that is a then statement with an else", () => {
        doTest("if (a) if (b) x; else y; else z;\n", 1);
      });

      it("should throw when removing the last else statement of an else if chain that is a then statement with an else", () => {
        doTest("if (a) if (b) x; else if (c) y; else z; else w;\n", 2);
      });

      it("should throw when removing an intermediate else if statement followed by an outer else", () => {
        doTest("if (a) if (b) x; else if (c) y; else z; else w;\n", 1);
      });

      it("should throw when removing a function declaration else statement followed by an outer else", () => {
        doTest("if (a) if (b) x; else function f() {} else z;\n", 1);
      });

      it("should throw when removing the else statement of an if statement within a loop that is a then statement with an else", () => {
        doTest("if (a) while (c) if (b) x; else y; else z;\n", 1);
      });
    });

    describe("then statement", () => {
      function doTest(text: string, index = 0) {
        const { sourceFile, ifStatements } = getIfStatements(text);
        expect(() => ifStatements[index].getThenStatement().remove())
          .to.throw(errors.InvalidOperationError, "Cannot remove the then statement of an if statement.");
        expect(sourceFile.getFullText()).to.equal(text);
      }

      it("should throw when removing a block then statement", () => {
        doTest("if (a) {\n    x;\n}\n");
      });

      it("should throw when removing a then statement when there is an else statement", () => {
        doTest("if (a) {\n    x;\n} else {\n    y;\n}\n");
      });

      it("should throw when removing a single statement then statement", () => {
        doTest("if (a) x;\n");
      });

      it("should throw when removing an if statement that is a then statement", () => {
        doTest("if (a) if (b) x;\n");
      });

      it("should throw when removing a function declaration that is a then statement", () => {
        doTest("if (a) function f() {}\n");
      });

      it("should still remove a statement within the then statement", () => {
        const { sourceFile, ifStatements } = getIfStatements("if (a) {\n    x;\n    y;\n}\n");
        ifStatements[0].getThenStatement().asKindOrThrow(SyntaxKind.Block).getStatements()[0].remove();
        expect(sourceFile.getFullText()).to.equal("if (a) {\n    y;\n}\n");
      });
    });
  });
});
