import { nameof, SyntaxKind, ts } from "@ts-morph/common";
import { expect } from "chai";
import { JSDocParameterTag, JSDocPropertyTag, JSDocTypeLiteral } from "../../../../compiler";
import { createWrappedNode } from "../../../../utils/compiler/createWrappedNode";
import { getInfoFromText, getInfoFromTextWithDescendant } from "../../testHelpers";

describe("JSDocTypeLiteral", () => {
  function getInfo(text: string) {
    return getInfoFromTextWithDescendant<JSDocTypeLiteral>(text, SyntaxKind.JSDocTypeLiteral);
  }

  describe(nameof<JSDocTypeLiteral>("isArrayType"), () => {
    it("should return false for object type literal", () => {
      const { descendant } = getInfo("/** @typedef {Object} Foo\n * @property {string} a\n */\nlet x;");
      expect(descendant.isArrayType()).to.be.false;
    });

    it("should return true for array object type literal", () => {
      const { descendant } = getInfo("/** @typedef {Object[]} Foo\n * @property {string} a\n */\nlet x;");
      expect(descendant.isArrayType()).to.be.true;
    });
  });

  describe(nameof<JSDocTypeLiteral>("getPropertyTags"), () => {
    it("should get JSDocPropertyTag nodes on @typedef", () => {
      const { descendant } = getInfo("/** @typedef {Object} Foo\n * @property {string} a\n * @property {number} b\n */\nlet x;");
      const tags = descendant.getPropertyTags();
      expect(tags).to.not.be.undefined;
      expect(tags!.length).to.equal(2);
      expect(tags![0]).to.be.instanceOf(JSDocPropertyTag);
      expect(tags!.map(t => t.getName())).to.deep.equal(["a", "b"]);
      expect(descendant.getPropertyTagsOrThrow().map(t => t.getName())).to.deep.equal(["a", "b"]);
    });

    it("should get JSDocParameterTag nodes on nested @param", () => {
      const { descendant } = getInfo("/** @param {Object} a\n * @param {string} a.b\n */\nfunction f(a: unknown) {}");
      const tags = descendant.getPropertyTagsOrThrow();
      expect(tags.length).to.equal(1);
      expect(tags[0]).to.be.instanceOf(JSDocParameterTag);
      expect(tags[0].getName()).to.equal("a.b");
    });

    it("should return undefined when no property tags exist", () => {
      const { sourceFile } = getInfoFromText("");
      const compilerLiteral = ts.factory.createJSDocTypeLiteral(undefined, false);
      const wrapped = createWrappedNode(compilerLiteral, { sourceFile: sourceFile.compilerNode }) as JSDocTypeLiteral;
      expect(wrapped.getPropertyTags()).to.be.undefined;
      expect(() => wrapped.getPropertyTagsOrThrow()).to.throw();
    });
  });
});
