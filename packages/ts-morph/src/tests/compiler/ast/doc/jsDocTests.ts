import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import { JSDoc, JSDocLink, JSDocLinkCode, JSDocLinkPlain, JSDocTag, JSDocText, Node } from "../../../../compiler";
import { JSDocStructure, JSDocTagStructure, OptionalKind, StructureKind } from "../../../../structures";
import { MakeRequired } from "../../../../typings";
import { fillStructures, getInfoFromText, OptionalTrivia } from "../../testHelpers";

describe("JSDoc", () => {
  describe(nameof<JSDoc>("isMultiLine"), () => {
    function doTest(text: string, expectedValue: boolean) {
      const { sourceFile } = getInfoFromText(text);
      const actual = sourceFile.getFunctions()[0].getJsDocs()[0].isMultiLine();
      expect(actual).to.equal(expectedValue);
    }

    it("should be multi-line when it is", () => {
      doTest("/**\n * Test\n */\nfunction func() {}", true);
    });

    it("should not be multi-line when single-line", () => {
      doTest("/** Test */\nfunction func() {}", false);
    });
  });

  describe(nameof<JSDoc>("remove"), () => {
    function doTest(text: string, index: number, jsDocIndex: number, expectedText: string) {
      const { sourceFile } = getInfoFromText(text);
      sourceFile.getFunctions()[index].getJsDocs()[jsDocIndex].remove();
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should remove the js doc", () => {
      doTest("enum I {}\n\n/** Test */\nfunction func() {}", 0, 0, "enum I {}\n\nfunction func() {}");
    });

    it("should remove the js doc when first", () => {
      doTest("enum I {}\n\n/** first */\n/** second */\nfunction func() {}", 0, 0, "enum I {}\n\n/** second */\nfunction func() {}");
    });

    it("should remove the js doc when in the middle", () => {
      doTest("enum I {}\n\n/** first */\n/** second */\n/** third */\nfunction func() {}", 0, 1, "enum I {}\n\n/** first */\n/** third */\nfunction func() {}");
    });

    it("should remove the js doc when last", () => {
      doTest("enum I {}\n\n/** first */\n/** second */\nfunction func() {}", 0, 1, "enum I {}\n\n/** first */\nfunction func() {}");
    });
  });

  describe(nameof<JSDoc>("getDescription"), () => {
    function doTest(text: string, expectedComment: string | undefined) {
      const { sourceFile } = getInfoFromText(text);
      const comment = sourceFile.getFunctions()[0].getJsDocs()[0].getDescription();
      expect(comment).to.equal(expectedComment);
    }

    it("should get when it exists", () => {
      doTest("/** Description */function identifier() {}", "Description");
    });

    it("should get when it exists and is multi-line", () => {
      // multi-line js doc descriptions always start with a newline
      doTest("/**\n * Description\n */function identifier() {}", "\nDescription");
    });

    it("should get when empty, but multi-line", () => {
      doTest("/**\n *\n */function identifier() {}", "\n");
    });

    it("should be empty when empty", () => {
      doTest("/** */function identifier() {}", "");
    });

    it("should get when has trailing newline", () => {
      doTest("/**\n * Test.\n *\n * @remarks\n */function identifier() {}", "\nTest.\n");
    });
  });

  describe(nameof<JSDoc>("setDescription"), () => {
    function doTest(text: string, comment: string, expectedText: string) {
      const { sourceFile } = getInfoFromText(text);
      sourceFile.getFunctions()[0].getJsDocs()[0].setDescription(comment);
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should set a multi-line comment ot single line", () => {
      doTest("/**\n * Description\n */function identifier() {}", "New Text", "/** New Text */function identifier() {}");
    });

    it("should replace text of multi-line with multi-line", () => {
      doTest("/**\n * Description\n */function identifier() {}", "\nNew Text", "/**\n * New Text\n */function identifier() {}");
    });

    it("should set a new comment with multiple lines", () => {
      doTest("/**\n * Description\n */function identifier() {}", "One\nTwo\r\nThree", "/**\n * One\n * Two\n * Three\n */function identifier() {}");
    });

    it("should not add trailing whitespace when the line has no text", () => {
      doTest("/**\n * Description\n */\nfunction f() {}", "t\n\nu", "/**\n * t\n *\n * u\n */\nfunction f() {}");
    });

    it("should set a new single-line comment when originally single-line", () => {
      doTest("/** Description */function identifier() {}", "New", "/** New */function identifier() {}");
    });

    it("should set a new multi-line comment when originally single-line", () => {
      doTest("/** Description */function identifier() {}", "\nNew", "/**\n * New\n */function identifier() {}");
    });

    it("should set a new comment without affecting the tags", () => {
      doTest("/**\n * Description\n * @param - Something */function identifier() {}", "New", "/**\n * New\n * @param - Something */function identifier() {}");
    });

    it("should set a new comment without affecting the tags when the first tag has some space before it", () => {
      doTest(
        "/**\n * Description\n *   @param - Something */function identifier() {}",
        "New",
        "/**\n * New\n *   @param - Something */function identifier() {}",
      );
    });

    it("should replace a description containing inline link tags when JSDoc has tags", () => {
      const { sourceFile } = getInfoFromText("/**\n * See {@link Foo}\n * @param x - desc\n */\nfunction f(x: number) {}");
      const jsDoc = sourceFile.getFunctions()[0].getJsDocs()[0];
      const linkNode = jsDoc.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocLink);
      const paramTag = jsDoc.getTags()[0];
      jsDoc.setDescription("New description");
      expect(linkNode.wasForgotten()).to.be.true;
      expect(paramTag.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal("/**\n * New description\n * @param x - desc\n */\nfunction f(x: number) {}");
    });

    it("should replace a description containing inline link tags with another description containing inline link tags", () => {
      const { sourceFile } = getInfoFromText("/**\n * See {@link Foo}\n * @param x - desc\n */\nfunction f(x: number) {}");
      const jsDoc = sourceFile.getFunctions()[0].getJsDocs()[0];
      const linkNode = jsDoc.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocLink);
      jsDoc.setDescription("See {@linkcode Bar} and {@linkplain Baz}");
      expect(linkNode.wasForgotten()).to.be.true;
      expect(sourceFile.getFullText()).to.equal("/**\n * See {@linkcode Bar} and {@linkplain Baz}\n * @param x - desc\n */\nfunction f(x: number) {}");
    });

    it("should replace a plain description with one containing inline link tags", () => {
      doTest(
        "/**\n * Plain\n * @param x - desc\n */\nfunction f(x: number) {}",
        "See {@link Foo} for more info",
        "/**\n * See {@link Foo} for more info\n * @param x - desc\n */\nfunction f(x: number) {}",
      );
    });

    it("should replace a description starting with an inline link tag with one starting with text", () => {
      doTest(
        "/**\n * {@link Foo}\n * @param x - desc\n */\nfunction f(x: number) {}",
        "See {@link Bar}",
        "/**\n * See {@link Bar}\n * @param x - desc\n */\nfunction f(x: number) {}",
      );
    });

    it("should replace an indented JSDoc description containing inline link tags", () => {
      const { sourceFile } = getInfoFromText("class C {\n    /**\n     * See {@link Foo} for info\n     * @param x - desc\n     */\n    f(x: number) {}\n}");
      const jsDoc = sourceFile.getClassOrThrow("C").getMethodOrThrow("f").getJsDocs()[0];
      jsDoc.setDescription("Updated {@link Bar}");
      expect(sourceFile.getFullText()).to.equal("class C {\n    /**\n     * Updated {@link Bar}\n     * @param x - desc\n     */\n    f(x: number) {}\n}");
    });

    it("should replace a description containing inline link tags when there are no tags and children were accessed", () => {
      const { sourceFile } = getInfoFromText("/** See {@link Foo} for info */\nfunction f() {}");
      const jsDoc = sourceFile.getFunctions()[0].getJsDocs()[0];
      jsDoc.getChildren();
      jsDoc.setDescription("New description");
      expect(sourceFile.getFullText()).to.equal("/** New description */\nfunction f() {}");
    });
  });

  describe(nameof<JSDoc>("getTag"), () => {
    it("should get a tag by tag name", () => {
      const { sourceFile } = getInfoFromText("/**\n * @param a - first\n * @param b - second\n * @returns result\n */\nfunction f(a: string, b: number) {}");
      const jsDoc = sourceFile.getFunctions()[0].getJsDocs()[0];
      const paramTag = jsDoc.getTag("param");
      assert<IsExact<typeof paramTag, JSDocTag | undefined>>(true);
      expect(paramTag?.getText()).to.equal("@param a - first\n * ");
      expect(jsDoc.getTag("returns")?.getTagName()).to.equal("returns");
    });

    it("should get a tag by find function", () => {
      const { sourceFile } = getInfoFromText("/**\n * @param a - first\n * @param b - second\n */\nfunction f(a: string, b: number) {}");
      const jsDoc = sourceFile.getFunctions()[0].getJsDocs()[0];
      const secondParam = jsDoc.getTag(t => Node.isJSDocParameterTag(t) && t.getName() === "b");
      assert<IsExact<typeof secondParam, JSDocTag | undefined>>(true);
      expect(secondParam?.getCommentText()).to.equal("- second");
    });

    it("should return undefined when not found or no tags exist", () => {
      const { sourceFile } = getInfoFromText("/** Description */\nfunction f() {}\n/** @param a */\nfunction g(a: string) {}");
      const emptyJsDoc = sourceFile.getFunctions()[0].getJsDocs()[0];
      expect(emptyJsDoc.getTag("param")).to.be.undefined;
      expect(emptyJsDoc.getTag(() => true)).to.be.undefined;

      const jsDoc = sourceFile.getFunctions()[1].getJsDocs()[0];
      expect(jsDoc.getTag("returns")).to.be.undefined;
      expect(jsDoc.getTag(t => t.getTagName() === "returns")).to.be.undefined;
    });
  });

  describe(nameof<JSDoc>("getTagOrThrow"), () => {
    it("should get a tag by tag name", () => {
      const { sourceFile } = getInfoFromText("/**\n * @param a - first\n * @returns result\n */\nfunction f(a: string) {}");
      const jsDoc = sourceFile.getFunctions()[0].getJsDocs()[0];
      const tag = jsDoc.getTagOrThrow("returns");
      assert<IsExact<typeof tag, JSDocTag>>(true);
      expect(tag.getTagName()).to.equal("returns");
    });

    it("should get a tag by find function", () => {
      const { sourceFile } = getInfoFromText("/**\n * @param a - first\n * @param b - second\n */\nfunction f(a: string, b: number) {}");
      const jsDoc = sourceFile.getFunctions()[0].getJsDocs()[0];
      const tag = jsDoc.getTagOrThrow(t => Node.isJSDocParameterTag(t) && t.getName() === "b");
      assert<IsExact<typeof tag, JSDocTag>>(true);
      expect(tag.getCommentText()).to.equal("- second");
    });

    it("should throw when not found", () => {
      const { sourceFile } = getInfoFromText("/** @param a */\nfunction f(a: string) {}");
      const jsDoc = sourceFile.getFunctions()[0].getJsDocs()[0];
      expect(() => jsDoc.getTagOrThrow("returns")).to.throw("Expected to find JS doc tag named 'returns'.");
      expect(() => jsDoc.getTagOrThrow("returns", "custom message")).to.throw("custom message");
      expect(() => jsDoc.getTagOrThrow("returns", () => "lazy message")).to.throw("lazy message");
      expect(() => jsDoc.getTagOrThrow(t => t.getTagName() === "returns")).to.throw("Expected to find JS doc tag that matched the provided condition.");
      expect(() => jsDoc.getTagOrThrow(t => t.getTagName() === "returns", "custom fn message")).to.throw("custom fn message");
    });
  });

  describe(nameof<JSDoc>("getTags"), () => {
    function doTest(text: string, expectedTags: string[]) {
      const { sourceFile } = getInfoFromText(text);
      const tags = sourceFile.getFunctions()[0].getJsDocs()[0].getTags();
      expect(tags.map(t => t.getText())).to.deep.equal(expectedTags);
    }

    it("should return an empty array when no tags exist", () => {
      doTest("/**\n * Description\n */function identifier() {}", []);
    });

    it("should return the tags when they exist", () => {
      const text = "/**\n * Description\n * @param test - Test\n * @returns A value\n */function identifier() {}";
      doTest(text, ["@param test - Test\n * ", "@returns A value\n "]);
    });
  });

  describe(nameof<JSDoc>("getComment"), () => {
    it("should return undefined when there is no comment", () => {
      const { sourceFile } = getInfoFromText("/** @param a */\nfunction f(a: string) {}");
      const comment = sourceFile.getFunctions()[0].getJsDocs()[0].getComment();
      assert<IsExact<typeof comment, string | (JSDocText | JSDocLink | JSDocLinkCode | JSDocLinkPlain)[] | undefined>>(true);
      expect(comment).to.be.undefined;
    });

    it("should return a string for a plain comment", () => {
      const { sourceFile } = getInfoFromText("/** Some description. */\nfunction f() {}");
      const comment = sourceFile.getFunctions()[0].getJsDocs()[0].getComment();
      expect(comment).to.equal("Some description.");
    });

    it("should return an array of JSDoc comment nodes without undefined when inline links exist", () => {
      const { sourceFile } = getInfoFromText("/** See {@link Foo}, {@linkcode Bar}, and {@linkplain Baz}. */\nfunction f() {}");
      const comment = sourceFile.getFunctions()[0].getJsDocs()[0].getComment();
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

  describe(nameof<JSDoc>("getCommentText"), () => {
    it("should return undefined when there is no comment", () => {
      const { sourceFile } = getInfoFromText("/** @param a */\nfunction f(a: string) {}");
      expect(sourceFile.getFunctions()[0].getJsDocs()[0].getCommentText()).to.be.undefined;
    });

    it("should return the comment text for plain and inline-link comments", () => {
      const { sourceFile } = getInfoFromText("/** Plain text. */\nfunction f() {}\n/** See {@link Foo}. */\nfunction g() {}");
      expect(sourceFile.getFunctions()[0].getJsDocs()[0].getCommentText()).to.equal("Plain text.");
      expect(sourceFile.getFunctions()[1].getJsDocs()[0].getCommentText()).to.equal("See {@link Foo}.");
    });
  });

  describe(nameof<JSDoc>("insertTags"), () => {
    function doTest(text: string, index: number, structures: OptionalKind<JSDocTagStructure>[], expectedText: string) {
      const { sourceFile } = getInfoFromText(text);
      const jsDoc = sourceFile.getFunctions()[0].getJsDocs()[0];
      const result = jsDoc.insertTags(index, structures);
      expect(result.length).to.equal(structures.length);
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should insert when there are none", () => {
      doTest(
        "/**\n * Description\n */\nfunction test() {}",
        0,
        [{ tagName: "name" }],
        "/**\n * Description\n * @name\n */\nfunction test() {}",
      );
    });

    it("should change to multi-line when inserting and non exist", () => {
      doTest(
        "/** Description */\nfunction test() {}",
        0,
        [{ tagName: "name" }],
        "/**\n * Description\n * @name\n */\nfunction test() {}",
      );
    });

    it("should not modify description when inserting and the doc starts on the first line and spans multiple lines", () => {
      doTest(
        "/** Description\n * Other. */\nfunction test() {}",
        0,
        [{ tagName: "name" }],
        "/** Description\n * Other.\n * @name\n */\nfunction test() {}",
      );
    });

    it("should insert at the start", () => {
      doTest(
        "/**\n * Description\n * @name\n */\nfunction test() {}",
        0,
        [{ tagName: "other" }],
        "/**\n * Description\n * @other\n * @name\n */\nfunction test() {}",
      );
    });

    it("should insert in the middle", () => {
      doTest(
        "/**\n * Description\n * @name\n * @other\n */\nfunction test() {}",
        1,
        [{ tagName: "middle", text: "some description" }],
        "/**\n * Description\n * @name\n * @middle some description\n * @other\n */\nfunction test() {}",
      );
    });

    it("should insert at the end", () => {
      doTest(
        "/**\n * Description\n * @name\n */\nfunction test() {}",
        1,
        [{ tagName: "other" }],
        "/**\n * Description\n * @name\n * @other\n */\nfunction test() {}",
      );
    });

    it("should insert multiple", () => {
      doTest(
        "/**\n * Description\n * @other\n */\nfunction test() {}",
        0,
        [{ tagName: "name" }, { tagName: "test", text: "some text" }],
        "/**\n * Description\n * @name\n * @test some text\n * @other\n */\nfunction test() {}",
      );
    });
  });

  describe(nameof<JSDoc>("insertTag"), () => {
    function doTest(text: string, index: number, structure: OptionalKind<JSDocTagStructure>, expectedText: string) {
      const { sourceFile } = getInfoFromText(text);
      const jsDoc = sourceFile.getFunctions()[0].getJsDocs()[0];
      const result = jsDoc.insertTag(index, structure);
      expect(result.getKindName()).to.equal("JSDocUnknownTag");
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should insert", () => {
      doTest(
        "/**\n * Description\n * @name\n * @other\n */\nfunction test() {}",
        1,
        { tagName: "middle", text: "some description" },
        "/**\n * Description\n * @name\n * @middle some description\n * @other\n */\nfunction test() {}",
      );
    });
  });

  describe(nameof<JSDoc>("addTags"), () => {
    function doTest(text: string, structures: OptionalKind<JSDocTagStructure>[], expectedText: string) {
      const { sourceFile } = getInfoFromText(text);
      const jsDoc = sourceFile.getFunctions()[0].getJsDocs()[0];
      const result = jsDoc.addTags(structures);
      expect(result.length).to.equal(structures.length);
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should add multiple", () => {
      doTest(
        "/**\n * Description\n * @name\n */\nfunction test() {}",
        [{ tagName: "test", text: "some text" }, { tagName: "other" }],
        "/**\n * Description\n * @name\n * @test some text\n * @other\n */\nfunction test() {}",
      );
    });
  });

  describe(nameof<JSDoc>("addTag"), () => {
    function doTest(text: string, structure: OptionalKind<JSDocTagStructure>, expectedText: string) {
      const { sourceFile } = getInfoFromText(text);
      const jsDoc = sourceFile.getFunctions()[0].getJsDocs()[0];
      const result = jsDoc.addTag(structure);
      expect(result.getKindName()).to.equal("JSDocUnknownTag");
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should add at the end", () => {
      doTest(
        "/**\n * Description\n * @name\n */\nfunction test() {}",
        { tagName: "other" },
        "/**\n * Description\n * @name\n * @other\n */\nfunction test() {}",
      );
    });
  });

  describe(nameof<JSDoc>("getInnerText"), () => {
    function doTest(text: string, expectedText: string) {
      const { sourceFile } = getInfoFromText(text);
      const innerText = sourceFile.getFunctions()[0].getJsDocs()[0].getInnerText();
      expect(innerText).to.deep.equal(expectedText);
    }

    it("should return the correct inner text when on one line", () => {
      doTest("/** Description */function identifier() {}", "Description");
    });

    it("should return the correct inner text when there's no space", () => {
      doTest("/**Description*/function identifier() {}", "Description");
    });

    it("should return the correct inner text when on multiple lines", () => {
      doTest("/**\n * Description\n */function identifier() {}", "Description");
    });

    it("should return the correct inner text on multiple lines when there's no space", () => {
      doTest("/**\n *Description\n */function identifier() {}", "Description");
    });

    it("should return the correct inner text on multiple lines when there's indentation", () => {
      doTest("/**\n *     Description\n */function identifier() {}", "    Description");
    });

    it("should return the correct inner text on multiple lines when there's no star", () => {
      doTest("/**\nDescription\n */function identifier() {}", "Description");
    });

    it("should return the correct inner text with tags", () => {
      doTest("/**\n * Description\n * @param - Test\n */function identifier() {}", "Description\n@param - Test");
    });

    it("should return the correct inner text when using slash r slash n", () => {
      doTest("/**\r\n * Description\r\n * @param - Test\r\n */function identifier() {}", "Description\r\n@param - Test");
    });

    it("should not modify content's stars", () => {
      doTest("/** Performs `counter *= 2`.*/function identifier() {}", "Performs `counter *= 2`.");
      doTest("/**\nPerforms `counter *= 2`.\n*/function identifier() {}", "Performs `counter *= 2`.");
    });
  });

  describe("span", () => {
    // A doc comment starts at its `/**`. Everything before that — whitespace, and
    // any comment that is not the doc comment — is the documented node's leading
    // trivia and belongs to no one else.
    function doTest(text: string, expected: { text: string; innerText: string; start: number; end: number }) {
      const { sourceFile } = getInfoFromText(text);
      const doc = sourceFile.getFunctions()[0].getJsDocs()[0];
      expect(doc.getText()).to.equal(expected.text);
      expect(doc.getFullText()).to.equal(expected.text);
      expect(doc.getInnerText()).to.equal(expected.innerText);
      expect(doc.getPos()).to.equal(expected.start);
      expect(doc.getStart()).to.equal(expected.start);
      expect(doc.getEnd()).to.equal(expected.end);
      expect(doc.getLeadingTriviaWidth()).to.equal(0);
      expect(doc.getWidth()).to.equal(expected.end - expected.start);
    }

    it("should start at the doc comment when nothing precedes it", () => {
      doTest("const a = 1;\n/** doc */\nfunction f() {}\n", { text: "/** doc */", innerText: "doc", start: 13, end: 23 });
    });

    it("should not absorb a preceding line comment", () => {
      doTest("const a = 1; // trailing\n/** doc */\nfunction f() {}\n", { text: "/** doc */", innerText: "doc", start: 25, end: 35 });
    });

    it("should not absorb a preceding block comment", () => {
      doTest("const a = 1; /* b */\n/** doc */\nfunction f() {}\n", { text: "/** doc */", innerText: "doc", start: 21, end: 31 });
    });

    it("should not absorb several preceding comments", () => {
      doTest("const a = 1;\n// one\n/* two */\n/** doc */\nfunction f() {}\n", { text: "/** doc */", innerText: "doc", start: 30, end: 40 });
    });

    it("should not absorb a preceding empty block comment", () => {
      doTest("const a = 1;\n/**/\n/** doc */\nfunction f() {}\n", { text: "/** doc */", innerText: "doc", start: 18, end: 28 });
    });

    it("should not absorb a preceding shebang", () => {
      doTest("#!/usr/bin/env node\n/** doc */\nfunction f() {}\n", { text: "/** doc */", innerText: "doc", start: 20, end: 30 });
      doTest("#!/usr/bin/env node\n// hey\n/** doc */\nfunction f() {}\n", { text: "/** doc */", innerText: "doc", start: 27, end: 37 });
    });

    it("should treat every line terminator the scanner does as trivia", () => {
      // a line separator ends a line comment, so a doc comment after one is its own comment
      doTest("const a = 1;\n// t\u2028/** doc */\nfunction f() {}\n", { text: "/** doc */", innerText: "doc", start: 18, end: 28 });
      doTest("const a = 1; // t\r\n/** doc */\r\nfunction f() {}\r\n", { text: "/** doc */", innerText: "doc", start: 19, end: 29 });
    });

    it("should keep consecutive doc comments apart", () => {
      const { sourceFile } = getInfoFromText("const a = 1; // t\n/** one */\n/** two */\nfunction f() {}\n");
      const docs = sourceFile.getFunctions()[0].getJsDocs();
      expect(docs.map(d => d.getText())).to.deep.equal(["/** one */", "/** two */"]);
      expect(docs.map(d => d.getStart())).to.deep.equal([18, 29]);
      expect(docs.map(d => d.getPos())).to.deep.equal([18, 29]);
    });

    it("should leave the preceding comment to the documented node", () => {
      const { sourceFile } = getInfoFromText("const a = 1; // trailing\n/** doc */\nfunction f() {}\n");
      const func = sourceFile.getFunctions()[0];
      expect(func.getText({ includeJsDocComments: true })).to.equal("/** doc */\nfunction f() {}");
      expect(func.getStart(true)).to.equal(25);
      expect(func.getStartLinePos(true)).to.equal(25);
      expect(func.getStartLineNumber(true)).to.equal(2);
      // a position inside the trailing comment is not inside the doc comment
      expect(sourceFile.getDescendantAtPos(16)!.getKindName()).to.equal("FunctionKeyword");
    });

    it("should not absorb a preceding comment on a class member", () => {
      const { sourceFile } = getInfoFromText("class C {\n  // hey\n  /** m doc */\n  m() {}\n}\n");
      const method = sourceFile.getClasses()[0].getInstanceMethods()[0];
      const doc = method.getJsDocs()[0];
      expect(doc.getText()).to.equal("/** m doc */");
      expect(doc.getInnerText()).to.equal("m doc");
      expect(doc.getStart()).to.equal(21);
      expect(method.getText({ includeJsDocComments: true })).to.equal("/** m doc */\n  m() {}");
      expect(method.getStart(true)).to.equal(21);
      expect(method.getStartLineNumber(true)).to.equal(3);
    });

    it("should not absorb a preceding comment on a parameter", () => {
      // a parameter's doc comment is found as a trailing comment range of its own start
      const { sourceFile } = getInfoFromText("function f(/* x */ /** the a */ a: number) {}\n");
      const param = sourceFile.getFunctions()[0].getParameters()[0];
      const doc = param.getChildrenOfKind(SyntaxKind.JSDoc)[0];
      expect(doc.getText()).to.equal("/** the a */");
      expect(doc.getStart()).to.equal(19);
      expect(doc.getEnd()).to.equal(31);
      expect(param.getText({ includeJsDocComments: true })).to.equal("/** the a */ a: number");
      expect(param.getStart(true)).to.equal(19);
    });
  });

  describe(nameof<JSDoc>("set"), () => {
    function doTest(text: string, structure: Partial<JSDocStructure>, expectedText: string) {
      const { sourceFile } = getInfoFromText(text);
      sourceFile.getClasses()[0].getJsDocs()[0].set(structure);
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should not change when empty", () => {
      const code = "/** Test */\nclass Test {}";
      doTest(code, {}, code);
    });

    it("should change description when multi-line", () => {
      doTest("/**\n * Test\n */\nclass Test {}", { description: "\nNew" }, "/**\n * New\n */\nclass Test {}");
    });

    it("should change description when single-line", () => {
      doTest("/**\n * Test\n */\nclass Test {}", { description: "New" }, "/** New */\nclass Test {}");
    });

    it("should change description when single-line", () => {
      doTest("/**\n * Test\n *\n */\nclass Test {}", { description: "New" }, "/** New */\nclass Test {}");
    });

    it("should set when has a blank line before the tags", () => {
      doTest(
        "/**\n * Test\n */\nclass t {}",
        {
          kind: StructureKind.JSDoc,
          description: "\nTest.\n",
          tags: [{
            tagName: "remarks",
            text: "Testing.\n\nTest.",
          }],
        },
        "/**\n * Test.\n *\n * @remarks Testing.\n *\n * Test.\n */\nclass t {}",
      );
    });
  });

  describe(nameof<JSDoc>("getStructure"), () => {
    function doTest(text: string, expectedStructure: OptionalTrivia<MakeRequired<JSDocStructure>>) {
      const { sourceFile } = getInfoFromText(text);
      const structure = sourceFile.getFunctions()[0].getJsDocs()[0].getStructure();
      expect(structure).to.deep.equal(fillStructures.jsDoc(expectedStructure));
    }

    it("should get when has nothing", () => {
      doTest("/** */function t() {}", {
        kind: StructureKind.JSDoc,
        description: "",
        tags: [],
      });
    });

    it("should get when has everything", () => {
      doTest("/** Test\n * @param p - Testing\n */\nfunction t() {}", {
        kind: StructureKind.JSDoc,
        description: "Test",
        tags: [{
          tagName: "param",
          text: "p - Testing",
        }],
      });
    });

    it("should get when description has a blank line before tags", () => {
      doTest("/**\n * Test.\n *\n * @remarks Testing.\n *\n * Test.\n */\nfunction t() {}", {
        kind: StructureKind.JSDoc,
        description: "\nTest.\n",
        tags: [{
          tagName: "remarks",
          text: "Testing.\n\nTest.",
        }],
      });
    });
  });
});
