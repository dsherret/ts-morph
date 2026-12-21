import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { TypeQueryNode } from "../../../../compiler";
import { WriterFunction } from "../../../../types";
import { getInfoFromText } from "../../testHelpers";

describe("TypeQueryNode", () => {
  function getTypeQueryNode(text: string) {
    const { sourceFile } = getInfoFromText(text);
    return {
      sourceFile,
      node: sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.TypeQuery),
    };
  }

  describe(nameof<TypeQueryNode>("getExprName"), () => {
    it("should get", () => {
      expect(getTypeQueryNode("const test: typeof Test").node.getExprName().getText()).to.equal("Test");
    });
  });

  describe(nameof<TypeQueryNode>("setExprName"), () => {
    function doTest(
      text: string,
      newExprName: string | WriterFunction,
      expectedText: string,
      expectedExprName: string,
      expectedKind: SyntaxKind,
    ) {
      const { sourceFile, node } = getTypeQueryNode(text);
      const typeArgs = node.getTypeArguments();
      const result = node.setExprName(newExprName);
      expect(result).to.equal(node);
      expect(node.wasForgotten()).to.be.false;
      for (const arg of typeArgs)
        expect(arg.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(node.getExprName().getText()).to.equal(expectedExprName);
      expect(node.getExprName().getKind()).to.equal(expectedKind);
    }

    it("should set identifier and qualified expression names while preserving typeof spacing, trivia, and type arguments", () => {
      doTest("const test: typeof foo;", "bar", "const test: typeof bar;", "bar", SyntaxKind.Identifier);
      doTest("const test: typeof foo;", "bar.baz", "const test: typeof bar.baz;", "bar.baz", SyntaxKind.QualifiedName);
      doTest("const test: typeof foo.bar;", "baz", "const test: typeof baz;", "baz", SyntaxKind.Identifier);
      doTest("const test: typeof foo<number>;", "bar.baz", "const test: typeof bar.baz<number>;", "bar.baz", SyntaxKind.QualifiedName);
      doTest("const test: typeof /* c */ foo<number>;", "bar", "const test: typeof /* c */ bar<number>;", "bar", SyntaxKind.Identifier);
      doTest("const test: typeof foo<number>;", writer => writer.write("a.b"), "const test: typeof a.b<number>;", "a.b", SyntaxKind.QualifiedName);
      doTest("const test: typeof foo<number>;", writer => writer.writeLine("bar"), "const test: typeof bar<number>;", "bar", SyntaxKind.Identifier);
      doTest("const test: typeof foo;", "bar // comment", "const test: typeof bar // comment\n;", "bar", SyntaxKind.Identifier);
    });

    it("should forget the replaced expression name when changing between Identifier and QualifiedName", () => {
      {
        const { node } = getTypeQueryNode("const test: typeof foo<number>;");
        const oldExpr = node.getExprName();
        node.setExprName("bar.baz");
        expect(oldExpr.wasForgotten()).to.be.true;
        expect(node.wasForgotten()).to.be.false;
      }
      {
        const { node } = getTypeQueryNode("const test: typeof foo.bar<number>;");
        const oldExpr = node.getExprName();
        node.setExprName("baz");
        expect(oldExpr.wasForgotten()).to.be.true;
        expect(node.wasForgotten()).to.be.false;
      }
    });

    it("should reject trailing comments requiring a line break before type arguments or no-line-break ancestors", () => {
      function expectRejected(code: string, input: string | WriterFunction) {
        const { sourceFile, node } = getTypeQueryNode(code);
        const originalCompilerNode = sourceFile.compilerNode;
        expect(() => node.setExprName(input)).to.throw(errors.InvalidOperationError);
        expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
        expect(sourceFile.getFullText()).to.equal(code);
      }

      expectRejected("const test: typeof foo<number>;", "bar // comment");
      expectRejected("const test: typeof foo<number>;", writer => writer.writeLine("bar // comment"));
      expectRejected("const test: typeof foo<number>;", "bar /* a\nb */");
      expectRejected("type T = typeof foo[];", "bar // comment");
      expectRejected("type T = typeof foo extends B ? C : D;", "bar /* a\nb */");
      expectRejected("type T = A | typeof foo extends B ? C : D;", "bar // comment");
    });

    it("should strip pure trailing newlines when an ancestor disallows a following line break", () => {
      for (
        const [code, expected] of [
          ["type T = typeof foo[];", "type T = typeof bar[];"],
          ["type T = typeof foo['k'];", "type T = typeof bar['k'];"],
          ["type T = [typeof foo?];", "type T = [typeof bar?];"],
          ["type T = typeof foo extends B ? C : D;", "type T = typeof bar extends B ? C : D;"],
          ["type T = A | typeof foo extends B ? C : D;", "type T = A | typeof bar extends B ? C : D;"],
        ] as const
      ) {
        const { sourceFile, node } = getTypeQueryNode(code);
        node.setExprName(writer => writer.writeLine("bar"));
        expect(node.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal(expected);
      }
    });

    it("should not reparse when setting the same expression name", () => {
      const { sourceFile, node } = getTypeQueryNode("const test: typeof foo.bar<number>;");
      const originalCompilerNode = sourceFile.compilerNode;
      expect(node.setExprName("foo.bar")).to.equal(node);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
    });

    it("should throw on empty or whitespace input without modifying the source file", () => {
      const { sourceFile, node } = getTypeQueryNode("const test: typeof foo;");
      const originalCompilerNode = sourceFile.compilerNode;
      expect(() => node.setExprName("")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => node.setExprName("   ")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => node.setExprName(() => {})).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
      expect(sourceFile.getFullText()).to.equal("const test: typeof foo;");
    });

    it("should produce valid TypeScript with no pre-emit diagnostics", () => {
      const { sourceFile } = getInfoFromText(
        "declare function foo<T>(x: T): T;\ndeclare const ns: { bar: typeof foo };\ndeclare const test: typeof foo<number>;",
        {
          includeLibDts: true,
        },
      );
      const queries = sourceFile.getDescendantsOfKind(SyntaxKind.TypeQuery);
      queries[1].setExprName("ns.bar");
      expect(sourceFile.getPreEmitDiagnostics()).to.deep.equal([]);
    });
  });
});
