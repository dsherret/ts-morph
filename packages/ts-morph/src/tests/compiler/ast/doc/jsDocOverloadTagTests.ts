import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { JSDocOverloadTag, JSDocParameterTag, JSDocSignature, Node } from "../../../../compiler";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("JSDocOverloadTag", () => {
  function getInfo(text: string) {
    return getInfoFromTextWithDescendant<JSDocOverloadTag>(text, SyntaxKind.JSDocOverloadTag);
  }

  describe(nameof<JSDocOverloadTag>("getTypeExpression"), () => {
    it("should get the JSDocSignature with parameters and return tag", () => {
      const { descendant } = getInfo("/**\n * @overload\n * @param {string} a\n * @returns {number}\n */\nfunction f(a: unknown) { return a; }");
      const signature = descendant.getTypeExpression();
      expect(signature).to.be.instanceOf(JSDocSignature);
      expect(signature.getParameters().map(p => (p as JSDocParameterTag).getName())).to.deep.equal(["a"]);
      expect(signature.getTypeNodeOrThrow().getTypeExpressionOrThrow().getTypeNode().getText()).to.equal("number");
      expect(Node.isJSDocTypeExpressionableTag(descendant)).to.be.false;
    });

    it("should get an empty JSDocSignature when no params or return tag", () => {
      const { descendant } = getInfo("/** @overload */\nfunction f() {}");
      const signature = descendant.getTypeExpression();
      expect(signature).to.be.instanceOf(JSDocSignature);
      expect(signature.getParameters()).to.deep.equal([]);
      expect(signature.getTypeNode()).to.be.undefined;
    });
  });
});
