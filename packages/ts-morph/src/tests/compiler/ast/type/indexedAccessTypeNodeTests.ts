import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { IndexedAccessTypeNode } from "../../../../compiler";
import { WriterFunction } from "../../../../types";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("IndexedAccessTypeNode", () => {
  function getNode(text: string) {
    return getInfoFromTextWithDescendant<IndexedAccessTypeNode>(text, SyntaxKind.IndexedAccessType);
  }

  describe(nameof<IndexedAccessTypeNode>("getObjectTypeNode"), () => {
    it("should get the object type node", () => {
      const { descendant } = getNode("var t: MyObject['string']");
      expect(descendant.getObjectTypeNode().getText()).to.equal("MyObject");
    });
  });

  describe(nameof<IndexedAccessTypeNode>("setObjectType"), () => {
    function doTest(text: string, newType: string | WriterFunction, expectedText: string, expectedObjText?: string) {
      const { sourceFile, descendant } = getNode(text);
      const indexType = descendant.getIndexTypeNode();
      const result = descendant.setObjectType(newType);
      expect(result).to.equal(descendant);
      expect(descendant.wasForgotten()).to.be.false;
      expect(indexType.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(expectedText);
      if (expectedObjText != null)
        expect(descendant.getObjectTypeNode().getText()).to.equal(expectedObjText);
    }

    it("should set high-precedence object types without unnecessary parentheses", () => {
      doTest("var t: MyObject['k'];", "Other", "var t: Other['k'];", "Other");
      doTest("var t: MyObject['k'];", "Other<T>", "var t: Other<T>['k'];", "Other<T>");
      doTest("var t: MyObject['k'];", "Other[]", "var t: Other[]['k'];", "Other[]");
      doTest("var t: MyObject['k'];", "Other['a']", "var t: Other['a']['k'];", "Other['a']");
      doTest("var t: MyObject['k'];", "{ k: number }", "var t: { k: number }['k'];", "{ k: number }");
      doTest("var t: MyObject['k'];", "typeof obj", "var t: typeof obj['k'];", "typeof obj");
      doTest("var t: (A | B)['k'];", "MyObject", "var t: MyObject['k'];", "MyObject");
    });

    it("should parenthesize lower-precedence object types and avoid double-parenthesizing", () => {
      doTest("var t: MyObject['k'];", "A | B", "var t: (A | B)['k'];", "(A | B)");
      doTest("var t: MyObject['k'];", "A & B", "var t: (A & B)['k'];", "(A & B)");
      doTest("var t: MyObject['k'];", "| A", "var t: (| A)['k'];", "(| A)");
      doTest("var t: MyObject['k'];", "() => void", "var t: (() => void)['k'];", "(() => void)");
      doTest("var t: MyObject['k'];", "new () => Foo", "var t: (new () => Foo)['k'];", "(new () => Foo)");
      doTest("var t: MyObject['k'];", "T extends U ? X : Y", "var t: (T extends U ? X : Y)['k'];", "(T extends U ? X : Y)");
      doTest("var t: MyObject['k'];", "keyof T", "var t: (keyof T)['k'];", "(keyof T)");
      doTest("var t: MyObject['k'];", "readonly T[]", "var t: (readonly T[])['k'];", "(readonly T[])");
      doTest("var t: MyObject['k'];", "(A | B)", "var t: (A | B)['k'];", "(A | B)");
      doTest("var t: MyObject['k'];", "function(number): string", "var t: (function(number): string)['k'];", "(function(number): string)");
    });

    it("should forget the replaced object type when its syntax kind changes", () => {
      const { descendant } = getNode("var t: MyObject['k'];");
      const oldObject = descendant.getObjectTypeNode();
      descendant.setObjectType("A | B");
      expect(oldObject.wasForgotten()).to.be.true;
      expect(descendant.wasForgotten()).to.be.false;
    });

    it("should support writer functions, leading/trailing comments, and token-merging protection", () => {
      doTest("var t: MyObject['k'];", writer => writer.write("A | B"), "var t: (A | B)['k'];", "(A | B)");
      doTest("var t: /* c */ MyObject['k'];", "A | B", "var t: /* c */ (A | B)['k'];", "(A | B)");
      doTest("var t: MyObject['k'];", "A | B // comment", "var t: (A | B // comment\n)['k'];", "(A | B // comment\n)");
      doTest("var t: MyObject['k'];", "Other // comment", "var t: (Other // comment\n)['k'];", "(Other // comment\n)");
      doTest("type T = keyof(A | B)['k'];", "U", "type T = keyof U['k'];", "U");
    });

    it("should not reparse when unchanged and throw on empty/whitespace", () => {
      const { sourceFile, descendant } = getNode("var t: MyObject['k'];");
      const originalCompilerNode = sourceFile.compilerNode;
      expect(descendant.setObjectType("MyObject")).to.equal(descendant);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);

      expect(() => descendant.setObjectType("")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => descendant.setObjectType("  ")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => descendant.setObjectType(() => {})).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
    });
  });

  describe(nameof<IndexedAccessTypeNode>("getIndexTypeNode"), () => {
    it("should get the index type node", () => {
      const { descendant } = getNode("var t: MyObject['string']");
      expect(descendant.getIndexTypeNode().getText()).to.equal("'string'");
    });
  });

  describe(nameof<IndexedAccessTypeNode>("setIndexType"), () => {
    function doTest(text: string, newType: string | WriterFunction, expectedText: string, expectedIndexText?: string) {
      const { sourceFile, descendant } = getNode(text);
      const objectType = descendant.getObjectTypeNode();
      const result = descendant.setIndexType(newType);
      expect(result).to.equal(descendant);
      expect(descendant.wasForgotten()).to.be.false;
      expect(objectType.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(expectedText);
      if (expectedIndexText != null)
        expect(descendant.getIndexTypeNode().getText()).to.equal(expectedIndexText);
    }

    it("should set simple and complex index types without unnecessary parentheses", () => {
      doTest("var t: MyObject['a'];", "'b'", "var t: MyObject['b'];", "'b'");
      doTest("var t: MyObject['a'];", "'a' | 'b'", "var t: MyObject['a' | 'b'];", "'a' | 'b'");
      doTest("var t: MyObject['a'];", "keyof MyObject", "var t: MyObject[keyof MyObject];", "keyof MyObject");
      doTest("var t: MyObject['a'];", "T extends string ? 'a' : 'b'", "var t: MyObject[T extends string ? 'a' : 'b'];");
      doTest("var t: MyObject['a'];", writer => writer.write("number"), "var t: MyObject[number];", "number");
      doTest("var t: MyObject[/* c */ 'a'];", "'b'", "var t: MyObject[/* c */ 'b'];", "'b'");
      doTest("var t: MyObject['a'];", "'b' // key", "var t: MyObject['b' // key\n];", "'b'");
    });

    it("should forget the replaced index type when its syntax kind changes", () => {
      const { descendant } = getNode("var t: MyObject['a'];");
      const oldIndex = descendant.getIndexTypeNode();
      descendant.setIndexType("number");
      expect(oldIndex.wasForgotten()).to.be.true;
      expect(descendant.wasForgotten()).to.be.false;
    });

    it("should not reparse when unchanged and throw on empty/whitespace", () => {
      const { sourceFile, descendant } = getNode("var t: MyObject['a'];");
      const originalCompilerNode = sourceFile.compilerNode;
      expect(descendant.setIndexType("'a'")).to.equal(descendant);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);

      expect(() => descendant.setIndexType("")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => descendant.setIndexType("   ")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
    });

    it("should produce valid TypeScript with no pre-emit diagnostics", () => {
      const { sourceFile, descendant } = getInfoFromTextWithDescendant<IndexedAccessTypeNode>(
        "type A = { x: number }; type B = { x: string }; type T = A['x'];",
        SyntaxKind.IndexedAccessType,
        { includeLibDts: true },
      );
      descendant.setObjectType("A | B").setIndexType("'x'");
      expect(sourceFile.getFullText()).to.equal("type A = { x: number }; type B = { x: string }; type T = (A | B)['x'];");
      expect(sourceFile.getPreEmitDiagnostics()).to.deep.equal([]);
    });
  });
});
