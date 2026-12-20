import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ExpressionWithTypeArguments, JSDocAugmentsTag } from "../../../../compiler";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("JSDocAugmentsTag", () => {
  function getInfo(text: string) {
    return getInfoFromTextWithDescendant<JSDocAugmentsTag>(text, SyntaxKind.JSDocAugmentsTag);
  }

  describe(nameof<JSDocAugmentsTag>("getClass"), () => {
    function doTest(text: string, expectedClassText: string, expectedExpressionText: string, expectedTypeArgs: string[]) {
      const { descendant } = getInfo(text);
      const classNode = descendant.getClass();
      expect(classNode).to.be.instanceOf(ExpressionWithTypeArguments);
      expect(classNode.getText()).to.equal(expectedClassText);
      expect(classNode.getExpression().getText()).to.equal(expectedExpressionText);
      expect(classNode.getTypeArguments().map(t => t.getText())).to.deep.equal(expectedTypeArgs);
    }

    it("should get class expression for @augments tag", () => {
      doTest("/** @augments Foo<string> */\nclass A {}", "Foo<string>", "Foo", ["string"]);
    });

    it("should get class expression for @extends synonym", () => {
      doTest("/** @extends A.B<number, boolean> */\nclass C {}", "A.B<number, boolean>", "A.B", ["number", "boolean"]);
    });

    it("should get class expression when wrapped in braces", () => {
      doTest("/** @augments {Foo<string>} */\nclass A {}", "Foo<string>", "Foo", ["string"]);
    });

    it("should get class expression without type arguments", () => {
      doTest("/** @augments Foo */\nclass A {}", "Foo", "Foo", []);
    });
  });
});
