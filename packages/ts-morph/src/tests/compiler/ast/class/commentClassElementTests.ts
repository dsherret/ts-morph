import { nameof } from "@ts-morph/common";
import { expect } from "chai";
import { ClassDeclaration, CommentClassElement } from "../../../../compiler";
import { getInfoFromText } from "../../testHelpers";

describe("CommentClassElement", () => {
  describe(nameof<CommentClassElement>("remove"), () => {
    function doTest(startCode: string, index: number, expectedCode: string) {
      const { firstChild, sourceFile } = getInfoFromText<ClassDeclaration>(startCode);
      firstChild.getMembersWithComments()[index].remove();
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should remove a comment when it's the only member", () => {
      doTest("class c {\n    // test\n}", 0, "class c {\n}");
    });

    it("should remove a prop", () => {
      doTest("class c {\n    uuuuuu;\n    p;\n}", 0, "class c {\n    p;\n}");
    });

    it("should remove a comment at the start", () => {
      doTest("class c {\n    // test\n    p;\n}", 0, "class c {\n    p;\n}");
    });

    it("should remove a comment in the middle", () => {
      doTest("class c {\n    p;\n    // test\n    u;\n}", 1, "class c {\n    p;\n    u;\n}");
    });

    it("should remove a comment at the end", () => {
      doTest("class c {\n    p;\n    // test\n}", 1, "class c {\n    p;\n}");
    });
  });

  describe(nameof<CommentClassElement>("getOrder"), () => {
    it("should get and set order and insert relative to a comment member", () => {
      const { firstChild, sourceFile } = getInfoFromText<ClassDeclaration>("class C {\n    // section\n    a: number;\n}");
      const comment = firstChild.getMembersWithComments()[0];
      expect(comment.getOrder()).to.equal(0);
      firstChild.insertProperty(comment.getOrder() + 1, { name: "x", type: "string" });
      expect(sourceFile.getFullText()).to.equal("class C {\n    // section\n    x: string;\n    a: number;\n}");
      comment.setOrder(2);
      expect(sourceFile.getFullText()).to.equal("class C {\n    x: string;\n    a: number;\n    // section\n}");
      expect(comment.getOrder()).to.equal(2);
    });
  });
});
