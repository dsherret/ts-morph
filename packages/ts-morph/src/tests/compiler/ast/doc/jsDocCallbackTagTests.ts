import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { Identifier, JSDocCallbackTag, JSDocParameterTag, JSDocSignature, ModuleDeclaration } from "../../../../compiler";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("JSDocCallbackTag", () => {
  function getInfo(text: string) {
    return getInfoFromTextWithDescendant<JSDocCallbackTag>(text, SyntaxKind.JSDocCallbackTag);
  }

  describe(nameof<JSDocCallbackTag>("getName"), () => {
    function doTest(text: string, expected: string | undefined) {
      const { descendant } = getInfo(text);
      expect(descendant.getName()).to.equal(expected);
      if (expected == null)
        expect(() => descendant.getNameOrThrow()).to.throw();
      else
        expect(descendant.getNameOrThrow()).to.equal(expected);
    }

    it("should get name when simple identifier", () => {
      doTest("/** @callback MyCb\n * @param {string} a\n */\nlet x;", "MyCb");
    });

    it("should get final identifier name when namespaced", () => {
      doTest("/** @callback A.B.MyCb\n * @param {string} a\n */\nlet x;", "MyCb");
    });

    it("should return undefined when no name is given", () => {
      doTest("/** @callback */\nlet x;", undefined);
    });
  });

  describe(nameof<JSDocCallbackTag>("getNameNode"), () => {
    it("should get identifier when it exists", () => {
      const { descendant } = getInfo("/** @callback A.B.MyCb */\nlet x;");
      const nameNode = descendant.getNameNode();
      expect(nameNode).to.be.instanceOf(Identifier);
      expect(nameNode!.getText()).to.equal("MyCb");
      expect(descendant.getNameNodeOrThrow().getText()).to.equal("MyCb");
    });

    it("should return undefined when no name is given", () => {
      const { descendant } = getInfo("/** @callback */\nlet x;");
      expect(descendant.getNameNode()).to.be.undefined;
      expect(() => descendant.getNameNodeOrThrow()).to.throw();
    });
  });

  describe(nameof<JSDocCallbackTag>("getFullName"), () => {
    function doTest(text: string, expected: string | undefined) {
      const { descendant } = getInfo(text);
      expect(descendant.getFullName()).to.equal(expected);
      if (expected == null)
        expect(() => descendant.getFullNameOrThrow()).to.throw();
      else
        expect(descendant.getFullNameOrThrow()).to.equal(expected);
    }

    it("should get full name when simple identifier", () => {
      doTest("/** @callback MyCb */\nlet x;", "MyCb");
    });

    it("should get full name when namespaced", () => {
      doTest("/** @callback A.B.MyCb */\nlet x;", "A.B.MyCb");
    });

    it("should return undefined when no name is given", () => {
      doTest("/** @callback */\nlet x;", undefined);
    });
  });

  describe(nameof<JSDocCallbackTag>("getFullNameNode"), () => {
    it("should get identifier when simple name", () => {
      const { descendant } = getInfo("/** @callback MyCb */\nlet x;");
      expect(descendant.getFullNameNode()).to.be.instanceOf(Identifier);
      expect(descendant.getFullNameNodeOrThrow().getText()).to.equal("MyCb");
    });

    it("should get module declaration when namespaced", () => {
      const { descendant } = getInfo("/** @callback A.B.MyCb */\nlet x;");
      expect(descendant.getFullNameNode()).to.be.instanceOf(ModuleDeclaration);
      expect(descendant.getFullNameNodeOrThrow().getText()).to.equal("A.B.MyCb");
    });

    it("should return undefined when no name is given", () => {
      const { descendant } = getInfo("/** @callback */\nlet x;");
      expect(descendant.getFullNameNode()).to.be.undefined;
      expect(() => descendant.getFullNameNodeOrThrow()).to.throw();
    });
  });

  describe(nameof<JSDocCallbackTag>("getTypeExpression"), () => {
    it("should get the JSDocSignature with parameters and return type", () => {
      const { descendant } = getInfo("/**\n * @callback MyCb\n * @param {string} a\n * @returns {boolean}\n */\nlet x;");
      const signature = descendant.getTypeExpression();
      expect(signature).to.be.instanceOf(JSDocSignature);
      expect(signature.getParameters().map(p => (p as JSDocParameterTag).getName())).to.deep.equal(["a"]);
      expect(signature.getTypeNodeOrThrow().getTypeExpressionOrThrow().getTypeNode().getText()).to.equal("boolean");
    });

    it("should get empty JSDocSignature when no params or return tag", () => {
      const { descendant } = getInfo("/** @callback */\nlet x;");
      const signature = descendant.getTypeExpression();
      expect(signature).to.be.instanceOf(JSDocSignature);
      expect(signature.getParameters()).to.deep.equal([]);
      expect(signature.getTypeNode()).to.be.undefined;
    });
  });
});
