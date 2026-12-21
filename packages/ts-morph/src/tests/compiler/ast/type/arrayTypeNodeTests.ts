import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ArrayTypeNode } from "../../../../compiler";
import { WriterFunction } from "../../../../types";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("ArrayTypeNode", () => {
  function getNode(text: string) {
    return getInfoFromTextWithDescendant<ArrayTypeNode>(text, SyntaxKind.ArrayType);
  }

  describe(nameof<ArrayTypeNode>("getElementTypeNode"), () => {
    it("should get the element type node", () => {
      const { descendant } = getNode("var t: string[]");
      expect(descendant.getElementTypeNode().getText()).to.equal("string");
    });
  });

  describe(nameof<ArrayTypeNode>("setElementType"), () => {
    function doTest(text: string, newType: string | WriterFunction, expectedText: string, expectedElementText?: string) {
      const { sourceFile, descendant } = getNode(text);
      const result = descendant.setElementType(newType);
      expect(result).to.equal(descendant);
      expect(descendant.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(expectedText);
      if (expectedElementText != null)
        expect(descendant.getElementTypeNode().getText()).to.equal(expectedElementText);
    }

    it("should set simple and high-precedence element types without unnecessary parentheses", () => {
      doTest("var t: string[];", "number", "var t: number[];", "number");
      doTest("var t: string[];", "Foo<Bar>", "var t: Foo<Bar>[];", "Foo<Bar>");
      doTest("var t: string[];", "Ns.Foo", "var t: Ns.Foo[];", "Ns.Foo");
      doTest("var t: string[];", "number[]", "var t: number[][];", "number[]");
      doTest("var t: string[];", "Obj[\"k\"]", "var t: Obj[\"k\"][];", "Obj[\"k\"]");
      doTest("var t: string[];", "{ a: number }", "var t: { a: number }[];", "{ a: number }");
      doTest("var t: string[];", "[string, number]", "var t: [string, number][];", "[string, number]");
      doTest("var t: string[];", "typeof foo", "var t: typeof foo[];", "typeof foo");
      doTest("var t: string[];", "this", "var t: this[];", "this");
      doTest("var t: string[];", "{ readonly a: number }", "var t: { readonly a: number }[];", "{ readonly a: number }");
      doTest("var t: string[];", "`a\nb`", "var t: `a\nb`[];", "`a\nb`");
      doTest("var t: (A | B)[];", "string", "var t: string[];", "string");
    });

    it("should parenthesize lower-precedence element types and avoid double-parenthesizing", () => {
      doTest("var t: string[];", "A | B", "var t: (A | B)[];", "(A | B)");
      doTest("var t: string[];", "| A | B", "var t: (| A | B)[];", "(| A | B)");
      doTest("var t: string[];", "| A", "var t: (| A)[];", "(| A)");
      doTest("var t: string[];", "A & B", "var t: (A & B)[];", "(A & B)");
      doTest("var t: string[];", "& A & B", "var t: (& A & B)[];", "(& A & B)");
      doTest("var t: string[];", "() => void", "var t: (() => void)[];", "(() => void)");
      doTest("var t: string[];", "<T>(x: T) => T", "var t: (<T>(x: T) => T)[];", "(<T>(x: T) => T)");
      doTest("var t: string[];", "new () => Foo", "var t: (new () => Foo)[];", "(new () => Foo)");
      doTest("var t: string[];", "abstract new () => Foo", "var t: (abstract new () => Foo)[];", "(abstract new () => Foo)");
      doTest("var t: string[];", "T extends U ? X : Y", "var t: (T extends U ? X : Y)[];", "(T extends U ? X : Y)");
      doTest("var t: string[];", "keyof T", "var t: (keyof T)[];", "(keyof T)");
      doTest("var t: string[];", "readonly T[]", "var t: (readonly T[])[];", "(readonly T[])");
      doTest("var t: string[];", "readonly [string]", "var t: (readonly [string])[];", "(readonly [string])");
      doTest("var t: string[];", "unique symbol", "var t: (unique symbol)[];", "(unique symbol)");
      doTest("type X<T> = T extends string[] ? 1 : 2;", "infer R", "type X<T> = T extends (infer R)[] ? 1 : 2;", "(infer R)");
      doTest(
        "type X<T> = T extends string[] ? 1 : 2;",
        "infer R extends string",
        "type X<T> = T extends (infer R extends string)[] ? 1 : 2;",
        "(infer R extends string)",
      );
      doTest("var t: string[];", "(A | B)", "var t: (A | B)[];", "(A | B)");
      doTest("var t: string[];", "(A | B) | C", "var t: ((A | B) | C)[];", "((A | B) | C)");
      doTest("var t: string[];", "?string", "var t: (?string)[];", "(?string)");
      doTest("var t: string[];", "!?string", "var t: (!?string)[];", "(!?string)");
      doTest("var t: string[];", "function(number): string", "var t: (function(number): string)[];", "(function(number): string)");
      doTest("var t: string[];", "function(number)", "var t: function(number)[];", "function(number)");
      doTest("var t: string[];", "string?", "var t: ((string)?)[];", "((string)?)");
      doTest("var t: string[];", "string[]?", "var t: (string[]?)[];", "(string[]?)");
    });

    it("should forget the replaced element type when its syntax kind changes", () => {
      const { descendant } = getNode("var t: string[];");
      const oldElement = descendant.getElementTypeNode();
      descendant.setElementType("A | B");
      expect(oldElement.wasForgotten()).to.be.true;
      expect(descendant.wasForgotten()).to.be.false;
      expect(descendant.getElementTypeNode().getKind()).to.equal(SyntaxKind.ParenthesizedType);
    });

    it("should support writer functions including multi-line object types", () => {
      doTest("var t: string[];", writer => writer.write("A | B"), "var t: (A | B)[];", "(A | B)");
      doTest(
        "namespace N {\n    type T = string[];\n}",
        writer => writer.block(() => writer.writeLine("a: number;")),
        "namespace N {\n    type T = {\n        a: number;\n    }[];\n}",
      );
      doTest("var t: string[];", writer => writer.writeLine("number"), "var t: number[];", "number");
    });

    it("should preserve leading comments and handle trailing comments cleanly", () => {
      doTest("var t: /* lead */ string[];", "A | B", "var t: /* lead */ (A | B)[];", "(A | B)");
      doTest("var t: string[];", "/* lead */ A | B", "var t: /* lead */ (A | B)[];", "(A | B)");
      doTest("var t: string[];", "A | B // comment", "var t: (A | B // comment\n)[];", "(A | B // comment\n)");
      doTest("var t: string[];", "number // comment", "var t: (number // comment\n)[];", "(number // comment\n)");
      doTest("var t: string[];", "number /* a\nb */", "var t: (number /* a\nb */)[];", "(number /* a\nb */)");
      doTest(
        "namespace N {\n    type T = string[];\n}",
        "A | B // comment",
        "namespace N {\n    type T = (A | B // comment\n    )[];\n}",
      );
    });

    it("should prevent token merging when preceded by a keyword without space", () => {
      doTest("type T = keyof(A | B)[];", "U", "type T = keyof U[];", "U");
    });

    it("should not reparse when setting the same element type", () => {
      const { sourceFile, descendant } = getNode("var t: (A | B)[];");
      const originalCompilerNode = sourceFile.compilerNode;
      const originalElement = descendant.getElementTypeNode();

      expect(descendant.setElementType("(A | B)")).to.equal(descendant);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
      expect(originalElement.wasForgotten()).to.be.false;

      expect(descendant.setElementType("A | B")).to.equal(descendant);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
      expect(originalElement.wasForgotten()).to.be.false;
    });

    it("should throw on empty or whitespace input without modifying the source file", () => {
      const { sourceFile, descendant } = getNode("var t: string[];");
      const originalCompilerNode = sourceFile.compilerNode;

      expect(() => descendant.setElementType("")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => descendant.setElementType("   ")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => descendant.setElementType(() => {})).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => descendant.setElementType(writer => writer.write(" \n "))).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
      expect(sourceFile.getFullText()).to.equal("var t: string[];");
    });

    it("should produce valid TypeScript with no pre-emit diagnostics", () => {
      const { sourceFile, descendant } = getInfoFromTextWithDescendant<ArrayTypeNode>(
        "type A = { a: number }; type B = { b: string }; type T = string[];",
        SyntaxKind.ArrayType,
        { includeLibDts: true },
      );
      descendant.setElementType("A | B");
      expect(sourceFile.getPreEmitDiagnostics()).to.deep.equal([]);
    });
  });
});
