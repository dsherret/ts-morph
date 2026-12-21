import { nameof, SyntaxKind, ts } from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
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

  describe(nameof<JSDocTypeLiteral>("getPropertyTag"), () => {
    it("should get a JSDocPropertyTag by name on @typedef", () => {
      const { descendant } = getInfo("/** @typedef {Object} Foo\n * @property {string} a\n * @property {number} b\n */\nlet x;");
      const tag = descendant.getPropertyTag("b");
      assert<IsExact<typeof tag, JSDocPropertyTag | JSDocParameterTag | undefined>>(true);
      expect(tag).to.be.instanceOf(JSDocPropertyTag);
      expect(tag!.getName()).to.equal("b");
      expect(descendant.getPropertyTag("missing")).to.be.undefined;
    });

    it("should get a JSDocParameterTag by name on nested @param", () => {
      const { descendant } = getInfo("/** @param {Object} a\n * @param {string} a.b\n * @param {number} a.c\n */\nfunction f(a: unknown) {}");
      const tag = descendant.getPropertyTag("a.c");
      assert<IsExact<typeof tag, JSDocPropertyTag | JSDocParameterTag | undefined>>(true);
      expect(tag).to.be.instanceOf(JSDocParameterTag);
      expect(tag!.getName()).to.equal("a.c");
      expect(descendant.getPropertyTag("a.missing")).to.be.undefined;
    });

    it("should get a property tag by name when the name spans multiple lines", () => {
      const { descendant } = getInfo("/**\n * @param {Object} a\n * @param {string} a.\n   b\n */\nfunction f(a: unknown) {}");
      const tags = descendant.getPropertyTagsOrThrow();
      expect(tags.length).to.equal(1);
      const tag = tags[0];
      expect(tag.getName()).to.equal(tag.getNameNode().getText());
      expect(descendant.getPropertyTag(tag.getName())).to.equal(tag);
    });

    it("should get a property tag by find function", () => {
      const { descendant } = getInfo("/** @typedef {Object} Foo\n * @property {string} a - first\n * @property {number} b - second\n */\nlet x;");
      const tag = descendant.getPropertyTag(t => t.getCommentText() === "- second");
      assert<IsExact<typeof tag, JSDocPropertyTag | JSDocParameterTag | undefined>>(true);
      expect(tag?.getName()).to.equal("b");
      expect(descendant.getPropertyTag(() => false)).to.be.undefined;
    });

    it("should return undefined when no property tags exist", () => {
      const { sourceFile } = getInfoFromText("");
      const compilerLiteral = ts.factory.createJSDocTypeLiteral(undefined, false);
      const wrapped = createWrappedNode(compilerLiteral, { sourceFile: sourceFile.compilerNode }) as JSDocTypeLiteral;
      expect(wrapped.getPropertyTag("a")).to.be.undefined;
      expect(wrapped.getPropertyTag(() => true)).to.be.undefined;
    });
  });

  describe(nameof<JSDocTypeLiteral>("getPropertyTagOrThrow"), () => {
    it("should get a property tag by name or find function", () => {
      const { descendant } = getInfo("/** @typedef {Object} Foo\n * @property {string} a\n * @property {number} b\n */\nlet x;");
      const byName = descendant.getPropertyTagOrThrow("a");
      assert<IsExact<typeof byName, JSDocPropertyTag | JSDocParameterTag>>(true);
      expect(byName).to.be.instanceOf(JSDocPropertyTag);
      expect(byName.getName()).to.equal("a");

      const byFn = descendant.getPropertyTagOrThrow(t => t.getName() === "b");
      assert<IsExact<typeof byFn, JSDocPropertyTag | JSDocParameterTag>>(true);
      expect(byFn.getName()).to.equal("b");
    });

    it("should get a nested @param tag by name", () => {
      const { descendant } = getInfo("/** @param {Object} a\n * @param {string} a.b\n */\nfunction f(a: unknown) {}");
      const tag = descendant.getPropertyTagOrThrow("a.b");
      expect(tag).to.be.instanceOf(JSDocParameterTag);
      expect(tag.getName()).to.equal("a.b");
    });

    it("should throw when not found", () => {
      const { descendant } = getInfo("/** @typedef {Object} Foo\n * @property {string} a\n */\nlet x;");
      expect(() => descendant.getPropertyTagOrThrow("missing")).to.throw("Expected to find JS doc property tag named 'missing'.");
      expect(() => descendant.getPropertyTagOrThrow("missing", "custom message")).to.throw("custom message");
      expect(() => descendant.getPropertyTagOrThrow("missing", () => "lazy message")).to.throw("lazy message");
      expect(() => descendant.getPropertyTagOrThrow(() => false)).to.throw("Expected to find JS doc property tag that matched the provided condition.");
      expect(() => descendant.getPropertyTagOrThrow(() => false, "custom fn message")).to.throw("custom fn message");
    });

    it("should throw when no property tags exist", () => {
      const { sourceFile } = getInfoFromText("");
      const compilerLiteral = ts.setTextRange(ts.factory.createJSDocTypeLiteral(undefined, false), { pos: 0, end: 0 });
      const wrapped = createWrappedNode(compilerLiteral, { sourceFile: sourceFile.compilerNode }) as JSDocTypeLiteral;
      expect(() => wrapped.getPropertyTagOrThrow("a")).to.throw("Expected to find JS doc property tag named 'a'.");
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
