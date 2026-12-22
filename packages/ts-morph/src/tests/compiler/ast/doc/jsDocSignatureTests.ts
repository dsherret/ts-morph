import { nameof, SyntaxKind, ts } from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import { JSDocParameterTag, JSDocReturnTag, JSDocSignature, JSDocTemplateTag } from "../../../../compiler";
import { createWrappedNode } from "../../../../utils/compiler/createWrappedNode";
import { getInfoFromText, getInfoFromTextWithDescendant } from "../../testHelpers";

describe("JSDocSignature", () => {
  function getInfo(text: string) {
    return getInfoFromTextWithDescendant<JSDocSignature>(text, SyntaxKind.JSDocSignature);
  }

  describe(nameof<JSDocSignature>("getReturnTag"), () => {
    it("should get the return tag when it exists on @callback", () => {
      const { descendant } = getInfo("/**\n * @callback cb\n * @param {string} a\n * @returns {boolean} result\n */\nlet x;");
      const returnTag = descendant.getReturnTag();
      assert<IsExact<typeof returnTag, JSDocReturnTag | undefined>>(true);
      expect(returnTag).to.be.instanceOf(JSDocReturnTag);
      expect(returnTag!.getTagName()).to.equal("returns");
      expect(returnTag!.getCommentText()).to.equal("result");
    });

    it("should get the return tag when it exists on @overload", () => {
      const { descendant } = getInfo("/**\n * @overload\n * @param {string} a\n * @return {number}\n */\nfunction f(a: unknown) {}");
      const returnTag = descendant.getReturnTag();
      expect(returnTag).to.be.instanceOf(JSDocReturnTag);
      expect(returnTag!.getTagName()).to.equal("return");
    });

    it("should return undefined when it does not exist", () => {
      const { descendant } = getInfo("/**\n * @callback cb\n * @param {string} a\n */\nlet x;");
      expect(descendant.getReturnTag()).to.be.undefined;
    });
  });

  describe(nameof<JSDocSignature>("getReturnTagOrThrow"), () => {
    it("should get the return tag when it exists", () => {
      const { descendant } = getInfo("/**\n * @callback cb\n * @returns {string}\n */\nlet x;");
      const returnTag = descendant.getReturnTagOrThrow();
      assert<IsExact<typeof returnTag, JSDocReturnTag>>(true);
      expect(returnTag).to.be.instanceOf(JSDocReturnTag);
      expect(returnTag.getTagName()).to.equal("returns");
    });

    it("should throw when it does not exist", () => {
      const { descendant } = getInfo("/**\n * @callback cb\n */\nlet x;");
      expect(() => descendant.getReturnTagOrThrow()).to.throw("Expected to find a JS doc signature return tag.");
      expect(() => descendant.getReturnTagOrThrow("custom message")).to.throw("custom message");
      expect(() => descendant.getReturnTagOrThrow(() => "lazy message")).to.throw("lazy message");
    });
  });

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
