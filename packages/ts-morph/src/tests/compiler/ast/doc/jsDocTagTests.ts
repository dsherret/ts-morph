import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import { JSDocLink, JSDocLinkCode, JSDocLinkPlain, JSDocParameterTag, JSDocPropertyTag, JSDocReturnTag, JSDocTag, JSDocText, Node } from "../../../../compiler";
import { JSDocTagStructure } from "../../../../structures";
import { MakeRequired } from "../../../../typings";
import { fillStructures, getInfoFromText, OptionalKindAndTrivia } from "../../testHelpers";

describe("JSDocTag", () => {
  function getInfo(text: string) {
    const info = getInfoFromText(text);
    return { descendant: info.sourceFile.getFirstDescendantOrThrow(Node.isJSDocTag), ...info };
  }

  describe(nameof<JSDocTag>("getTagName"), () => {
    it("should get the tag name", () => {
      const { descendant } = getInfo("/** @param t - String */\nfunction test() {}");
      expect(descendant.getTagName()).to.equal("param");
    });
  });

  describe(nameof<JSDocTag>("getTagNameNode"), () => {
    it("should get the tag name node", () => {
      const { descendant } = getInfo("/** @param t - String */\nfunction test() {}");
      expect(descendant.getTagNameNode().getText()).to.equal("param");
    });
  });

  describe(nameof<JSDocTag>("setTagName"), () => {
    it("should set the tag name", () => {
      const { sourceFile, descendant } = getInfo("/** @param t - String */\nfunction test() {}");
      descendant.setTagName("other");
      expect(descendant.wasForgotten()).to.be.true;
      expect(sourceFile.getFullText()).to.equal("/** @other t - String */\nfunction test() {}");
    });

    it("should not forget the current node when providing the same tag name", () => {
      const { sourceFile, descendant } = getInfo("/** @param t - String */\nfunction test() {}");
      descendant.setTagName("param");
      expect(descendant.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal("/** @param t - String */\nfunction test() {}");
    });
  });

  describe(nameof<JSDocTag>("getComment"), () => {
    function doTest(text: string, expected: string | undefined) {
      const { descendant } = getInfo(text);
      expect(descendant.getComment()).to.equal(expected);
    }

    it("should get the tag comment", () => {
      doTest("/** @param t - String*/\nfunction test() {}", "- String");
    });

    it("should return undefined when not exists", () => {
      doTest("/** @param */\nfunction test() {}", undefined);
    });

    it("should return an array of JSDoc comment nodes without undefined when inline links exist", () => {
      const { descendant } = getInfo("/** @param t - See {@link Foo}, {@linkcode Bar}, and {@linkplain Baz}. */\nfunction test(t: unknown) {}");
      const comment = descendant.getComment();
      assert<IsExact<typeof comment, string | (JSDocText | JSDocLink | JSDocLinkCode | JSDocLinkPlain)[] | undefined>>(true);
      expect(Array.isArray(comment)).to.be.true;
      const nodes = comment as (JSDocText | JSDocLink | JSDocLinkCode | JSDocLinkPlain)[];
      expect(nodes.map(n => n.getKindName())).to.deep.equal([
        "JSDocText",
        "JSDocLink",
        "JSDocText",
        "JSDocLinkCode",
        "JSDocText",
        "JSDocLinkPlain",
        "JSDocText",
      ]);
    });
  });

  describe(nameof<JSDocTag>("getCommentText"), () => {
    it("should get the tag comment text for plain, inline-link, and missing comments", () => {
      const { sourceFile } = getInfoFromText(
        "/**\n * @param a - Plain\n * @param b - See {@link Foo}\n * @param c\n */\nfunction test(a: unknown, b: unknown, c: unknown) {}",
      );
      const tags = sourceFile.getFunctions()[0].getJsDocs()[0].getTags();
      expect(tags[0].getCommentText()).to.equal("- Plain");
      expect(tags[1].getCommentText()).to.equal("- See {@link Foo}");
      expect(tags[2].getCommentText()).to.be.undefined;
    });

    it("should get the comment text for tags nested inside JSDocTypeLiteral", () => {
      const { sourceFile } = getInfoFromText(
        "/**\n * @typedef {Object} Foo\n * @property {string} a - Prop A\n * @property {number} b - See {@link Foo}\n * @property {boolean} c\n */\nlet x;",
      );
      const typeLiteral = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocTypeLiteral);
      expect(typeLiteral.getPropertyTagOrThrow("a").getCommentText()).to.equal("- Prop A");
      expect(typeLiteral.getPropertyTagOrThrow("b").getCommentText()).to.equal("- See {@link Foo}");
      expect(typeLiteral.getPropertyTagOrThrow("c").getCommentText()).to.be.undefined;
    });

    it("should get the comment text for tags nested inside JSDocSignature", () => {
      const { sourceFile } = getInfoFromText(
        "/**\n * @callback MyCallback\n * @param {string} a - First param\n * @param {number} b - See {@link MyCallback}\n * @returns {boolean} Return desc\n */\nlet x;",
      );
      const signature = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocSignature);
      const [a, b] = signature.getParameters();
      expect(a.getCommentText()).to.equal("- First param");
      expect(b.getCommentText()).to.equal("- See {@link MyCallback}");
      expect(signature.getReturnTagOrThrow().getCommentText()).to.equal("Return desc");
    });
  });

  describe(nameof<JSDocTag>("remove"), () => {
    function doTest(text: string, index: number, expected: string) {
      const { sourceFile } = getInfoFromText(text);
      const descendant = sourceFile.getDescendants().filter(Node.isJSDocTag)[index];
      descendant.remove();
      expect(sourceFile.getFullText()).to.equal(expected);
    }

    it("should remove the tag comment when it is the only one and on the first line", () => {
      doTest(
        "/** @param t - String */\nfunction test() {}",
        0,
        "/***/\nfunction test() {}",
      );
    });

    it("should remove the tag comment when it is the only one and on the second line", () => {
      doTest(
        "/**\n * @param t - String */\nfunction test() {}",
        0,
        "/***/\nfunction test() {}",
      );
    });

    it("should remove the tag comment when it is the only one and has a description", () => {
      doTest(
        "/**\n * Description.\n * @param t - String\n */\nfunction test() {}",
        0,
        "/**\n * Description.\n */\nfunction test() {}",
      );
    });

    it("should remove the tag comment at the start", () => {
      doTest(
        "/**\n * @param t - String\n * @param u\n */\nfunction test() {}",
        0,
        "/**\n * @param u\n */\nfunction test() {}",
      );
    });

    it("should remove the tag comment in the middle", () => {
      doTest(
        "/**\n * @param t - String\n * @param u\n * @param v\n */\nfunction test() {}",
        1,
        "/**\n * @param t - String\n * @param v\n */\nfunction test() {}",
      );
    });

    it("should remove the tag comment at the end", () => {
      doTest(
        "/**\n * @param t - String\n * @param u\n */\nfunction test() {}",
        1,
        "/**\n * @param t - String\n */\nfunction test() {}",
      );
    });

    it("should remove the tag comment at the start when on the same line as the start", () => {
      doTest(
        "/** @param t - String\n * @param u\n */\nfunction test() {}",
        0,
        "/**\n * @param u\n */\nfunction test() {}",
      );
    });

    it("should remove the tag comment at the end when previous is at the start", () => {
      // todo: make this better
      doTest(
        "/** @param t - String\n * @param u\n */\nfunction test() {}",
        1,
        "/** @param t - String\n */\nfunction test() {}",
      );
    });

    it("should handle indented code", () => {
      doTest(
        "function test() {\n    /**\n     * @param t - String\n     * @param u\n     */\nfunction test() {} }",
        0,
        "function test() {\n    /**\n     * @param u\n     */\nfunction test() {} }",
      );
    });

    it("should remove the tag comment at the start when not a param comment", () => {
      doTest(
        "/**\n * @example - String\n * @example other\n *\n testing\n */\nfunction test() {}",
        0,
        "/**\n * @example other\n *\n testing\n */\nfunction test() {}",
      );
    });

    it("should remove the tag comment in the middle when not a param comment", () => {
      // compiler has bugs where it doesn't set the width property (TS issue #35455)
      doTest(
        "/**\n * @example - String\n * @example other\n *\n testing\n * @example testing\n */\nfunction test() {}",
        1,
        "/**\n * @example - String\n * @example testing\n */\nfunction test() {}",
      );
    });

    it("should remove the tag comment at the end when not a param comment", () => {
      doTest(
        "/**\n * @example - String\n * @example other\n *\n testing\n */\nfunction test() {}",
        1,
        "/**\n * @example - String\n */\nfunction test() {}",
      );
    });

    it("should remove @property tags nested inside JSDocTypeLiteral", () => {
      const { sourceFile } = getInfoFromText(
        "/**\n * @typedef {Object} Foo\n * @property {string} a - desc a\n * @property {number} b - desc b\n * @returns {Foo}\n */\nlet x;",
      );
      const typeLiteral = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocTypeLiteral);
      const typedefTag = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocTypedefTag);
      const returnTag = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocReturnTag);
      const propA = typeLiteral.getPropertyTagOrThrow("a");
      const propB = typeLiteral.getPropertyTagOrThrow("b");

      propA.remove();
      expect(propA.wasForgotten()).to.be.true;
      expect(propB.wasForgotten()).to.be.false;
      expect(typeLiteral.wasForgotten()).to.be.false;
      expect(returnTag.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(
        "/**\n * @typedef {Object} Foo\n * @property {number} b - desc b\n * @returns {Foo}\n */\nlet x;",
      );

      propB.remove();
      expect(propB.wasForgotten()).to.be.true;
      expect(typeLiteral.wasForgotten()).to.be.true;
      expect(typedefTag.wasForgotten()).to.be.false;
      expect(returnTag.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(
        "/**\n * @typedef {Object} Foo\n * @returns {Foo}\n */\nlet x;",
      );
    });

    it("should remove the last @property tag when it is at the end of the JSDoc", () => {
      const { sourceFile } = getInfoFromText(
        "/**\n * @typedef {Object} Foo\n * @property {string} a\n * @property {number} b\n */\nlet x;",
      );
      const typeLiteral = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocTypeLiteral);
      typeLiteral.getPropertyTagOrThrow("b").remove();
      expect(sourceFile.getFullText()).to.equal(
        "/**\n * @typedef {Object} Foo\n * @property {string} a\n */\nlet x;",
      );
      typeLiteral.getPropertyTagOrThrow("a").remove();
      expect(sourceFile.getFullText()).to.equal(
        "/**\n * @typedef {Object} Foo\n */\nlet x;",
      );
    });

    it("should remove deeply nested @param tags inside JSDocTypeLiteral", () => {
      const { sourceFile } = getInfoFromText(
        "/**\n * @param {Object} a\n * @param {Object} a.b\n * @param {string} a.b.x\n * @param {number} a.b.y\n * @param {boolean} a.c\n * @returns {void}\n */\nfunction f(a: unknown) {}",
      );
      const findParam = (name: string) => sourceFile.getDescendantsOfKind(SyntaxKind.JSDocParameterTag).find(t => t.getName() === name)!;

      const ax = findParam("a.b.x");
      const ay = findParam("a.b.y");
      const ac = findParam("a.c");

      ax.remove();
      expect(ay.wasForgotten()).to.be.false;
      expect(ac.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(
        "/**\n * @param {Object} a\n * @param {Object} a.b\n * @param {number} a.b.y\n * @param {boolean} a.c\n * @returns {void}\n */\nfunction f(a: unknown) {}",
      );

      ay.remove();
      expect(ac.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(
        "/**\n * @param {Object} a\n * @param {Object} a.b\n * @param {boolean} a.c\n * @returns {void}\n */\nfunction f(a: unknown) {}",
      );
    });

    it("should remove @param and @returns tags nested inside JSDocSignature", () => {
      const { sourceFile } = getInfoFromText(
        "/**\n * @callback MyCallback\n * @param {string} a - first\n * @param {number} b - second\n * @returns {boolean} result\n * @deprecated\n */\nlet x;",
      );
      const signature = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocSignature);
      const [paramA, paramB] = signature.getParameters();
      const returnTag = signature.getReturnTagOrThrow();
      const deprecatedTag = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocDeprecatedTag);

      paramA.remove();
      expect(paramA.wasForgotten()).to.be.true;
      expect(paramB.wasForgotten()).to.be.false;
      expect(returnTag.wasForgotten()).to.be.false;
      expect(deprecatedTag.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(
        "/**\n * @callback MyCallback\n * @param {number} b - second\n * @returns {boolean} result\n * @deprecated\n */\nlet x;",
      );

      returnTag.remove();
      expect(returnTag.wasForgotten()).to.be.true;
      expect(paramB.wasForgotten()).to.be.false;
      expect(deprecatedTag.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(
        "/**\n * @callback MyCallback\n * @param {number} b - second\n * @deprecated\n */\nlet x;",
      );

      paramB.remove();
      expect(paramB.wasForgotten()).to.be.true;
      expect(signature.wasForgotten()).to.be.false;
      expect(deprecatedTag.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(
        "/**\n * @callback MyCallback\n * @deprecated\n */\nlet x;",
      );
    });

    it("should remove nested tags when indented and inside JSDocTypeLiteral within JSDocSignature", () => {
      const { sourceFile } = getInfoFromText(
        "function outer() {\n    /**\n     * @callback MyCallback\n     * @param {Object} opts\n     * @param {string} opts.name\n     * @returns {void}\n     */\n    let x;\n}",
      );
      const typeLiteral = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocTypeLiteral);
      typeLiteral.getPropertyTagOrThrow("opts.name").remove();
      expect(sourceFile.getFullText()).to.equal(
        "function outer() {\n    /**\n     * @callback MyCallback\n     * @param {Object} opts\n     * @returns {void}\n     */\n    let x;\n}",
      );
    });

    it("should remove nested tags when parent tag has an inline link comment", () => {
      const { sourceFile } = getInfoFromText(
        "/**\n * @typedef {Object} Foo - See {@link Bar}\n * @property {string} a\n */\nlet x;",
      );
      sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocPropertyTag).remove();
      expect(sourceFile.getFullText()).to.equal(
        "/**\n * @typedef {Object} Foo - See {@link Bar}\n */\nlet x;",
      );
    });
  });

  describe(nameof<JSDocTag>("set"), () => {
    function doTest(text: string, structure: Partial<JSDocTagStructure>, expectedText: string) {
      const { sourceFile, descendant } = getInfo(text);
      descendant.set(structure);
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should set to a different tag name", () => {
      doTest("/** @param */\nfunction test() {}", { tagName: "other" }, "/** @other */\nfunction test() {}");
    });

    it("should add text", () => {
      doTest("/** @param */\nfunction test() {}", { text: "t - test" }, "/** @param t - test */\nfunction test() {}");
    });

    it("should set to a different text", () => {
      doTest("/** @param - other */\nfunction test() {}", { text: "t - test" }, "/** @param t - test */\nfunction test() {}");
    });

    it("should set multi-line text", () => {
      doTest(
        "/** @param - other */\nfunction test() {}",
        { tagName: "asdf", text: "t - test\nOther." },
        "/** @asdf t - test\n * Other. */\nfunction test() {}",
      );
    });

    it("should set to a different tag name and text when no text exists", () => {
      doTest(
        "/** @param */\nfunction test() {}",
        { tagName: "other", text: "asdf testing" },
        "/** @other asdf testing */\nfunction test() {}",
      );
    });

    it("should set to a different tag name and text", () => {
      doTest(
        "/**\n * @param testing this\n */\nfunction test() {}",
        { tagName: "other", text: "asdf testing" },
        "/**\n * @other asdf testing\n */\nfunction test() {}",
      );
    });

    it("should set to a different tag name and text (reversed)", () => {
      doTest(
        "/**\n * @other asdf testing\n */\nfunction test() {}",
        { tagName: "param", text: "testing this" },
        "/**\n * @param testing this\n */\nfunction test() {}",
      );
    });

    it("should allow setting text immediately on a new line", () => {
      doTest(
        "/**\n * @example\n */\nfunction test() {}",
        { text: "\ntesting this" },
        "/**\n * @example\n * testing this\n */\nfunction test() {}",
      );
    });

    it("should set when the text has a blank line", () => {
      doTest(
        "/**\n * The script kind.\n *\n @remarks\n */\nfunction test() {}",
        { text: "\ntesting this\n\nout" },
        "/**\n * The script kind.\n *\n @remarks\n * testing this\n *\n * out\n */\nfunction test() {}",
      );
    });

    it("should set text and tagName on @property tags nested inside JSDocTypeLiteral", () => {
      const { sourceFile } = getInfoFromText(
        "/**\n * @typedef {Object} Foo\n * @property {string} a - desc a\n * @property {number} b - desc b\n * @returns {Foo}\n */\nlet x;",
      );
      const typeLiteral = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocTypeLiteral);
      const propA = typeLiteral.getPropertyTagOrThrow("a");
      const propB = typeLiteral.getPropertyTagOrThrow("b");
      const returnTag = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocReturnTag);

      const updatedA = propA.set({ text: "{boolean} a - updated" });
      expect(updatedA).to.equal(propA);
      expect(propA.wasForgotten()).to.be.false;
      expect(propB.wasForgotten()).to.be.false;
      expect(typeLiteral.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(
        "/**\n * @typedef {Object} Foo\n * @property {boolean} a - updated\n * @property {number} b - desc b\n * @returns {Foo}\n */\nlet x;",
      );

      const replacedA = propA.set({ tagName: "other" });
      expect(propA.wasForgotten()).to.be.true;
      expect(returnTag.wasForgotten()).to.be.false;
      expect(Node.isJSDocTag(replacedA)).to.be.true;
      expect((replacedA as JSDocTag).getTagName()).to.equal("other");
      expect(sourceFile.getFullText()).to.equal(
        "/**\n * @typedef {Object} Foo\n * @other {boolean} a - updated\n * @property {number} b - desc b\n * @returns {Foo}\n */\nlet x;",
      );
    });

    it("should set multi-line text on an indented nested tag", () => {
      const { sourceFile } = getInfoFromText(
        "function outer() {\n    /**\n     * @typedef {Object} Foo\n     * @property {string} a\n     * @property {number} b\n     */\n    let x;\n}",
      );
      const typeLiteral = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocTypeLiteral);
      typeLiteral.getPropertyTagOrThrow("a").set({ text: "{string} a - line 1\nline 2" });
      expect(sourceFile.getFullText()).to.equal(
        "function outer() {\n    /**\n     * @typedef {Object} Foo\n     * @property {string} a - line 1\n     * line 2\n     * @property {number} b\n     */\n    let x;\n}",
      );
    });

    it("should set text and tagName on tags nested inside JSDocSignature", () => {
      const { sourceFile } = getInfoFromText(
        "/**\n * @callback MyCallback\n * @param {string} a - first\n * @returns {boolean} result\n */\nlet x;",
      );
      const signature = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocSignature);
      const paramA = signature.getParameters()[0];
      const returnTag = signature.getReturnTagOrThrow();

      paramA.set({ text: "{number} a - updated" });
      expect(paramA.wasForgotten()).to.be.false;
      expect(returnTag.wasForgotten()).to.be.false;
      returnTag.set({ text: "{string} new result" });
      expect(returnTag.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(
        "/**\n * @callback MyCallback\n * @param {number} a - updated\n * @returns {string} new result\n */\nlet x;",
      );

      const replacedParam = paramA.setTagName("other");
      expect(paramA.wasForgotten()).to.be.true;
      expect((replacedParam as JSDocTag).getTagName()).to.equal("other");
      expect(sourceFile.getFullText()).to.equal(
        "/**\n * @callback MyCallback\n * @other {number} a - updated\n * @returns {string} new result\n */\nlet x;",
      );
    });
  });

  describe(nameof<JSDocTag>("replaceWithText"), () => {
    it("should replace text on tags nested inside JSDocTypeLiteral", () => {
      const { sourceFile } = getInfoFromText(
        "/**\n * @typedef {Object} Foo\n * @property {string} a\n * @property {number} b\n */\nlet x;",
      );
      const typeLiteral = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocTypeLiteral);
      const propA = typeLiteral.getPropertyTagOrThrow("a");
      const propB = typeLiteral.getPropertyTagOrThrow("b");

      const sameTag = propA.replaceWithText(writer => writer.write("@property {boolean} a - updated"));
      expect(sameTag).to.equal(propA);
      expect(propA.wasForgotten()).to.be.false;
      expect(propB.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(
        "/**\n * @typedef {Object} Foo\n * @property {boolean} a - updated\n * @property {number} b\n */\nlet x;",
      );

      const expandedFirst = propA.replaceWithText("@property {string} a\n * @property {boolean} c");
      expect(propA.wasForgotten()).to.be.true;
      expect(propB.wasForgotten()).to.be.false;
      expect(expandedFirst).to.be.instanceOf(JSDocPropertyTag);
      expect(typeLiteral.getPropertyTagsOrThrow().map(t => t.getName())).to.deep.equal(["a", "c", "b"]);
    });

    it("should replace text on tags nested inside JSDocSignature", () => {
      const { sourceFile } = getInfoFromText(
        "/**\n * @overload\n * @param {string} a\n * @returns {number}\n */\nfunction f(a: unknown) {}",
      );
      const signature = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocSignature);
      const paramA = signature.getParameters()[0];
      const returnTag = signature.getReturnTagOrThrow();

      const updatedParam = paramA.replaceWithText("@param {boolean} flag");
      expect(updatedParam).to.equal(paramA);
      expect(updatedParam).to.be.instanceOf(JSDocParameterTag);
      const updatedReturn = returnTag.replaceWithText("@returns {string}");
      expect(updatedReturn).to.equal(returnTag);
      expect(updatedReturn).to.be.instanceOf(JSDocReturnTag);
      expect(sourceFile.getFullText()).to.equal(
        "/**\n * @overload\n * @param {boolean} flag\n * @returns {string}\n */\nfunction f(a: unknown) {}",
      );
    });
  });

  describe(nameof<JSDocTag>("getStructure"), () => {
    function doTest(text: string, expected: OptionalKindAndTrivia<MakeRequired<JSDocTagStructure>>) {
      const { descendant } = getInfo(text);
      expect(descendant.getStructure()).to.deep.equal(fillStructures.jsDocTag(expected));
    }

    it("should get when there is no text following the tag name", () => {
      doTest("/** @param */\nfunction test() {}", { tagName: "param", text: undefined });
    });

    it("should get when there is text following the tag name", () => {
      doTest("/** @param t - Test */\nfunction test() {}", { tagName: "param", text: "t - Test" });
    });

    it("should get when there is multi-line text following the tag name", () => {
      doTest("/** @param t - Test\n * Other. */\nfunction test() {}", { tagName: "param", text: "t - Test\nOther." });
    });

    it("should get the text for non-param tags", () => {
      // necessary because of inconsistencies with js doc tag with in the compiler
      doTest("/** @example Something\n * Other. */\nfunction test() {}", { tagName: "example", text: "Something\nOther." });
    });

    it("should get if the text starts with a new line", () => {
      // necessary because of inconsistencies with js doc tag with in the compiler
      doTest("/** @example\n * Something\n * Other. */\nfunction test() {}", { tagName: "example", text: "\nSomething\nOther." });
    });

    it("should get when it contains a blank line", () => {
      // necessary because of inconsistencies with js doc tag with in the compiler
      doTest("/** @remarks\n * Something\n *\n * Other. */\nfunction test() {}", { tagName: "remarks", text: "\nSomething\n\nOther." });
    });

    it("should get structures for @property tags nested inside JSDocTypeLiteral", () => {
      const { sourceFile } = getInfoFromText(
        "/**\n * @typedef {Object} Foo\n * @property {string} a - line 1\n * line 2\n * @property {number} b - desc b\n * @returns {Foo}\n */\nlet x;",
      );
      const typeLiteral = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocTypeLiteral);
      expect(typeLiteral.getPropertyTagOrThrow("a").getStructure()).to.deep.equal(
        fillStructures.jsDocTag({ tagName: "property", text: "{string} a - line 1\nline 2" }),
      );
      expect(typeLiteral.getPropertyTagOrThrow("b").getStructure()).to.deep.equal(
        fillStructures.jsDocTag({ tagName: "property", text: "{number} b - desc b" }),
      );
    });

    it("should get structures for nested @param tags inside JSDocTypeLiteral", () => {
      const { sourceFile } = getInfoFromText(
        "/**\n * @param {Object} a\n * @param {string} a.b - desc b\n * @param {number} a.c - desc c\n * @returns {void}\n */\nfunction f(a: unknown) {}",
      );
      const typeLiteral = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocTypeLiteral);
      expect(typeLiteral.getPropertyTagOrThrow("a.b").getStructure()).to.deep.equal(
        fillStructures.jsDocTag({ tagName: "param", text: "{string} a.b - desc b" }),
      );
      expect(typeLiteral.getPropertyTagOrThrow("a.c").getStructure()).to.deep.equal(
        fillStructures.jsDocTag({ tagName: "param", text: "{number} a.c - desc c" }),
      );
    });

    it("should get structures for @param and @returns tags nested inside JSDocSignature", () => {
      const { sourceFile } = getInfoFromText(
        "/**\n * @callback MyCallback\n * @param {string} a - first\n * @param {number} b - second\n * @returns {boolean} result\n * @deprecated\n */\nlet x;",
      );
      const signature = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocSignature);
      const [paramA, paramB] = signature.getParameters();
      expect(paramA.getStructure()).to.deep.equal(
        fillStructures.jsDocTag({ tagName: "param", text: "{string} a - first" }),
      );
      expect(paramB.getStructure()).to.deep.equal(
        fillStructures.jsDocTag({ tagName: "param", text: "{number} b - second" }),
      );
      expect(signature.getReturnTagOrThrow().getStructure()).to.deep.equal(
        fillStructures.jsDocTag({ tagName: "returns", text: "{boolean} result" }),
      );
    });
  });
});
