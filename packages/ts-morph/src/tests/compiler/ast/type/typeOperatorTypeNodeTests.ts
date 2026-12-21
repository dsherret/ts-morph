import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { TypeOperatorTypeNode } from "../../../../compiler";
import { WriterFunction } from "../../../../types";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("TypeOperatorTypeNode", () => {
  function getNode(text: string) {
    return getInfoFromTextWithDescendant<TypeOperatorTypeNode>(text, SyntaxKind.TypeOperator);
  }

  describe(nameof<TypeOperatorTypeNode>("getOperator"), () => {
    it("should get the operator", () => {
      expect(getNode("var t: readonly string[];").descendant.getOperator()).to.equal(SyntaxKind.ReadonlyKeyword);
      expect(getNode("var t: keyof T;").descendant.getOperator()).to.equal(SyntaxKind.KeyOfKeyword);
      expect(getNode("declare const s: unique symbol;").descendant.getOperator()).to.equal(SyntaxKind.UniqueKeyword);
    });
  });

  describe(nameof<TypeOperatorTypeNode>("setOperator"), () => {
    function doTest(
      text: string,
      operator: SyntaxKind.KeyOfKeyword | SyntaxKind.UniqueKeyword | SyntaxKind.ReadonlyKeyword,
      expectedText: string,
    ) {
      const { sourceFile, descendant } = getNode(text);
      const innerType = descendant.getTypeNode();
      const result = descendant.setOperator(operator);
      expect(result).to.equal(descendant);
      expect(descendant.wasForgotten()).to.be.false;
      expect(innerType.wasForgotten()).to.be.false;
      expect(descendant.getOperator()).to.equal(operator);
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should change between keyof, readonly, and unique preserving spacing and trivia", () => {
      doTest("type T = keyof string[];", SyntaxKind.ReadonlyKeyword, "type T = readonly string[];");
      doTest("type T = readonly string[];", SyntaxKind.KeyOfKeyword, "type T = keyof string[];");
      doTest("declare const s: unique symbol;", SyntaxKind.KeyOfKeyword, "declare const s: keyof symbol;");
      doTest("declare const s: keyof symbol;", SyntaxKind.UniqueKeyword, "declare const s: unique symbol;");
      doTest("type T = /* lead */ keyof /* mid */ string[];", SyntaxKind.ReadonlyKeyword, "type T = /* lead */ readonly /* mid */ string[];");
      doTest("type T = keyof(A | B);", SyntaxKind.ReadonlyKeyword, "type T = readonly(A | B);");
    });

    it("should not reparse when setting the same operator", () => {
      const { sourceFile, descendant } = getNode("type T = keyof Foo;");
      const originalCompilerNode = sourceFile.compilerNode;
      expect(descendant.setOperator(SyntaxKind.KeyOfKeyword)).to.equal(descendant);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
    });

    it("should throw InvalidOperationError for invalid operators without modifying the source file", () => {
      const { sourceFile, descendant } = getNode("type T = keyof Foo;");
      const originalCompilerNode = sourceFile.compilerNode;
      expect(() => descendant.setOperator(SyntaxKind.TypeOfKeyword as any)).to.throw(errors.InvalidOperationError);
      expect(() => descendant.setOperator(SyntaxKind.StringKeyword as any)).to.throw(errors.InvalidOperationError);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
      expect(sourceFile.getFullText()).to.equal("type T = keyof Foo;");
    });
  });

  describe(nameof<TypeOperatorTypeNode>("getType"), () => {
    it("should get the type", () => {
      const { descendant } = getNode("var t: readonly string;");
      expect(descendant.getTypeNode().getText()).to.equal("string");
    });
  });

  describe(nameof<TypeOperatorTypeNode>("setType"), () => {
    function doTest(text: string, newType: string | WriterFunction, expectedText: string, expectedTypeText?: string) {
      const { sourceFile, descendant } = getNode(text);
      const result = descendant.setType(newType);
      expect(result).to.equal(descendant);
      expect(descendant.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(expectedText);
      if (expectedTypeText != null)
        expect(descendant.getTypeNode().getText()).to.equal(expectedTypeText);
    }

    it("should set high-precedence and nested type-operator types without unnecessary parentheses", () => {
      doTest("type T = keyof Foo;", "Bar", "type T = keyof Bar;", "Bar");
      doTest("type T = keyof Foo;", "readonly Bar[]", "type T = keyof readonly Bar[];", "readonly Bar[]");
      doTest("type T = readonly Foo[];", "keyof Bar[]", "type T = readonly keyof Bar[];", "keyof Bar[]");
      doTest("type T = keyof Foo;", "Bar[]", "type T = keyof Bar[];", "Bar[]");
      doTest("type T = keyof Foo;", "Bar['k']", "type T = keyof Bar['k'];", "Bar['k']");
      doTest("type T = keyof Foo;", "typeof obj", "type T = keyof typeof obj;", "typeof obj");
      doTest("type T<X> = X extends keyof Foo ? 1 : 2;", "infer R", "type T<X> = X extends keyof infer R ? 1 : 2;", "infer R");
      doTest("type T = keyof (A | B);", "Foo", "type T = keyof Foo;", "Foo");
    });

    it("should parenthesize lower-precedence types and avoid double-parenthesizing", () => {
      doTest("type T = keyof Foo;", "A | B", "type T = keyof (A | B);", "(A | B)");
      doTest("type T = keyof Foo;", "| A | B", "type T = keyof (| A | B);", "(| A | B)");
      doTest("type T = keyof Foo;", "A & B", "type T = keyof (A & B);", "(A & B)");
      doTest("type T = keyof Foo;", "& A", "type T = keyof (& A);", "(& A)");
      doTest("type T = keyof Foo;", "() => void", "type T = keyof (() => void);", "(() => void)");
      doTest("type T = keyof Foo;", "new () => Bar", "type T = keyof (new () => Bar);", "(new () => Bar)");
      doTest("type T = keyof Foo;", "T extends U ? X : Y", "type T = keyof (T extends U ? X : Y);", "(T extends U ? X : Y)");
      doTest("type T = keyof Foo | B;", "infer R extends string", "type T = keyof (infer R extends string) | B;", "(infer R extends string)");
      doTest("type T = keyof Foo | B;", "?string", "type T = keyof (?string) | B;", "(?string)");
      doTest("type T = keyof Foo | B;", "!?string", "type T = keyof (!?string) | B;", "(!?string)");
      doTest("type T = keyof Foo | B;", "function(number): string", "type T = keyof (function(number): string) | B;", "(function(number): string)");
      doTest("type T = keyof Foo;", "(A | B)", "type T = keyof (A | B);", "(A | B)");
    });

    it("should preserve spacing, prevent token merging on compact syntax, and handle comments and writers", () => {
      doTest("type T = keyof(A | B);", "Bar", "type T = keyof Bar;", "Bar");
      doTest("type T = keyof(A | B);", "\\u0055", "type T = keyof \\u0055;", "\\u0055");
      doTest("type T = keyof(A | B);", "\\u{55}", "type T = keyof \\u{55};", "\\u{55}");
      doTest("type T = keyof(A | B);", "𐐀", "type T = keyof 𐐀;", "𐐀");
      doTest("type T = keyof(A | B);", "C | D", "type T = keyof(C | D);", "(C | D)");
      doTest("type T = keyof /* c */ Foo;", "A | B", "type T = keyof /* c */ (A | B);", "(A | B)");
      doTest("type T = keyof Foo;", "A | B // union", "type T = keyof (A | B // union\n);", "(A | B // union\n)");
      doTest("type T = [keyof Foo, number];", "Bar // trailing", "type T = [keyof Bar // trailing\n, number];", "Bar");
      doTest("type T = keyof Foo;", writer => writer.write("A | B"), "type T = keyof (A | B);", "(A | B)");
    });

    it("should respect ancestor no-line-break constraints inside conditional check types", () => {
      doTest("type T = keyof Foo extends B ? C : D;", writer => writer.writeLine("Bar"), "type T = keyof Bar extends B ? C : D;", "Bar");
      doTest("type T = keyof Foo extends B ? C : D;", "Bar // comment", "type T = keyof (Bar // comment\n) extends B ? C : D;", "(Bar // comment\n)");
      doTest("type T = keyof Foo extends B ? C : D;", "Bar /* a\nb */", "type T = keyof (Bar /* a\nb */) extends B ? C : D;", "(Bar /* a\nb */)");
      doTest("type T = A | keyof Foo extends B ? C : D;", writer => writer.writeLine("Bar"), "type T = A | keyof Bar extends B ? C : D;", "Bar");
      doTest("type T = A | keyof Foo extends B ? C : D;", "Bar // comment", "type T = A | keyof (Bar // comment\n) extends B ? C : D;", "(Bar // comment\n)");
    });

    it("should forget the replaced inner type when its syntax kind changes", () => {
      const { descendant } = getNode("type T = keyof Foo;");
      const oldType = descendant.getTypeNode();
      descendant.setType("A | B");
      expect(oldType.wasForgotten()).to.be.true;
      expect(descendant.wasForgotten()).to.be.false;
    });

    it("should not reparse when unchanged and throw on empty/whitespace", () => {
      const { sourceFile, descendant } = getNode("type T = keyof (A | B);");
      const originalCompilerNode = sourceFile.compilerNode;
      expect(descendant.setType("A | B")).to.equal(descendant);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);

      expect(() => descendant.setType("")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => descendant.setType("   ")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => descendant.setType(() => {})).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
    });

    it("should produce valid TypeScript with no pre-emit diagnostics", () => {
      const { sourceFile, descendant } = getInfoFromTextWithDescendant<TypeOperatorTypeNode>(
        "type A = { a: number }; type B = { b: string }; type T = keyof A;",
        SyntaxKind.TypeOperator,
        { includeLibDts: true },
      );
      descendant.setType("A | B");
      expect(sourceFile.getPreEmitDiagnostics()).to.deep.equal([]);
    });
  });
});
