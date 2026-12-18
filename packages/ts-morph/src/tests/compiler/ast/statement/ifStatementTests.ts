import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { IfStatement, Statement } from "../../../../compiler";
import { getInfoFromText, getInfoFromTextWithDescendant } from "../../testHelpers";

function getStatement(text: string) {
  return getInfoFromTextWithDescendant<IfStatement>(text, SyntaxKind.IfStatement).descendant;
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

  describe(nameof<Statement>("remove"), () => {
    function getIfStatements(text: string) {
      const { sourceFile } = getInfoFromText(text);
      return { sourceFile, ifStatements: sourceFile.getDescendantsOfKind(SyntaxKind.IfStatement) };
    }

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
