import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { JSDocEnumTag, Node } from "../../../../compiler";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("JSDocEnumTag", () => {
  function getInfo(text: string) {
    return getInfoFromTextWithDescendant<JSDocEnumTag>(text, SyntaxKind.JSDocEnumTag);
  }

  describe(nameof<JSDocEnumTag>("getTypeExpression"), () => {
    function doTest(text: string, expectedValue: string | undefined) {
      const { descendant } = getInfo(text);
      expect(Node.isJSDocTypeExpressionableTag(descendant)).to.be.true;
      expect(descendant.getTypeExpression()?.getTypeNode().getText()).to.equal(expectedValue);
      if (expectedValue == null)
        expect(() => descendant.getTypeExpressionOrThrow()).to.throw();
      else
        expect(descendant.getTypeExpressionOrThrow().getTypeNode().getText()).to.equal(expectedValue);
    }

    it("should get undefined when there is no type given", () => {
      doTest("/** @enum */\nconst E = { A: 1 };", undefined);
    });

    it("should get when type is given in braces", () => {
      doTest("/** @enum {number} */\nconst E = { A: 1 };", "number");
    });

    it("should get when type is given without braces", () => {
      doTest("/** @enum number */\nconst E = { A: 1 };", "number");
    });
  });
});
