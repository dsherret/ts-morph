import { nameof } from "@ts-morph/common";
import { expect } from "chai";
import { CommentTypeElement, InterfaceDeclaration } from "../../../../compiler";
import { getInfoFromText } from "../../testHelpers";

describe("CommentTypeElement", () => {
  describe(nameof<CommentTypeElement>("remove"), () => {
    it("should remove the comment", () => {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>("interface I {\n    // test\n}");
      firstChild.getMembersWithComments()[0].remove();
      expect(firstChild.getText()).to.equal("interface I {\n}");
    });
  });

  describe(nameof<CommentTypeElement>("getOrder"), () => {
    it("should get and set order and insert relative to a comment member", () => {
      const { firstChild, sourceFile } = getInfoFromText<InterfaceDeclaration>("interface I {\n    // section\n    a: number;\n}");
      const comment = firstChild.getMembersWithComments()[0];
      expect(comment.getOrder()).to.equal(0);
      firstChild.insertProperty(comment.getOrder() + 1, { name: "x", type: "string" });
      expect(sourceFile.getFullText()).to.equal("interface I {\n    // section\n    x: string;\n    a: number;\n}");
      comment.setOrder(2);
      expect(sourceFile.getFullText()).to.equal("interface I {\n    x: string;\n    a: number;\n    // section\n}");
      expect(comment.getOrder()).to.equal(2);
    });
  });
});
