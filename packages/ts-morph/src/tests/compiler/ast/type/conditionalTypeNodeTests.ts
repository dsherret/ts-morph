import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ConditionalTypeNode } from "../../../../compiler";
import { WriterFunction } from "../../../../types";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("ConditionalTypeNode", () => {
  function getNode(text: string) {
    return getInfoFromTextWithDescendant<ConditionalTypeNode>(text, SyntaxKind.ConditionalType);
  }
  const { descendant } = getNode("type Test<T> = CheckType extends ExtendsType ? TrueType : FalseType;");

  describe(nameof<ConditionalTypeNode>("getCheckType"), () => {
    it("should get the check type", () => {
      expect(descendant.getCheckType().getText()).to.equal("CheckType");
    });
  });

  describe(nameof<ConditionalTypeNode>("setCheckType"), () => {
    function doTest(text: string, newType: string | WriterFunction, expectedText: string, expectedCheckText?: string) {
      const { sourceFile, descendant } = getNode(text);
      const extendsType = descendant.getExtendsType();
      const trueType = descendant.getTrueType();
      const falseType = descendant.getFalseType();

      const result = descendant.setCheckType(newType);
      expect(result).to.equal(descendant);
      expect(descendant.wasForgotten()).to.be.false;
      expect(extendsType.wasForgotten()).to.be.false;
      expect(trueType.wasForgotten()).to.be.false;
      expect(falseType.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(expectedText);
      if (expectedCheckText != null)
        expect(descendant.getCheckType().getText()).to.equal(expectedCheckText);
    }

    it("should set check types without unnecessary parentheses", () => {
      doTest("type T = A extends B ? C : D;", "X", "type T = X extends B ? C : D;", "X");
      doTest("type T = A extends B ? C : D;", "X | Y", "type T = X | Y extends B ? C : D;", "X | Y");
      doTest("type T = A extends B ? C : D;", "X & Y", "type T = X & Y extends B ? C : D;", "X & Y");
      doTest("type T = A extends B ? C : D;", "keyof X", "type T = keyof X extends B ? C : D;", "keyof X");
      doTest("type T = A extends B ? C : D;", "readonly X[]", "type T = readonly X[] extends B ? C : D;", "readonly X[]");
      doTest("type T = A extends B ? C : D;", "infer R", "type T = infer R extends B ? C : D;", "infer R");
      doTest("type T = A extends B ? C : D;", writer => writer.write("X<Y>"), "type T = X<Y> extends B ? C : D;", "X<Y>");
    });

    it("should parenthesize lower-precedence check types and avoid double-parenthesizing", () => {
      doTest("type T = A extends B ? C : D;", "() => void", "type T = (() => void) extends B ? C : D;", "(() => void)");
      doTest("type T = A extends B ? C : D;", "<U>(x: U) => U", "type T = (<U>(x: U) => U) extends B ? C : D;", "(<U>(x: U) => U)");
      doTest("type T = A extends B ? C : D;", "new () => Foo", "type T = (new () => Foo) extends B ? C : D;", "(new () => Foo)");
      doTest("type T = A extends B ? C : D;", "abstract new () => Foo", "type T = (abstract new () => Foo) extends B ? C : D;", "(abstract new () => Foo)");
      doTest("type T = A extends B ? C : D;", "P extends Q ? R : S", "type T = (P extends Q ? R : S) extends B ? C : D;", "(P extends Q ? R : S)");
      doTest(
        "type T = A extends B ? C : D;",
        "infer R extends () => void",
        "type T = (infer R extends () => void) extends B ? C : D;",
        "(infer R extends () => void)",
      );
      doTest("type T = A extends B ? C : D;", "(() => void)", "type T = (() => void) extends B ? C : D;", "(() => void)");
      doTest("type T = A extends B ? C : D;", "?string", "type T = (?string) extends B ? C : D;", "(?string)");
      doTest("type T = A extends B ? C : D;", "X | ?string", "type T = (X | ?string) extends B ? C : D;", "(X | ?string)");
      doTest("type T = A extends B ? C : D;", "!?string", "type T = (!?string) extends B ? C : D;", "(!?string)");
      doTest(
        "type T = A extends B ? C : D;",
        "function(number): string",
        "type T = (function(number): string) extends B ? C : D;",
        "(function(number): string)",
      );
    });

    it("should prevent token merging with extends and handle trailing comments", () => {
      doTest("type T = (A)extends B ? C : D;", "X", "type T = X extends B ? C : D;", "X");
      doTest("type T = (A)extends B ? C : D;", "\\u{58}", "type T = \\u{58} extends B ? C : D;", "\\u{58}");
      doTest("type T = (A)extends B ? C : D;", "𐐀", "type T = 𐐀 extends B ? C : D;", "𐐀");
      doTest("type T = (A)extends B ? C : D;", "{ a: number }", "type T = { a: number }extends B ? C : D;", "{ a: number }");
      doTest("type T = /* c */ A extends B ? C : D;", "() => void", "type T = /* c */ (() => void) extends B ? C : D;", "(() => void)");
      doTest("type T = A extends B ? C : D;", "() => void // fn", "type T = (() => void // fn\n) extends B ? C : D;", "(() => void // fn\n)");
      doTest("type T = A extends B ? C : D;", "X // comment", "type T = (X // comment\n) extends B ? C : D;", "(X // comment\n)");
      doTest("type T = A extends B ? C : D;", writer => writer.writeLine("X"), "type T = X extends B ? C : D;", "X");
    });

    it("should forget the replaced check type when its syntax kind changes", () => {
      const { descendant } = getNode("type T = A extends B ? C : D;");
      const oldCheck = descendant.getCheckType();
      descendant.setCheckType("() => void");
      expect(oldCheck.wasForgotten()).to.be.true;
      expect(descendant.wasForgotten()).to.be.false;
    });

    it("should not reparse when unchanged and throw on empty/whitespace", () => {
      const { sourceFile, descendant } = getNode("type T = A extends B ? C : D;");
      const originalCompilerNode = sourceFile.compilerNode;
      expect(descendant.setCheckType("A")).to.equal(descendant);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);

      expect(() => descendant.setCheckType("")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => descendant.setCheckType("   ")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => descendant.setCheckType(() => {})).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
    });
  });

  describe(nameof<ConditionalTypeNode>("getExtendsType"), () => {
    it("should get the extends type", () => {
      expect(descendant.getExtendsType().getText()).to.equal("ExtendsType");
    });
  });

  describe(nameof<ConditionalTypeNode>("setExtendsType"), () => {
    function doTest(text: string, newType: string | WriterFunction, expectedText: string, expectedExtendsText?: string) {
      const { sourceFile, descendant } = getNode(text);
      const checkType = descendant.getCheckType();
      const trueType = descendant.getTrueType();
      const falseType = descendant.getFalseType();

      const result = descendant.setExtendsType(newType);
      expect(result).to.equal(descendant);
      expect(descendant.wasForgotten()).to.be.false;
      expect(checkType.wasForgotten()).to.be.false;
      expect(trueType.wasForgotten()).to.be.false;
      expect(falseType.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(expectedText);
      if (expectedExtendsText != null)
        expect(descendant.getExtendsType().getText()).to.equal(expectedExtendsText);
    }

    it("should set extends types without unnecessary parentheses", () => {
      doTest("type T = A extends B ? C : D;", "U", "type T = A extends U ? C : D;", "U");
      doTest("type T = A extends B ? C : D;", "() => void", "type T = A extends () => void ? C : D;", "() => void");
      doTest("type T = A extends B ? C : D;", "new () => Foo", "type T = A extends new () => Foo ? C : D;", "new () => Foo");
      doTest("type T = A extends B ? C : D;", "X | Y", "type T = A extends X | Y ? C : D;", "X | Y");
      doTest("type T = A extends B ? C : D;", "infer R extends string", "type T = A extends infer R extends string ? C : D;", "infer R extends string");
      doTest("type T = A extends B ? C : D;", writer => writer.write("Record<string, unknown>"), "type T = A extends Record<string, unknown> ? C : D;");
    });

    it("should parenthesize nested conditional types and avoid double-parenthesizing", () => {
      doTest("type T = A extends B ? C : D;", "P extends Q ? R : S", "type T = A extends (P extends Q ? R : S) ? C : D;", "(P extends Q ? R : S)");
      doTest("type T = A extends B ? C : D;", "(P extends Q ? R : S)", "type T = A extends (P extends Q ? R : S) ? C : D;", "(P extends Q ? R : S)");
      doTest(
        "type T = A extends B ? C : D;",
        "P extends Q ? R : S // cond",
        "type T = A extends (P extends Q ? R : S // cond\n) ? C : D;",
        "(P extends Q ? R : S // cond\n)",
      );
    });

    it("should prevent token merging with extends and handle trailing comments", () => {
      doTest("type T = A extends(B)?C:D;", "U", "type T = A extends U?C:D;", "U");
      doTest("type T = A extends(B)?C:D;", "\\u0055", "type T = A extends \\u0055?C:D;", "\\u0055");
      doTest("type T = A extends(B)?C:D;", "𐐀", "type T = A extends 𐐀?C:D;", "𐐀");
      doTest("type T = A extends B?C:D;", "string?", "type T = A extends ((string)?)?C:D;", "((string)?)");
      doTest("type T = A extends B?C:D;", "string[]?", "type T = A extends (string[]?)?C:D;", "(string[]?)");
      doTest("type T = A extends /* c */ B ? C : D;", "U", "type T = A extends /* c */ U ? C : D;", "U");
      doTest("type T = A extends B ? C : D;", "U // comment", "type T = A extends U // comment\n ? C : D;", "U");
    });

    it("should forget the replaced extends type when its syntax kind changes", () => {
      const { descendant } = getNode("type T = A extends B ? C : D;");
      const oldExtends = descendant.getExtendsType();
      descendant.setExtendsType("string");
      expect(oldExtends.wasForgotten()).to.be.true;
      expect(descendant.wasForgotten()).to.be.false;
    });

    it("should not reparse when unchanged and throw on empty/whitespace", () => {
      const { sourceFile, descendant } = getNode("type T = A extends B ? C : D;");
      const originalCompilerNode = sourceFile.compilerNode;
      expect(descendant.setExtendsType("B")).to.equal(descendant);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);

      expect(() => descendant.setExtendsType("")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => descendant.setExtendsType(" \t ")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
    });
  });

  describe(nameof<ConditionalTypeNode>("getTrueType"), () => {
    it("should get the true type", () => {
      expect(descendant.getTrueType().getText()).to.equal("TrueType");
    });
  });

  describe(nameof<ConditionalTypeNode>("setTrueType"), () => {
    function doTest(text: string, newType: string | WriterFunction, expectedText: string, expectedTrueText?: string) {
      const { sourceFile, descendant } = getNode(text);
      const checkType = descendant.getCheckType();
      const extendsType = descendant.getExtendsType();
      const falseType = descendant.getFalseType();

      const result = descendant.setTrueType(newType);
      expect(result).to.equal(descendant);
      expect(descendant.wasForgotten()).to.be.false;
      expect(checkType.wasForgotten()).to.be.false;
      expect(extendsType.wasForgotten()).to.be.false;
      expect(falseType.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(expectedText);
      if (expectedTrueText != null)
        expect(descendant.getTrueType().getText()).to.equal(expectedTrueText);
    }

    it("should set the true type including nested conditionals, functions, writers, and comments", () => {
      doTest("type T = A extends B ? C : D;", "X", "type T = A extends B ? X : D;", "X");
      doTest("type T = A extends B ? C : D;", "P extends Q ? R : S", "type T = A extends B ? P extends Q ? R : S : D;", "P extends Q ? R : S");
      doTest("type T = A extends B ? C : D;", "() => void", "type T = A extends B ? () => void : D;", "() => void");
      doTest("type T = A extends B ? C : D;", writer => writer.write("X | Y"), "type T = A extends B ? X | Y : D;", "X | Y");
      doTest("type T = A extends B ? /* c */ C : D;", "X", "type T = A extends B ? /* c */ X : D;", "X");
      doTest("type T = A extends B ? C : D;", "X // comment", "type T = A extends B ? X // comment\n : D;", "X");
      doTest("type T = A extends B?C:D;", "?string", "type T = A extends B? ?string:D;", "?string");
    });

    it("should forget the replaced true type when its syntax kind changes", () => {
      const { descendant } = getNode("type T = A extends B ? C : D;");
      const oldTrue = descendant.getTrueType();
      descendant.setTrueType("string");
      expect(oldTrue.wasForgotten()).to.be.true;
      expect(descendant.wasForgotten()).to.be.false;
    });

    it("should not reparse when unchanged and throw on empty/whitespace", () => {
      const { sourceFile, descendant } = getNode("type T = A extends B ? C : D;");
      const originalCompilerNode = sourceFile.compilerNode;
      expect(descendant.setTrueType("C")).to.equal(descendant);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);

      expect(() => descendant.setTrueType("")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => descendant.setTrueType("  ")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
    });
  });

  describe(nameof<ConditionalTypeNode>("getFalseType"), () => {
    it("should get the false type", () => {
      expect(descendant.getFalseType().getText()).to.equal("FalseType");
    });
  });

  describe(nameof<ConditionalTypeNode>("setFalseType"), () => {
    function doTest(text: string, newType: string | WriterFunction, expectedText: string, expectedFalseText?: string) {
      const { sourceFile, descendant } = getNode(text);
      const checkType = descendant.getCheckType();
      const extendsType = descendant.getExtendsType();
      const trueType = descendant.getTrueType();

      const result = descendant.setFalseType(newType);
      expect(result).to.equal(descendant);
      expect(descendant.wasForgotten()).to.be.false;
      expect(checkType.wasForgotten()).to.be.false;
      expect(extendsType.wasForgotten()).to.be.false;
      expect(trueType.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(expectedText);
      if (expectedFalseText != null)
        expect(descendant.getFalseType().getText()).to.equal(expectedFalseText);
    }

    it("should set the false type including nested conditionals, functions, writers, and comments", () => {
      doTest("type T = A extends B ? C : D;", "Y", "type T = A extends B ? C : Y;", "Y");
      doTest("type T = A extends B ? C : D;", "P extends Q ? R : S", "type T = A extends B ? C : P extends Q ? R : S;", "P extends Q ? R : S");
      doTest("type T = A extends B ? C : D;", "() => void", "type T = A extends B ? C : () => void;", "() => void");
      doTest("type T = A extends B ? C : D;", writer => writer.write("never"), "type T = A extends B ? C : never;", "never");
      doTest("type T = A extends B ? C : /* c */ D;", "Y", "type T = A extends B ? C : /* c */ Y;", "Y");
      doTest("type T = A extends B ? C : D;", "Y // comment", "type T = A extends B ? C : Y // comment\n;", "Y");
    });

    it("should forget the replaced false type when its syntax kind changes", () => {
      const { descendant } = getNode("type T = A extends B ? C : D;");
      const oldFalse = descendant.getFalseType();
      descendant.setFalseType("never");
      expect(oldFalse.wasForgotten()).to.be.true;
      expect(descendant.wasForgotten()).to.be.false;
    });

    it("should not reparse when unchanged and throw on empty/whitespace", () => {
      const { sourceFile, descendant } = getNode("type T = A extends B ? C : D;");
      const originalCompilerNode = sourceFile.compilerNode;
      expect(descendant.setFalseType("D")).to.equal(descendant);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);

      expect(() => descendant.setFalseType("")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => descendant.setFalseType("  ")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
    });

    it("should support chaining all four setters with no pre-emit diagnostics", () => {
      const { sourceFile, descendant } = getInfoFromTextWithDescendant<ConditionalTypeNode>(
        "type T<A, B> = A extends B ? number : string;",
        SyntaxKind.ConditionalType,
        { includeLibDts: true },
      );
      descendant
        .setCheckType("() => A")
        .setExtendsType("B extends string ? () => string : () => number")
        .setTrueType("boolean")
        .setFalseType("never");
      expect(sourceFile.getFullText()).to.equal("type T<A, B> = (() => A) extends (B extends string ? () => string : () => number) ? boolean : never;");
      expect(descendant.wasForgotten()).to.be.false;
      expect(sourceFile.getPreEmitDiagnostics()).to.deep.equal([]);
    });
  });
});
