import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { OptionalTypeNode } from "../../../../compiler";
import { WriterFunction } from "../../../../types";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("OptionalTypeNode", () => {
  function getNode(text: string) {
    return getInfoFromTextWithDescendant<OptionalTypeNode>(text, SyntaxKind.OptionalType);
  }

  describe(nameof<OptionalTypeNode>("getTypeNode"), () => {
    function doTest(text: string, expected: string) {
      const { descendant } = getNode(text);
      expect(descendant.getTypeNode().getText()).to.equal(expected);
    }

    it("should get the type", () => {
      doTest("type T = [string, number?]", "number");
    });
  });

  describe(nameof<OptionalTypeNode>("setType"), () => {
    function doTest(text: string, newType: string | WriterFunction, expectedText: string, expectedTypeText?: string) {
      const { sourceFile, descendant } = getNode(text);
      const result = descendant.setType(newType);
      expect(result).to.equal(descendant);
      expect(descendant.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(expectedText);
      if (expectedTypeText != null)
        expect(descendant.getTypeNode().getText()).to.equal(expectedTypeText);
    }

    it("should set high-precedence types without unnecessary parentheses", () => {
      doTest("type T = [string, number?];", "boolean", "type T = [string, boolean?];", "boolean");
      doTest("type T = [number?];", "string[]", "type T = [string[]?];", "string[]");
      doTest("type T = [number?];", "Obj['k']", "type T = [Obj['k']?];", "Obj['k']");
      doTest("type T = [number?];", "Foo<T>", "type T = [Foo<T>?];", "Foo<T>");
      doTest("type T = [number?];", "{ a: number }", "type T = [{ a: number }?];", "{ a: number }");
      doTest("type T = [(A | B)?];", "string", "type T = [string?];", "string");
    });

    it("should parenthesize lower-precedence types and avoid double-parenthesizing", () => {
      doTest("type T = [number?];", "A | B", "type T = [(A | B)?];", "(A | B)");
      doTest("type T = [number?];", "| A", "type T = [(| A)?];", "(| A)");
      doTest("type T = [number?];", "A & B", "type T = [(A & B)?];", "(A & B)");
      doTest("type T = [number?];", "() => void", "type T = [(() => void)?];", "(() => void)");
      doTest("type T = [number?];", "new () => Foo", "type T = [(new () => Foo)?];", "(new () => Foo)");
      doTest("type T = [number?];", "T extends U ? X : Y", "type T = [(T extends U ? X : Y)?];", "(T extends U ? X : Y)");
      doTest("type T = [number?];", "keyof T", "type T = [(keyof T)?];", "(keyof T)");
      doTest("type T = [number?];", "readonly T[]", "type T = [(readonly T[])?];", "(readonly T[])");
      doTest("type T = [number?];", "(A | B)", "type T = [(A | B)?];", "(A | B)");
      doTest("type T = [number?];", "?string", "type T = [(?string)?];", "(?string)");
      doTest("type T = [number?];", "function(number): string", "type T = [(function(number): string)?];", "(function(number): string)");
      doTest("type T = [number?];", "string?", "type T = [((string)?)?];", "((string)?)");
      doTest("type T = [number?];", "string[]?", "type T = [(string[]?)?];", "(string[]?)");
    });

    it("should forget the replaced inner type when its syntax kind changes", () => {
      const { descendant } = getNode("type T = [number?];");
      const oldType = descendant.getTypeNode();
      descendant.setType("A | B");
      expect(oldType.wasForgotten()).to.be.true;
      expect(descendant.wasForgotten()).to.be.false;
    });

    it("should support writer functions and preserve comments", () => {
      doTest("type T = [/* c */ number?];", "A | B", "type T = [/* c */ (A | B)?];", "(A | B)");
      doTest("type T = [number?];", writer => writer.write("A | B"), "type T = [(A | B)?];", "(A | B)");
      doTest("type T = [number?];", "A | B // opt", "type T = [(A | B // opt\n)?];", "(A | B // opt\n)");
      doTest("type T = [number?];", "string // opt", "type T = [(string // opt\n)?];", "(string // opt\n)");
      doTest("type T = [number?];", writer => writer.writeLine("string"), "type T = [string?];", "string");
    });

    it("should not reparse when unchanged and throw on empty/whitespace", () => {
      const { sourceFile, descendant } = getNode("type T = [(A | B)?];");
      const originalCompilerNode = sourceFile.compilerNode;
      expect(descendant.setType("A | B")).to.equal(descendant);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);

      expect(() => descendant.setType("")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => descendant.setType("   ")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => descendant.setType(() => {})).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
    });

    it("should produce valid TypeScript with no pre-emit diagnostics", () => {
      const { sourceFile, descendant } = getInfoFromTextWithDescendant<OptionalTypeNode>(
        "type T = [string, number?];",
        SyntaxKind.OptionalType,
        { includeLibDts: true },
      );
      descendant.setType("number | boolean");
      expect(sourceFile.getPreEmitDiagnostics()).to.deep.equal([]);
    });
  });
});
