import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { TypePredicateNode } from "../../../../compiler";
import { WriterFunction } from "../../../../types";
import { getInfoFromText } from "../../testHelpers";

describe("TypePredicateNode", () => {
  function getTypePredicateNode(text: string) {
    const { sourceFile } = getInfoFromText(text);
    return sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.TypePredicate);
  }

  function getInfo(text: string) {
    const { sourceFile } = getInfoFromText(text);
    return {
      sourceFile,
      node: sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.TypePredicate),
    };
  }

  describe(nameof<TypePredicateNode>("getParameterNameNode"), () => {
    it("should get", () => {
      expect(getTypePredicateNode("function test(asdf): asdf is string {}").getParameterNameNode().getText()).to.equal("asdf");
    });
  });

  describe(nameof<TypePredicateNode>("setParameterName"), () => {
    function doTest(text: string, newName: string, expectedText: string, expectedParamText: string, expectedKind: SyntaxKind) {
      const { sourceFile, node } = getInfo(text);
      const typeNode = node.getTypeNode();
      const assertsModifier = node.getAssertsModifier();
      const result = node.setParameterName(newName);
      expect(result).to.equal(node);
      expect(node.wasForgotten()).to.be.false;
      if (typeNode != null)
        expect(typeNode.wasForgotten()).to.be.false;
      if (assertsModifier != null)
        expect(assertsModifier.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(node.getParameterNameNode().getText()).to.equal(expectedParamText);
      expect(node.getParameterNameNode().getKind()).to.equal(expectedKind);
    }

    it("should set parameter name between identifiers and this while preserving asserts and type", () => {
      doTest("function test(x: unknown): x is string {}", "y", "function test(x: unknown): y is string {}", "y", SyntaxKind.Identifier);
      doTest("function test(x: unknown): x is string {}", "this", "function test(x: unknown): this is string {}", "this", SyntaxKind.ThisType);
      doTest("function test(this: unknown): this is string {}", "x", "function test(this: unknown): x is string {}", "x", SyntaxKind.Identifier);
      doTest("function test(c: unknown): asserts c {}", "cond", "function test(c: unknown): asserts cond {}", "cond", SyntaxKind.Identifier);
      doTest("function test(c: unknown): asserts c {}", "this", "function test(c: unknown): asserts this {}", "this", SyntaxKind.ThisType);
      doTest("function test(c: unknown): asserts c is string {}", "this", "function test(c: unknown): asserts this is string {}", "this", SyntaxKind.ThisType);
      doTest(
        "function test(c: unknown): asserts /* c */ c is string {}",
        "  y  ",
        "function test(c: unknown): asserts /* c */ y is string {}",
        "y",
        SyntaxKind.Identifier,
      );
    });

    it("should forget the replaced parameter name when changing between identifier and this", () => {
      {
        const { node } = getInfo("function test(x: unknown): x is string {}");
        const oldParam = node.getParameterNameNode();
        node.setParameterName("this");
        expect(oldParam.wasForgotten()).to.be.true;
        expect(node.wasForgotten()).to.be.false;
      }
      {
        const { node } = getInfo("function test(this: unknown): this is string {}");
        const oldParam = node.getParameterNameNode();
        node.setParameterName("x");
        expect(oldParam.wasForgotten()).to.be.true;
        expect(node.wasForgotten()).to.be.false;
      }
    });

    it("should not reparse when unchanged and throw on empty/whitespace", () => {
      const { sourceFile, node } = getInfo("function test(x: unknown): x is string {}");
      const originalCompilerNode = sourceFile.compilerNode;
      expect(node.setParameterName("x")).to.equal(node);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);

      expect(() => node.setParameterName("")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => node.setParameterName("   ")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
    });
  });

  describe(nameof<TypePredicateNode>("getTypeNode"), () => {
    function doTest(text: string, expectedText: string | undefined) {
      const node = getTypePredicateNode(text).getTypeNode();
      expect(node?.getText()).to.equal(expectedText);
    }

    it("should get when exists", () => {
      doTest("function test(asdf): asdf is string {}", "string");
    });

    it("should not get when not exists", () => {
      doTest("function test(condition): asserts condition {}", undefined);
    });
  });

  describe(nameof<TypePredicateNode>("getTypeNodeOrThrow"), () => {
    function doTest(text: string, expectedText: string | undefined) {
      const typePredicate = getTypePredicateNode(text);
      if (expectedText == null)
        expect(() => typePredicate.getTypeNodeOrThrow()).to.throw();
      else
        expect(typePredicate.getTypeNodeOrThrow().getText()).to.equal(expectedText);
    }

    it("should get when exists", () => {
      doTest("function test(asdf): asdf is string {}", "string");
    });

    it("should throw when not exists", () => {
      doTest("function test(condition): asserts condition {}", undefined);
    });
  });

  describe(nameof<TypePredicateNode>("setType"), () => {
    function doTest(text: string, newType: string | WriterFunction, expectedText: string, expectedTypeText?: string) {
      const { sourceFile, node } = getInfo(text);
      const paramName = node.getParameterNameNode();
      const assertsModifier = node.getAssertsModifier();
      const result = node.setType(newType);
      expect(result).to.equal(node);
      expect(node.wasForgotten()).to.be.false;
      expect(paramName.wasForgotten()).to.be.false;
      if (assertsModifier != null)
        expect(assertsModifier.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(expectedText);
      if (expectedTypeText != null)
        expect(node.getTypeNodeOrThrow().getText()).to.equal(expectedTypeText);
    }

    it("should replace an existing type node", () => {
      doTest("function f(x: unknown): x is string {}", "number", "function f(x: unknown): x is number {}", "number");
      doTest("function f(x: unknown): x is string {}", "string | number", "function f(x: unknown): x is string | number {}", "string | number");
      doTest("function f(x: unknown): asserts x is string {}", "() => void", "function f(x: unknown): asserts x is () => void {}", "() => void");
      doTest("function f(this: unknown): this is string {}", writer => writer.write("Foo"), "function f(this: unknown): this is Foo {}", "Foo");
      doTest("function f(x: unknown): x is /* c */ string {}", "number", "function f(x: unknown): x is /* c */ number {}", "number");
      doTest("function f(x: unknown): x is(string) {}", "number", "function f(x: unknown): x is number {}", "number");
      doTest("function f(x: unknown): x is string {}", "number // comment", "function f(x: unknown): x is number // comment\n {}", "number");
    });

    it("should insert an is clause when asserting a condition with no type", () => {
      doTest("function f(x: unknown): asserts x {}", "string", "function f(x: unknown): asserts x is string {}", "string");
      doTest(
        "declare function f(x: unknown): asserts x;",
        "string | number",
        "declare function f(x: unknown): asserts x is string | number;",
        "string | number",
      );
      doTest("function f(this: unknown): asserts this {}", "Foo", "function f(this: unknown): asserts this is Foo {}", "Foo");
      doTest("function f(x: unknown): asserts x /* keep */ {}", "string", "function f(x: unknown): asserts x is string /* keep */ {}", "string");
      doTest(
        "function f(x: unknown): asserts x {}",
        writer => writer.write("NonNullable<unknown>"),
        "function f(x: unknown): asserts x is NonNullable<unknown> {}",
      );
      doTest("function f(x: unknown): asserts x {}", "string // comment", "function f(x: unknown): asserts x is string // comment\n {}", "string");
    });

    it("should forget the replaced type node when its syntax kind changes", () => {
      const { node } = getInfo("function f(x: unknown): x is string {}");
      const oldType = node.getTypeNodeOrThrow();
      node.setType("number");
      expect(oldType.wasForgotten()).to.be.true;
      expect(node.wasForgotten()).to.be.false;
    });

    it("should not reparse when unchanged and throw on empty/whitespace", () => {
      const { sourceFile, node } = getInfo("function f(x: unknown): x is string {}");
      const originalCompilerNode = sourceFile.compilerNode;
      expect(node.setType("string")).to.equal(node);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);

      expect(() => node.setType("")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => node.setType("   ")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => node.setType(() => {})).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);

      const assertsInfo = getInfo("function f(x: unknown): asserts x {}");
      const assertsCompilerNode = assertsInfo.sourceFile.compilerNode;
      expect(() => assertsInfo.node.setType("")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => assertsInfo.node.setType("   ")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(assertsInfo.sourceFile.compilerNode).to.equal(assertsCompilerNode);
    });
  });

  describe(nameof<TypePredicateNode>("removeType"), () => {
    it("should remove the is clause from an asserts type predicate", () => {
      {
        const { sourceFile, node } = getInfo("function f(x: unknown): asserts x is string {}");
        const paramName = node.getParameterNameNode();
        const assertsModifier = node.getAssertsModifierOrThrow();
        const oldType = node.getTypeNodeOrThrow();
        const result = node.removeType();
        expect(result).to.equal(node);
        expect(node.wasForgotten()).to.be.false;
        expect(paramName.wasForgotten()).to.be.false;
        expect(assertsModifier.wasForgotten()).to.be.false;
        expect(oldType.wasForgotten()).to.be.true;
        expect(node.getTypeNode()).to.be.undefined;
        expect(sourceFile.getFullText()).to.equal("function f(x: unknown): asserts x {}");
      }
      {
        const { sourceFile, node } = getInfo("declare function f(this: unknown): asserts this is Foo;");
        node.removeType();
        expect(sourceFile.getFullText()).to.equal("declare function f(this: unknown): asserts this;");
      }
      {
        const { sourceFile, node } = getInfo("function f(x: unknown): asserts x /* keep */ is string {}");
        node.removeType();
        expect(sourceFile.getFullText()).to.equal("function f(x: unknown): asserts x /* keep */ {}");
      }
    });

    it("should do nothing when no type exists", () => {
      const { sourceFile, node } = getInfo("function f(x: unknown): asserts x {}");
      const originalCompilerNode = sourceFile.compilerNode;
      expect(node.removeType()).to.equal(node);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
      expect(sourceFile.getFullText()).to.equal("function f(x: unknown): asserts x {}");
    });

    it("should throw InvalidOperationError when there is no asserts modifier", () => {
      const { sourceFile, node } = getInfo("function f(x: unknown): x is string {}");
      const originalCompilerNode = sourceFile.compilerNode;
      expect(() => node.removeType()).to.throw(errors.InvalidOperationError);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
      expect(sourceFile.getFullText()).to.equal("function f(x: unknown): x is string {}");
    });
  });

  describe(nameof<TypePredicateNode>("hasAssertsModifier"), () => {
    function doTest(text: string, expectedValue: boolean) {
      const typePredicate = getTypePredicateNode(text);
      expect(typePredicate.hasAssertsModifier()).to.equal(expectedValue);
    }

    it("should be true when has it", () => {
      doTest("function test(condition): asserts condition {}", true);
    });

    it("should be false when not", () => {
      doTest("function test(asdf): asdf is string {}", false);
    });
  });

  describe(nameof<TypePredicateNode>("setHasAssertsModifier"), () => {
    it("should add and remove the asserts modifier while keeping the predicate and children valid", () => {
      {
        const { sourceFile, node } = getInfo("function f(x: unknown): x is string {}");
        const paramName = node.getParameterNameNode();
        const typeNode = node.getTypeNodeOrThrow();
        const result = node.setHasAssertsModifier(true);
        expect(result).to.equal(node);
        expect(node.wasForgotten()).to.be.false;
        expect(paramName.wasForgotten()).to.be.false;
        expect(typeNode.wasForgotten()).to.be.false;
        expect(node.hasAssertsModifier()).to.be.true;
        expect(sourceFile.getFullText()).to.equal("function f(x: unknown): asserts x is string {}");
      }
      {
        const { sourceFile, node } = getInfo("function f(x: unknown): asserts x is string {}");
        const assertsModifier = node.getAssertsModifierOrThrow();
        const paramName = node.getParameterNameNode();
        const typeNode = node.getTypeNodeOrThrow();
        const result = node.setHasAssertsModifier(false);
        expect(result).to.equal(node);
        expect(node.wasForgotten()).to.be.false;
        expect(assertsModifier.wasForgotten()).to.be.true;
        expect(paramName.wasForgotten()).to.be.false;
        expect(typeNode.wasForgotten()).to.be.false;
        expect(node.hasAssertsModifier()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("function f(x: unknown): x is string {}");
      }
      {
        const { sourceFile, node } = getInfo("function f(this: unknown): /* c */ this is string {}");
        node.setHasAssertsModifier(true);
        expect(sourceFile.getFullText()).to.equal("function f(this: unknown): /* c */ asserts this is string {}");
        node.setHasAssertsModifier(false);
        expect(sourceFile.getFullText()).to.equal("function f(this: unknown): /* c */ this is string {}");
      }
      {
        const { sourceFile, node } = getInfo("function f(x: unknown): asserts /* c */ x is string {}");
        node.setHasAssertsModifier(false);
        expect(sourceFile.getFullText()).to.equal("function f(x: unknown): /* c */ x is string {}");
      }
    });

    it("should collapse a whitespace-only line break before is when removing asserts, and reject line-break comments", () => {
      {
        const { sourceFile, node } = getInfo("function f(x: unknown): asserts x\n  is string {}");
        const assertsModifier = node.getAssertsModifierOrThrow();
        const paramName = node.getParameterNameNode();
        const typeNode = node.getTypeNodeOrThrow();
        node.setHasAssertsModifier(false);
        expect(node.wasForgotten()).to.be.false;
        expect(assertsModifier.wasForgotten()).to.be.true;
        expect(paramName.wasForgotten()).to.be.false;
        expect(typeNode.wasForgotten()).to.be.false;
        expect(node.getParameterNameNode()).to.equal(paramName);
        expect(sourceFile.getFullText()).to.equal("function f(x: unknown): x is string {}");
      }
      {
        const { sourceFile, node } = getInfo("function f(this: unknown): asserts this\n  is string {}");
        const paramName = node.getParameterNameNode();
        const typeNode = node.getTypeNodeOrThrow();
        node.setHasAssertsModifier(false);
        expect(node.wasForgotten()).to.be.false;
        expect(paramName.wasForgotten()).to.be.false;
        expect(typeNode.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("function f(this: unknown): this is string {}");
      }
      {
        const { sourceFile, node } = getInfo("function f(x: unknown): asserts /* c */ x\n  is string {}");
        node.setHasAssertsModifier(false);
        expect(sourceFile.getFullText()).to.equal("function f(x: unknown): /* c */ x is string {}");
      }
      {
        const code = "function f(x: unknown): asserts x // comment\n  is string {}";
        const { sourceFile, node } = getInfo(code);
        const originalCompilerNode = sourceFile.compilerNode;
        expect(() => node.setHasAssertsModifier(false)).to.throw(errors.InvalidOperationError);
        expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
        expect(sourceFile.getFullText()).to.equal(code);
      }
      {
        const code = "function f(x: unknown): asserts x /* a\nb */ is string {}";
        const { sourceFile, node } = getInfo(code);
        const originalCompilerNode = sourceFile.compilerNode;
        expect(() => node.setHasAssertsModifier(false)).to.throw(errors.InvalidOperationError);
        expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
        expect(sourceFile.getFullText()).to.equal(code);
      }
    });

    it("should not reparse when setting the same value", () => {
      {
        const { sourceFile, node } = getInfo("function f(x: unknown): x is string {}");
        const originalCompilerNode = sourceFile.compilerNode;
        expect(node.setHasAssertsModifier(false)).to.equal(node);
        expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
      }
      {
        const { sourceFile, node } = getInfo("function f(x: unknown): asserts x {}");
        const originalCompilerNode = sourceFile.compilerNode;
        expect(node.setHasAssertsModifier(true)).to.equal(node);
        expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
      }
    });

    it("should throw InvalidOperationError when removing asserts without a type node", () => {
      const { sourceFile, node } = getInfo("function f(x: unknown): asserts x {}");
      const originalCompilerNode = sourceFile.compilerNode;
      expect(() => node.setHasAssertsModifier(false)).to.throw(errors.InvalidOperationError);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
      expect(sourceFile.getFullText()).to.equal("function f(x: unknown): asserts x {}");
    });

    it("should produce valid TypeScript across chained mutations", () => {
      const { sourceFile } = getInfoFromText("declare function assertVal(x: unknown, y: unknown): asserts x;", { includeLibDts: true });
      const node = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.TypePredicate);
      node.setParameterName("y").setType("string").setHasAssertsModifier(false);
      expect(sourceFile.getFullText()).to.equal("declare function assertVal(x: unknown, y: unknown): y is string;");
      expect(sourceFile.getPreEmitDiagnostics()).to.deep.equal([]);
    });
  });

  describe(nameof<TypePredicateNode>("getAssertsModifier"), () => {
    function doTest(text: string, expectedValue: boolean) {
      const node = getTypePredicateNode(text).getAssertsModifier();
      expect(node?.getText()).to.equal(expectedValue ? "asserts" : undefined);
    }

    it("should get when has it", () => {
      doTest("function test(condition): asserts condition {}", true);
    });

    it("should not when not", () => {
      doTest("function test(asdf): asdf is string {}", false);
    });
  });

  describe(nameof<TypePredicateNode>("getAssertsModifierOrThrow"), () => {
    function doTest(text: string, expectedValue: boolean) {
      const typePredicate = getTypePredicateNode(text);
      if (expectedValue)
        expect(typePredicate.getAssertsModifierOrThrow().getText()).to.equal("asserts");
      else
        expect(() => typePredicate.getAssertsModifierOrThrow()).to.throw();
    }

    it("should get when has it", () => {
      doTest("function test(condition): asserts condition {}", true);
    });

    it("should not when not", () => {
      doTest("function test(asdf): asdf is string {}", false);
    });
  });
});
