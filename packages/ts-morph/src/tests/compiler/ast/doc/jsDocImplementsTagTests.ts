import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ExpressionWithTypeArguments, JSDocImplementsTag } from "../../../../compiler";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("JSDocImplementsTag", () => {
  function getInfo(text: string) {
    return getInfoFromTextWithDescendant<JSDocImplementsTag>(text, SyntaxKind.JSDocImplementsTag);
  }

  describe(nameof<JSDocImplementsTag>("getClass"), () => {
    function doTest(text: string, expectedClassText: string, expectedExpressionText: string, expectedTypeArgs: string[]) {
      const { descendant } = getInfo(text);
      const classNode = descendant.getClass();
      expect(classNode).to.be.instanceOf(ExpressionWithTypeArguments);
      expect(classNode.getText()).to.equal(expectedClassText);
      expect(classNode.getExpression().getText()).to.equal(expectedExpressionText);
      expect(classNode.getTypeArguments().map(t => t.getText())).to.deep.equal(expectedTypeArgs);
    }

    it("should get class expression when wrapped in braces", () => {
      doTest("/** @implements {Foo<string>} */\nclass A {}", "Foo<string>", "Foo", ["string"]);
    });

    it("should get class expression with property access", () => {
      doTest("/** @implements A.B */\nclass C {}", "A.B", "A.B", []);
    });

    it("should get class expression without braces", () => {
      doTest("/** @implements Foo<number> */\nclass A {}", "Foo<number>", "Foo", ["number"]);
    });
  });
});
