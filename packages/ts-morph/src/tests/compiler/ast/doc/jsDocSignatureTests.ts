import { nameof, SyntaxKind, ts } from "@ts-morph/common";
import { expect } from "chai";
import { JSDocParameterTag, JSDocReturnTag, JSDocSignature, JSDocTemplateTag } from "../../../../compiler";
import { createWrappedNode } from "../../../../utils/compiler/createWrappedNode";
import { getInfoFromText, getInfoFromTextWithDescendant } from "../../testHelpers";

describe("JSDocSignature", () => {
  function getInfo(text: string) {
    return getInfoFromTextWithDescendant<JSDocSignature>(text, SyntaxKind.JSDocSignature);
  }

  describe(nameof<JSDocSignature>("getTypeNode"), () => {
    function doTest(text: string, expected: string | undefined) {
      const { descendant } = getInfo(text);
      expect(descendant.getTypeNode()?.getText()).to.equal(expected);
      if (expected == null)
        expect(() => descendant.getTypeNodeOrThrow()).to.throw();
      else {
        const typeNode = descendant.getTypeNodeOrThrow();
        expect(typeNode).to.be.instanceOf(JSDocReturnTag);
        expect(typeNode.getText()).to.equal(expected);
      }
    }

    it("should get when it exists", () => {
      doTest("/**\n * @callback cb\n * @return {string}\n */\nlet x;", "@return {string}\n ");
    });

    it("should be undefined when not exists", () => {
      doTest("/**\n * @callback cb\n */\nlet x;", undefined);
    });
  });

  describe(nameof<JSDocSignature>("getParameters"), () => {
    function doTest(text: string, expectedNames: string[]) {
      const { descendant } = getInfo(text);
      const params = descendant.getParameters();
      for (const param of params)
        expect(param).to.be.instanceOf(JSDocParameterTag);
      expect(params.map(p => (p as JSDocParameterTag).getName())).to.deep.equal(expectedNames);
    }

    it("should get parameters when they exist", () => {
      doTest("/**\n * @callback cb\n * @param {string} a\n * @param {number} b\n * @returns {boolean}\n */\nlet x;", ["a", "b"]);
    });

    it("should return empty array when no parameters exist", () => {
      doTest("/**\n * @callback cb\n */\nlet x;", []);
    });
  });

  describe(nameof<JSDocSignature>("getTypeParameters"), () => {
    it("should return empty array when no type parameters exist", () => {
      const { descendant } = getInfo("/**\n * @callback cb\n * @param {string} a\n */\nlet x;");
      expect(descendant.getTypeParameters()).to.deep.equal([]);
    });

    it("should get type parameters when present on compiler node", () => {
      const { sourceFile } = getInfoFromText("/** @template T */\nlet x;");
      const templateTag = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocTemplateTag);
      const compilerSignature = ts.factory.createJSDocSignature([templateTag.compilerNode], [], undefined);
      const wrapped = createWrappedNode(compilerSignature, { sourceFile: sourceFile.compilerNode }) as JSDocSignature;
      const typeParams = wrapped.getTypeParameters();
      expect(typeParams.length).to.equal(1);
      expect(typeParams[0]).to.be.instanceOf(JSDocTemplateTag);
      expect(typeParams[0].getTypeParameters().map(p => p.getName())).to.deep.equal(["T"]);
    });
  });
});
