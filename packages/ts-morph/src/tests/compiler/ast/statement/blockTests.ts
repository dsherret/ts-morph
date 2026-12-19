import { nameof, NewLineKind, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { Block, ClassDeclaration, FunctionDeclaration, IfStatement } from "../../../../compiler";
import { IndentationText } from "../../../../options";
import { WriterFunction } from "../../../../types";
import { getInfoFromText, getInfoFromTextWithDescendant } from "../../testHelpers";

describe("Block", () => {
  describe(nameof<Block>("getBodyText"), () => {
    function doTest(startCode: string, expectedBodyText: string, opts?: { indentationText?: IndentationText; blockIndex?: number }) {
      const { sourceFile, project } = getInfoFromText(startCode);
      if (opts?.indentationText != null)
        project.manipulationSettings.set({ indentationText: opts.indentationText });
      const block = sourceFile.getDescendantsOfKind(SyntaxKind.Block)[opts?.blockIndex ?? 0];
      expect(block.getBodyText()).to.equal(expectedBodyText);
    }

    it("should get empty string when block is empty", () => {
      doTest("{}", "");
      doTest("{   }", "");
      doTest("{\n   \t\n\r\n   \t}", "");
    });

    it("should get body text from a single-line block", () => {
      doTest("{ return 1; }", "return 1;");
      doTest("{return 1;}", "return 1;");
      doTest("{ const a = 1; return a; }", "const a = 1; return a;");
    });

    it("should get body text from an if statement then block without braces or leading indentation", () => {
      const code = "function test() {\n    if (cond) {\n        const a = 1;\n        if (other) {\n            return a;\n        }\n    }\n}";
      const { descendant } = getInfoFromTextWithDescendant<IfStatement>(code, SyntaxKind.IfStatement);
      const block = descendant.getThenStatement().asKindOrThrow(SyntaxKind.Block);
      expect(block.getBodyText()).to.equal("const a = 1;\nif (other) {\n    return a;\n}");
    });

    it("should get body text from an else block", () => {
      const code = "if (cond) {\n    return 1;\n} else {\n    const a = 2;\n    return a;\n}";
      const { descendant } = getInfoFromTextWithDescendant<IfStatement>(code, SyntaxKind.IfStatement);
      const block = descendant.getElseStatement()!.asKindOrThrow(SyntaxKind.Block);
      expect(block.getBodyText()).to.equal("const a = 2;\nreturn a;");
    });

    it("should preserve continuation indentation in multiline statements", () => {
      doTest(
        "function f() {\n    if (a) {\n        const x =\n            1 + 2;\n    }\n}",
        "const x =\n    1 + 2;",
        { blockIndex: 1 },
      );
    });

    it("should preserve comments inside the block", () => {
      doTest("{\n    // only line comment\n}", "// only line comment");
      doTest("{ /* only block comment */ }", "/* only block comment */");
      doTest("{\n    /*\n     * multiline\n     */\n}", "/*\n * multiline\n */");
      doTest(
        "{\n    // leading\n    const a = 1;\n    // trailing\n}",
        "// leading\nconst a = 1;\n// trailing",
      );
      doTest("if (a) { // inline\n    return 1;\n}", "// inline\nreturn 1;");
      doTest("{\n    return 1; // trailing on line\n}", "return 1; // trailing on line");
    });

    it("should not include comments outside the closing brace", () => {
      doTest("if (a) {\n    return 1;\n} // outside", "return 1;");
      doTest("if (a) {} /* outside */", "");
      doTest("if (a) { return 1; } // outside", "return 1;");
    });

    it("should preserve empty lines and strip whitespace-only lines", () => {
      doTest(
        "if (a) {\n    const x = 1;\n\n    \n    const y = 2;\n}",
        "const x = 1;\n\n\nconst y = 2;",
      );
    });

    it("should not remove indentation inside template literals", () => {
      doTest(
        "if (a) {\n    const s = `\n        hello\n    `;\n    return s;\n}",
        "const s = `\n        hello\n    `;\nreturn s;",
      );
      doTest(
        "if (a) {\n    const s = `\nhello\n`;\n}",
        "const s = `\nhello\n`;",
      );
      doTest(
        "if (a) {\n    const s = `\nhello\n`;\n    return s;\n}",
        "const s = `\nhello\n`;\nreturn s;",
      );
      doTest(
        "if (a) {\r\n    const s = `\r\nhello\r\n`;\r\n    return s;\r\n}",
        "const s = `\r\nhello\r\n`;\r\nreturn s;",
      );
    });

    it("should strip leading whitespace on the first line when a subsequent line is less indented", () => {
      doTest(
        "function f() {\n    const a = 1;\nconst b = 2;\n}",
        "const a = 1;\nconst b = 2;",
      );
      doTest(
        "function f() {\n        const a = 1;\n    const b = 2;\n}",
        "const a = 1;\nconst b = 2;",
      );
      doTest(
        "function f() {\n    /*\ncomment\n    */\n    return 1;\n}",
        "/*\ncomment\n    */\n    return 1;",
      );
    });

    it("should respect tab and two-space indentation settings", () => {
      doTest(
        "function f() {\n\tif (a) {\n\t\tif (b) {\n\t\t\treturn 1;\n\t\t}\n\t}\n}",
        "if (b) {\n\treturn 1;\n}",
        { indentationText: IndentationText.Tab, blockIndex: 1 },
      );
      doTest(
        "function f() {\n  if (a) {\n    if (b) {\n      return 1;\n    }\n  }\n}",
        "if (b) {\n  return 1;\n}",
        { indentationText: IndentationText.TwoSpaces, blockIndex: 1 },
      );
    });

    it("should handle CRLF line endings", () => {
      doTest("if (a) {\r\n    const x = 1;\r\n    return x;\r\n}", "const x = 1;\r\nreturn x;");
    });

    it("should work on try, catch, finally, and function body blocks", () => {
      const code = "function f() {\n    try {\n        a();\n    } catch (e) {\n        b();\n    } finally {\n        c();\n    }\n}";
      const { firstChild } = getInfoFromText<FunctionDeclaration>(code);
      const tryStmt = firstChild.getFirstDescendantByKindOrThrow(SyntaxKind.TryStatement);
      expect(tryStmt.getTryBlock().getBodyText()).to.equal("a();");
      expect(tryStmt.getCatchClauseOrThrow().getBlock().getBodyText()).to.equal("b();");
      expect(tryStmt.getFinallyBlockOrThrow().getBodyText()).to.equal("c();");
      expect(firstChild.getBodyOrThrow().asKindOrThrow(SyntaxKind.Block).getBodyText()).to.equal(
        "try {\n    a();\n} catch (e) {\n    b();\n} finally {\n    c();\n}",
      );
    });
  });

  describe(nameof<Block>("setBodyText"), () => {
    function doTest(
      startCode: string,
      newText: string | WriterFunction,
      expectedCode: string,
      opts?: { indentationText?: IndentationText; newLineKind?: NewLineKind; blockIndex?: number },
    ) {
      const { sourceFile, project } = getInfoFromText(startCode);
      if (opts?.indentationText != null)
        project.manipulationSettings.set({ indentationText: opts.indentationText });
      if (opts?.newLineKind != null)
        project.manipulationSettings.set({ newLineKind: opts.newLineKind });
      const block = sourceFile.getDescendantsOfKind(SyntaxKind.Block)[opts?.blockIndex ?? 0];
      const returnValue = block.setBodyText(newText);
      expect(returnValue).to.equal(block);
      expect(block.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should set the body text when empty", () => {
      doTest("{}", "var myVar;", "{\n    var myVar;\n}");
      doTest("if (a) {}", "return 1;", "if (a) {\n    return 1;\n}");
    });

    it("should set the body text when not empty", () => {
      doTest("if (a) { return 1; }", "const x = 2;\nreturn x;", "if (a) {\n    const x = 2;\n    return x;\n}");
      doTest(
        "if (a) {\n    const old = 1;\n}",
        "const updated = 2;",
        "if (a) {\n    const updated = 2;\n}",
      );
    });

    it("should set the body text to empty when providing an empty string", () => {
      doTest("if (a) { /* some text */ }", "", "if (a) {\n}");
      doTest("function f() {\n    if (a) {\n        return 1;\n    }\n}", "", "function f() {\n    if (a) {\n    }\n}", { blockIndex: 1 });
    });

    it("should not indent an empty line", () => {
      doTest("{}", "var myVar;\n\n'test';", "{\n    var myVar;\n\n    'test';\n}");
    });

    describe("using a writer", () => {
      it("should set the body text with only one ending newline when writing a line at the end", () => {
        doTest(
          "if (a) {}",
          writer => {
            writer.writeLine("test;").writeLine("test2;");
          },
          "if (a) {\n    test;\n    test2;\n}",
        );
      });

      it("should set the body text with only one ending newline when not writing a line at the end", () => {
        doTest(
          "if (a) {}",
          writer => {
            writer.writeLine("test;").write("test2;");
          },
          "if (a) {\n    test;\n    test2;\n}",
        );
      });

      it("should set empty body when writer writes nothing", () => {
        doTest("if (a) { return 1; }", () => {}, "if (a) {\n}");
      });

      it("should indent nested writer blocks inside an indented block", () => {
        doTest(
          "function f() {\n    if (cond) {}\n}",
          writer => {
            writer.write("if (other)").block(() => {
              writer.writeLine("return 1;");
            });
          },
          "function f() {\n    if (cond) {\n        if (other) {\n            return 1;\n        }\n    }\n}",
          { blockIndex: 1 },
        );
      });
    });

    it("should indent nested if and else blocks correctly", () => {
      doTest(
        "class C {\n    myMethod() {\n        if (a) {\n            return 1;\n        } else {\n            return 2;\n        }\n    }\n}",
        "const x = 1;\nif (b) {\n    return x;\n}",
        "class C {\n    myMethod() {\n        if (a) {\n            const x = 1;\n            if (b) {\n                return x;\n            }\n        } else {\n            return 2;\n        }\n    }\n}",
        { blockIndex: 1 },
      );
      doTest(
        "class C {\n    myMethod() {\n        if (a) {\n            return 1;\n        } else {\n            return 2;\n        }\n    }\n}",
        "return 3;",
        "class C {\n    myMethod() {\n        if (a) {\n            return 1;\n        } else {\n            return 3;\n        }\n    }\n}",
        { blockIndex: 2 },
      );
    });

    it("should indent try, catch, and finally blocks inside a function", () => {
      const code = "function f() {\n    try {\n        a();\n    } catch (e) {\n        b();\n    } finally {\n        c();\n    }\n}";
      const { sourceFile } = getInfoFromText(code);
      const tryStmt = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.TryStatement);
      tryStmt.getTryBlock().setBodyText("x();");
      tryStmt.getCatchClauseOrThrow().getBlock().setBodyText("y();");
      tryStmt.getFinallyBlockOrThrow().setBodyText("z();");
      expect(sourceFile.getFullText()).to.equal(
        "function f() {\n    try {\n        x();\n    } catch (e) {\n        y();\n    } finally {\n        z();\n    }\n}",
      );
    });

    it("should indent standalone nested blocks inside functions and namespaces", () => {
      doTest(
        "function f() {\n    {\n        const a = 1;\n    }\n}",
        "const b = 2;",
        "function f() {\n    {\n        const b = 2;\n    }\n}",
        { blockIndex: 1 },
      );
      doTest(
        "namespace N {\n    {\n        const a = 1;\n    }\n}",
        "const b = 2;",
        "namespace N {\n    {\n        const b = 2;\n    }\n}",
        { blockIndex: 0 },
      );
    });

    it("should indent blocks in loops, labeled statements, case clauses, and static blocks", () => {
      doTest(
        "function f() {\n    for (let i = 0; i < 1; i++) {\n        a();\n    }\n}",
        "b();",
        "function f() {\n    for (let i = 0; i < 1; i++) {\n        b();\n    }\n}",
        { blockIndex: 1 },
      );
      doTest(
        "function f() {\n    lbl: {\n        a();\n    }\n}",
        "b();",
        "function f() {\n    lbl: {\n        b();\n    }\n}",
        { blockIndex: 1 },
      );
      doTest(
        "switch (x) {\n    case 1: {\n        break;\n    }\n}",
        "a();\nbreak;",
        "switch (x) {\n    case 1: {\n        a();\n        break;\n    }\n}",
      );
      const { firstChild, sourceFile } = getInfoFromText<ClassDeclaration>("class C {\n    static {\n        a();\n    }\n}");
      firstChild.getStaticBlocks()[0].getBody().asKindOrThrow(SyntaxKind.Block).setBodyText("b();");
      expect(sourceFile.getFullText()).to.equal("class C {\n    static {\n        b();\n    }\n}");
    });

    it("should respect tab and two-space indentation settings", () => {
      doTest(
        "function f() {\n\ttry {\n\t\ta();\n\t} catch {}\n}",
        "const x = 1;\nconst y = 2;",
        "function f() {\n\ttry {\n\t\tconst x = 1;\n\t\tconst y = 2;\n\t} catch {}\n}",
        { indentationText: IndentationText.Tab, blockIndex: 1 },
      );
      doTest(
        "function f() {\n  if (a) {\n    b();\n  }\n}",
        "const x = 1;\nconst y = 2;",
        "function f() {\n  if (a) {\n    const x = 1;\n    const y = 2;\n  }\n}",
        { indentationText: IndentationText.TwoSpaces, blockIndex: 1 },
      );
    });

    it("should respect CRLF newline settings", () => {
      doTest(
        "function f() {\r\n    if (a) {}\r\n}",
        "const x = 1;\nconst y = 2;",
        "function f() {\r\n    if (a) {\r\n        const x = 1;\r\n        const y = 2;\r\n    }\r\n}",
        { newLineKind: NewLineKind.CarriageReturnLineFeed, blockIndex: 1 },
      );
      doTest(
        "if (a) { return 1; }",
        writer => {
          writer.writeLine("const x = 1;").write("return x;");
        },
        "if (a) {\r\n    const x = 1;\r\n    return x;\r\n}",
        { newLineKind: NewLineKind.CarriageReturnLineFeed },
      );
    });

    it("should allow chaining setBodyText and reading back with getBodyText", () => {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<IfStatement>("if (cond) {\n    old();\n}", SyntaxKind.IfStatement);
      const block = descendant.getThenStatement().asKindOrThrow(SyntaxKind.Block);
      const bodyText = block.setBodyText("const a = 1;\nreturn a;").getBodyText();
      expect(bodyText).to.equal("const a = 1;\nreturn a;");
      expect(sourceFile.getFullText()).to.equal("if (cond) {\n    const a = 1;\n    return a;\n}");
    });

    it("should round-trip body text between blocks at different indentation levels", () => {
      const code = "function f() {\n    if (a) {\n        const x = 1;\n        if (b) {\n            return x;\n        }\n    }\n}\nif (c) {}";
      const { sourceFile } = getInfoFromText(code);
      const ifStatements = sourceFile.getDescendantsOfKind(SyntaxKind.IfStatement);
      const sourceBlock = ifStatements[0].getThenStatement().asKindOrThrow(SyntaxKind.Block);
      const targetBlock = ifStatements[2].getThenStatement().asKindOrThrow(SyntaxKind.Block);

      targetBlock.setBodyText(sourceBlock.getBodyText());
      expect(sourceFile.getFullText()).to.equal(
        "function f() {\n    if (a) {\n        const x = 1;\n        if (b) {\n            return x;\n        }\n    }\n}\nif (c) {\n    const x = 1;\n    if (b) {\n        return x;\n    }\n}",
      );
    });
  });
});
