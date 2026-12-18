import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { SpreadElement } from "../../../../compiler";
import { getInfoFromText } from "../../testHelpers";

describe("SpreadElement", () => {
  describe(nameof<SpreadElement>("remove"), () => {
    function doTest(code: string, expected: string) {
      const { sourceFile } = getInfoFromText(code);
      const spread = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.SpreadElement);
      spread.remove();
      expect(sourceFile.getFullText()).to.equal(expected);
      expect(spread.wasForgotten()).to.equal(true);
      expect(sourceFile.getDescendantsOfKind(SyntaxKind.SpreadElement)).to.have.length(0);
    }

    it("should remove the first array element", () => {
      doTest("const a = [...items, 1];", "const a = [1];");
    });

    it("should remove a middle call argument", () => {
      doTest("fn(1, ...items, 2);", "fn(1, 2);");
    });

    it("should remove the last constructor argument", () => {
      doTest("new Foo(1, ...items);", "new Foo(1);");
    });

    it("should remove the only array element with a trailing comma", () => {
      doTest("const a = [...items,];", "const a = [];");
    });
  });
});
