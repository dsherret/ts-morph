import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { RestTypeNode } from "../../../../compiler";
import { WriterFunction } from "../../../../types";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("RestTypeNode", () => {
  function getNode(text: string) {
    return getInfoFromTextWithDescendant<RestTypeNode>(text, SyntaxKind.RestType);
  }

  describe(nameof<RestTypeNode>("getTypeNode"), () => {
    function doTest(text: string, expected: string) {
      const { descendant } = getNode(text);
      expect(descendant.getTypeNode().getText()).to.equal(expected);
    }

    it("should get the type", () => {
      doTest("type Test<T> = [...T]", "T");
    });
  });

  describe(nameof<RestTypeNode>("setType"), () => {
    function doTest(text: string, newType: string | WriterFunction, expectedText: string, expectedTypeText?: string) {
      const { sourceFile, descendant } = getNode(text);
      const result = descendant.setType(newType);
      expect(result).to.equal(descendant);
      expect(descendant.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(expectedText);
      if (expectedTypeText != null)
        expect(descendant.getTypeNode().getText()).to.equal(expectedTypeText);
    }

    it("should set simple and complex rest types without unnecessary parentheses", () => {
      doTest("type Test<T> = [...T];", "U", "type Test<T> = [...U];", "U");
      doTest("type Test<T> = [...T];", "string[]", "type Test<T> = [...string[]];", "string[]");
      doTest("type Test<T> = [...T];", "readonly string[]", "type Test<T> = [...readonly string[]];", "readonly string[]");
      doTest("type Test<T> = [...T];", "A | B", "type Test<T> = [...A | B];", "A | B");
      doTest("type Test<T> = [...T];", "A & B", "type Test<T> = [...A & B];", "A & B");
      doTest(
        "type Test<T> = [...T];",
        "T extends unknown[] ? T : never",
        "type Test<T> = [...T extends unknown[] ? T : never];",
        "T extends unknown[] ? T : never",
      );
      doTest("type Test<T> = [number, ...T, boolean];", "string[]", "type Test<T> = [number, ...string[], boolean];", "string[]");
      doTest("type Test<T> = [...T];", writer => writer.write("number[]"), "type Test<T> = [...number[]];", "number[]");
      doTest("type Test<T> = [... /* c */ T];", "U", "type Test<T> = [... /* c */ U];", "U");
      doTest("type Test<T> = [...T];", "U // rest", "type Test<T> = [...U // rest\n];", "U");
    });

    it("should forget the replaced inner type when its syntax kind changes", () => {
      const { descendant } = getNode("type Test<T> = [...T];");
      const oldType = descendant.getTypeNode();
      descendant.setType("string[]");
      expect(oldType.wasForgotten()).to.be.true;
      expect(descendant.wasForgotten()).to.be.false;
    });

    it("should not reparse when unchanged and throw on empty/whitespace", () => {
      const { sourceFile, descendant } = getNode("type Test<T> = [...T];");
      const originalCompilerNode = sourceFile.compilerNode;
      expect(descendant.setType("T")).to.equal(descendant);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);

      expect(() => descendant.setType("")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => descendant.setType("   ")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => descendant.setType(() => {})).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
    });

    it("should produce valid TypeScript with no pre-emit diagnostics", () => {
      const { sourceFile, descendant } = getInfoFromTextWithDescendant<RestTypeNode>(
        "type Test<T extends unknown[]> = [number, ...T];",
        SyntaxKind.RestType,
        { includeLibDts: true },
      );
      descendant.setType("readonly string[]");
      expect(sourceFile.getPreEmitDiagnostics()).to.deep.equal([]);
    });
  });
});
