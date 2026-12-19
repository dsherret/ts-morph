import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { JSDocText } from "../../../../compiler";
import { getInfoFromText } from "../../testHelpers";

describe("JSDocText", () => {
  describe(nameof<JSDocText>("getCommentText"), () => {
    it("should get parsed comment text for single-line parts", () => {
      const { sourceFile } = getInfoFromText("/** Hello {@link Foo} world */\nlet x;");
      const texts = sourceFile.getDescendantsOfKind(SyntaxKind.JSDocText);
      expect(texts.map(t => t.getCommentText())).to.deep.equal(["Hello ", " world"]);
    });

    it("should get parsed comment text without leading stars on multi-line comments", () => {
      const { sourceFile } = getInfoFromText("/**\n * Hello\n * world {@link Foo}\n */\nlet x;");
      const textNode = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocText);
      expect(textNode.getCommentText()).to.equal("Hello\nworld ");
    });
  });
});
