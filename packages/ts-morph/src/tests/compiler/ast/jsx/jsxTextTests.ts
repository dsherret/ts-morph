import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { JsxElement, JsxFragment, JsxText, Node } from "../../../../compiler";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

function getInfo(text: string) {
  return getInfoFromTextWithDescendant<JsxText>(text, SyntaxKind.JsxText, { isJsx: true });
}

describe("JsxText", () => {
  describe(nameof<JsxText>("containsOnlyTriviaWhiteSpaces"), () => {
    function doTest(text: string, value: boolean) {
      const { descendant } = getInfo(text);
      expect(descendant.containsOnlyTriviaWhiteSpaces()).to.equal(value);
    }

    it("should get if it contains only whitespace when it doesn't", () => {
      doTest(`var t = (<jsx>Test</jsx>);`, false);
    });

    it("should get if it contains only whitespace when it does", () => {
      doTest(`var t = (<jsx>\n    <Test /></jsx>);`, true);
    });
  });

  describe(nameof<JsxText>("setLiteralValue"), () => {
    function doTest(text: string, value: string, expected: string, options?: { expectForgotten?: boolean; includeTrivia?: boolean }) {
      const { sourceFile, descendant } = getInfoFromTextWithDescendant<JsxElement>(text, SyntaxKind.JsxElement, { isJsx: true });
      const children = descendant.getJsxChildren({ includeTriviaWhiteSpaces: options?.includeTrivia ?? false });
      const textNode = children.find(Node.isJsxText)!;
      const nonTextSiblings = children.filter(c => !Node.isJsxText(c));
      const result = textNode.setLiteralValue(value);
      expect(result).to.equal(textNode);
      expect(textNode.wasForgotten()).to.equal(options?.expectForgotten ?? false);
      expect(descendant.wasForgotten()).to.be.false;
      for (const sibling of nonTextSiblings)
        expect(sibling.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(expected);
      return { textNode, descendant, sourceFile };
    }

    it("should replace single-line JSX text and keep node valid", () => {
      const { textNode } = doTest("const v = <div>hello</div>;", "world", "const v = <div>world</div>;");
      expect(textNode.getLiteralText()).to.equal("world");

      doTest("const v = <div> hello </div>;", "world", "const v = <div>world</div>;");
      doTest("const v = <div> hello </div>;", " world ", "const v = <div> world </div>;");
      doTest("const v = <div>hello <span /></div>;", "hi ", "const v = <div>hi <span /></div>;");
      doTest("const v = <div>hello <span /></div>;", "hi", "const v = <div>hi<span /></div>;");
      doTest("const v = <div><a /> hello <b /></div>;", " - ", "const v = <div><a /> - <b /></div>;");
      doTest("const v = <div>hello</div>;", "hello", "const v = <div>hello</div>;");
    });

    it("should preserve surrounding newline indentation trivia on multiline text", () => {
      const { textNode } = doTest(
        "const v = <div>\n    hello\n    <span />\n</div>;",
        "world",
        "const v = <div>\n    world\n    <span />\n</div>;",
      );
      expect(textNode.getLiteralText()).to.equal("\n    world\n    ");

      doTest("const v = <div>\n    hello\n</div>;", "world", "const v = <div>\n    world\n</div>;");
      doTest("const v = <div>\r\n    hello\r\n    <span />\r\n</div>;", "world", "const v = <div>\r\n    world\r\n    <span />\r\n</div>;");
      doTest("const v = <div>\n    hello\n    world\n    <span />\n</div>;", "single", "const v = <div>\n    single\n    <span />\n</div>;");
      doTest("const v = <div>\n    hello <span />\n</div>;", "hi ", "const v = <div>\n    hi <span />\n</div>;");
      doTest("const v = <div>hello\n    <span />\n</div>;", "hi", "const v = <div>hi\n    <span />\n</div>;");
    });

    it("should replace whitespace-only JSX text", () => {
      doTest("const v = <div> </div>;", "hello", "const v = <div>hello</div>;");
      doTest("const v = <div><a /> <b /></div>;", " and ", "const v = <div><a /> and <b /></div>;");
      doTest("const v = <div>\n</div>;", "hello", "const v = <div>hello</div>;", { includeTrivia: true });
    });

    it("should remove and forget the node when setting an empty value", () => {
      doTest("const v = <div>hello</div>;", "", "const v = <div></div>;", { expectForgotten: true });
      doTest("const v = <div> hello </div>;", "", "const v = <div></div>;", { expectForgotten: true });
      doTest("const v = <div><a /> hello <b /></div>;", "", "const v = <div><a /><b /></div>;", { expectForgotten: true });
      doTest("const v = <div> </div>;", "", "const v = <div></div>;", { expectForgotten: true });
      doTest("const v = <div>\n    hello\n    <span />\n</div>;", "", "const v = <div>\n    <span />\n</div>;", { expectForgotten: true });
      doTest("const v = <div>\n    hello\n</div>;", "", "const v = <div>\n</div>;", { expectForgotten: true });
    });

    it("should update text inside a JsxFragment", () => {
      const { sourceFile, descendant } = getInfoFromTextWithDescendant<JsxFragment>(
        "const v = <>\n    hello\n    <span />\n</>;",
        SyntaxKind.JsxFragment,
        { isJsx: true },
      );
      const [text, span] = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false });
      (text as JsxText).setLiteralValue("updated");
      expect(text.wasForgotten()).to.be.false;
      expect(span.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal("const v = <>\n    updated\n    <span />\n</>;");
    });

    it("should reject unescaped JSX delimiters without mutating or forgetting the node", () => {
      for (const invalid of ["<span />", "a < b", "a > b", "{expr}", "a } b"]) {
        const code = "const v = <div>hello</div>;";
        const { descendant, sourceFile } = getInfo(code);
        expect(() => descendant.setLiteralValue(invalid)).to.throw(errors.ArgumentError);
        expect(descendant.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal(code);
      }

      doTest("const v = <div>hello</div>;", "&lt;span /&gt; &amp; &nbsp;", "const v = <div>&lt;span /&gt; &amp; &nbsp;</div>;");
    });
  });

  describe(nameof<JsxText>("remove"), () => {
    describe("inside JsxElement", () => {
      function doTest(text: string, expected: string, textIndex = 0, options?: { includeTrivia?: boolean }) {
        const { sourceFile, descendant } = getInfoFromTextWithDescendant<JsxElement>(text, SyntaxKind.JsxElement, { isJsx: true });
        const children = descendant.getJsxChildren({ includeTriviaWhiteSpaces: options?.includeTrivia ?? false });
        const texts = children.filter(Node.isJsxText);
        const target = texts[textIndex];
        const nonTextSiblings = children.filter(c => !Node.isJsxText(c));
        target.remove();
        expect(target.wasForgotten()).to.be.true;
        expect(descendant.wasForgotten()).to.be.false;
        for (const sibling of nonTextSiblings)
          expect(sibling.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal(expected);
      }

      it("should remove single-line text", () => {
        doTest("const v = <div>hello</div>;", "const v = <div></div>;");
        doTest("const v = <div>  hello  </div>;", "const v = <div></div>;");
        doTest("const v = <div>hello<span /></div>;", "const v = <div><span /></div>;");
        doTest("const v = <div>hello <span /></div>;", "const v = <div><span /></div>;");
        doTest("const v = <div><span /> hello</div>;", "const v = <div><span /></div>;");
        doTest("const v = <div><a /> hello <b /></div>;", "const v = <div><a /> <b /></div>;");
      });

      it("should preserve sibling indentation when removing multi-line text", () => {
        doTest("const v = <div>\n    hello\n    <span />\n</div>;", "const v = <div>\n    <span />\n</div>;");
        doTest("const v = <div>\n    <span />\n    hello\n</div>;", "const v = <div>\n    <span />\n</div>;");
        doTest("const v = <div>\n    <a />\n    hello\n    <b />\n</div>;", "const v = <div>\n    <a />\n    <b />\n</div>;");
        doTest("const v = <div>\n    hello\n</div>;", "const v = <div>\n</div>;");
        doTest(
          "function f() {\n    return (\n        <div>\n            <span />\n            hello\n        </div>\n    );\n}",
          "function f() {\n    return (\n        <div>\n            <span />\n        </div>\n    );\n}",
        );
      });

      it("should handle text on the same line as opening tag or sibling in multi-line JSX", () => {
        doTest("const v = <div>hello\n    <span />\n</div>;", "const v = <div>\n    <span />\n</div>;");
        doTest("const v = <div>\n    hello <span />\n</div>;", "const v = <div>\n    <span />\n</div>;");
        doTest("const v = <div>\n    <span /> hello\n</div>;", "const v = <div>\n    <span />\n</div>;");
      });

      it("should remove multi-line JsxText and handle blank lines", () => {
        doTest("const v = <div>\n    hello\n    world\n    <span />\n</div>;", "const v = <div>\n    <span />\n</div>;");
        doTest("const v = <div>\n    hello\n\n    <span />\n</div>;", "const v = <div>\n    <span />\n</div>;");
        doTest("const v = <div>\n    <a />\n\n    hello\n\n    <b />\n</div>;", "const v = <div>\n    <a />\n\n    <b />\n</div>;");
      });

      it("should remove whitespace-only JsxText", () => {
        doTest("const v = <div> </div>;", "const v = <div></div>;");
        doTest("const v = <div><a /> <b /></div>;", "const v = <div><a /><b /></div>;");
        doTest("const v = <div>\n    <span />\n</div>;", "const v = <div><span />\n</div>;", 0, { includeTrivia: true });
      });

      it("should handle CRLF, comment-like text, and JSX entities", () => {
        doTest("const v = <div>\r\n    hello\r\n    <span />\r\n</div>;", "const v = <div>\r\n    <span />\r\n</div>;");
        doTest("const v = <div>\n    // not a comment\n    <span />\n</div>;", "const v = <div>\n    <span />\n</div>;");
        doTest("const v = <div>&nbsp;</div>;", "const v = <div></div>;");
        doTest("const v = <div>\n    &nbsp;\n    <span />\n</div>;", "const v = <div>\n    <span />\n</div>;");
      });

      it("should forget same-kind JsxText replacement removals", () => {
        {
          const { sourceFile, descendant } = getInfoFromTextWithDescendant<JsxElement>(
            "const v = <div>\n    hello\n</div>;",
            SyntaxKind.JsxElement,
            { isJsx: true },
          );
          const textNode = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false })[0] as JsxText;

          textNode.remove();

          expect(textNode.wasForgotten()).to.be.true;
          expect(sourceFile.getFullText()).to.equal("const v = <div>\n</div>;");
        }
        {
          const { sourceFile, descendant } = getInfoFromTextWithDescendant<JsxElement>(
            "const v = <div><a /> hello <b /></div>;",
            SyntaxKind.JsxElement,
            { isJsx: true },
          );
          const [a, textNode, b] = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false });

          (textNode as JsxText).remove();

          expect(textNode.wasForgotten()).to.be.true;
          expect(a.wasForgotten()).to.be.false;
          expect(b.wasForgotten()).to.be.false;
          expect(sourceFile.getFullText()).to.equal("const v = <div><a /> <b /></div>;");
        }
      });
    });

    describe("inside JsxFragment", () => {
      it("should remove text inside a fragment", () => {
        const { sourceFile, descendant } = getInfoFromTextWithDescendant<JsxFragment>(
          "const v = <>\n    hello\n    <span />\n</>;",
          SyntaxKind.JsxFragment,
          { isJsx: true },
        );
        const [text, span] = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false });
        (text as JsxText).remove();
        expect(text.wasForgotten()).to.be.true;
        expect(span.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("const v = <>\n    <span />\n</>;");
      });
    });
  });
});
