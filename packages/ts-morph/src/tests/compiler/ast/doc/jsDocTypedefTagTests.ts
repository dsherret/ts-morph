import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { Identifier, JSDocTypedefTag, JSDocTypeExpression, JSDocTypeLiteral, ModuleDeclaration } from "../../../../compiler";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("JSDocTypedefTag", () => {
  function getInfo(text: string) {
    return getInfoFromTextWithDescendant<JSDocTypedefTag>(text, SyntaxKind.JSDocTypedefTag);
  }

  describe(nameof<JSDocTypedefTag>("getName"), () => {
    function doTest(text: string, expected: string | undefined) {
      const { descendant } = getInfo(text);
      expect(descendant.getName()).to.equal(expected);
      if (expected == null)
        expect(() => descendant.getNameOrThrow()).to.throw();
      else
        expect(descendant.getNameOrThrow()).to.equal(expected);
    }

    it("should get name when simple identifier", () => {
      doTest("/** @typedef {string} MyType */\nlet x;", "MyType");
    });

    it("should get final identifier name when namespaced", () => {
      doTest("/** @typedef {string} A.B.MyType */\nlet x;", "MyType");
    });

    it("should return undefined when no name is given", () => {
      doTest("/** @typedef */\nlet x;", undefined);
    });
  });

  describe(nameof<JSDocTypedefTag>("getNameNode"), () => {
    it("should get name node when it exists", () => {
      const { descendant } = getInfo("/** @typedef {string} A.B.MyType */\nlet x;");
      const nameNode = descendant.getNameNode();
      expect(nameNode).to.be.instanceOf(Identifier);
      expect(nameNode!.getText()).to.equal("MyType");
      expect(descendant.getNameNodeOrThrow().getText()).to.equal("MyType");
    });

    it("should return undefined when no name is given", () => {
      const { descendant } = getInfo("/** @typedef */\nlet x;");
      expect(descendant.getNameNode()).to.be.undefined;
      expect(() => descendant.getNameNodeOrThrow()).to.throw();
    });
  });

  describe(nameof<JSDocTypedefTag>("getFullName"), () => {
    function doTest(text: string, expected: string | undefined) {
      const { descendant } = getInfo(text);
      expect(descendant.getFullName()).to.equal(expected);
      if (expected == null)
        expect(() => descendant.getFullNameOrThrow()).to.throw();
      else
        expect(descendant.getFullNameOrThrow()).to.equal(expected);
    }

    it("should get full name when simple identifier", () => {
      doTest("/** @typedef {string} MyType */\nlet x;", "MyType");
    });

    it("should get full name when namespaced", () => {
      doTest("/** @typedef {string} A.B.MyType */\nlet x;", "A.B.MyType");
    });

    it("should return undefined when no name is given", () => {
      doTest("/** @typedef */\nlet x;", undefined);
    });
  });

  describe(nameof<JSDocTypedefTag>("getFullNameNode"), () => {
    it("should get identifier when simple name", () => {
      const { descendant } = getInfo("/** @typedef {string} MyType */\nlet x;");
      const fullName = descendant.getFullNameNode();
      expect(fullName).to.be.instanceOf(Identifier);
      expect(fullName!.getText()).to.equal("MyType");
      expect(descendant.getFullNameNodeOrThrow().getText()).to.equal("MyType");
    });

    it("should get module declaration when namespaced", () => {
      const { descendant } = getInfo("/** @typedef {string} A.B.MyType */\nlet x;");
      const fullName = descendant.getFullNameNode();
      expect(fullName).to.be.instanceOf(ModuleDeclaration);
      expect(fullName!.getText()).to.equal("A.B.MyType");
      expect(descendant.getFullNameNodeOrThrow().getText()).to.equal("A.B.MyType");
    });

    it("should return undefined when no name is given", () => {
      const { descendant } = getInfo("/** @typedef */\nlet x;");
      expect(descendant.getFullNameNode()).to.be.undefined;
      expect(() => descendant.getFullNameNodeOrThrow()).to.throw();
    });
  });

  describe(nameof<JSDocTypedefTag>("getTypeExpression"), () => {
    it("should get JSDocTypeExpression when type expression is given", () => {
      const { descendant } = getInfo("/** @typedef {string} MyType */\nlet x;");
      const typeExpression = descendant.getTypeExpression();
      expect(typeExpression).to.be.instanceOf(JSDocTypeExpression);
      expect((typeExpression as JSDocTypeExpression).getTypeNode().getText()).to.equal("string");
      expect(descendant.getTypeExpressionOrThrow()).to.equal(typeExpression);
    });

    it("should get JSDocTypeLiteral when properties are defined", () => {
      const { descendant } = getInfo("/** @typedef {Object} MyObj\n * @property {string} a\n */\nlet x;");
      const typeExpression = descendant.getTypeExpression();
      expect(typeExpression).to.be.instanceOf(JSDocTypeLiteral);
      const literal = typeExpression as JSDocTypeLiteral;
      expect(literal.isArrayType()).to.be.false;
      expect(literal.getPropertyTagsOrThrow().map(p => p.getName())).to.deep.equal(["a"]);
      expect(descendant.getTypeExpressionOrThrow()).to.equal(typeExpression);
    });

    it("should return undefined when no type expression is given", () => {
      const { descendant } = getInfo("/** @typedef */\nlet x;");
      expect(descendant.getTypeExpression()).to.be.undefined;
      expect(() => descendant.getTypeExpressionOrThrow()).to.throw();
    });
  });
});
