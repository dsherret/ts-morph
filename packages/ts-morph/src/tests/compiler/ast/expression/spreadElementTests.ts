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

    it("should remove the only call argument without a trailing comma", () => {
      doTest("fn(...items);", "fn();");
    });

    it("should remove an element from a multiline array", () => {
      doTest("const a = [\n  1,\n  ...items,\n  2,\n];", "const a = [\n  1,\n  2,\n];");
    });

    it("should remove a spread element after an omitted array element", () => {
      doTest("const a = [, ...items];", "const a = [,];");
    });

    it("should keep sibling nodes valid when removing a spread element", () => {
      const { sourceFile } = getInfoFromText("fn(a, ...items, b);");
      const callExpr = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression);
      const [firstArg, spreadArg, lastArg] = callExpr.getArguments();
      (spreadArg as SpreadElement).remove();
      expect(sourceFile.getFullText()).to.equal("fn(a, b);");
      expect(spreadArg.wasForgotten()).to.be.true;
      expect(firstArg.wasForgotten()).to.be.false;
      expect(lastArg.wasForgotten()).to.be.false;
      expect(firstArg.getText()).to.equal("a");
      expect(lastArg.getText()).to.equal("b");
    });
  });
});
