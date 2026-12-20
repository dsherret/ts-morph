import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { JsxAttribute, JsxElement, JsxExpression, JsxFragment, Node } from "../../../../compiler";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

function getInfo(text: string) {
  return getInfoFromTextWithDescendant<JsxExpression>(text, SyntaxKind.JsxExpression, { isJsx: true });
}

describe("JsxExpression", () => {
  describe(nameof<JsxExpression>("getExpression"), () => {
    function doTest(text: string, expected: string | undefined) {
      const { descendant } = getInfo(text);
      expect(descendant.getExpression()?.getText()).to.equal(expected);
    }

    it("should get the expression", () => {
      doTest(`var t = (<jsx>{test}</jsx>);`, "test");
    });

    it("should return undefined when it doesn't exist", () => {
      doTest(`var t = (<jsx>{}</jsx>);`, undefined);
    });
  });

  describe(nameof<JsxExpression>("getExpressionOrThrow"), () => {
    function doTest(text: string, expected: string | undefined) {
      const { descendant } = getInfo(text);
      if (expected == null)
        expect(() => descendant.getExpressionOrThrow()).to.throw();
      else
        expect(descendant.getExpressionOrThrow().getText()).to.equal(expected);
    }

    it("should get the expression", () => {
      doTest(`var t = (<jsx>{test}</jsx>);`, "test");
    });

    it("should throw when it doesn't exist", () => {
      doTest(`var t = (<jsx>{}</jsx>);`, undefined);
    });
  });

  describe(nameof<JsxExpression>("getDotDotDotToken"), () => {
    function doTest(text: string, expected: string | undefined) {
      const { descendant } = getInfo(text);
      expect(descendant.getDotDotDotToken()?.getText()).to.equal(expected);
    }

    it("should get the dot dot dot token", () => {
      doTest(`var t = (<jsx>{...test}</jsx>);`, "...");
    });

    it("should return undefined when it doesn't exist", () => {
      doTest(`var t = (<jsx>{test}</jsx>);`, undefined);
    });
  });

  describe(nameof<JsxExpression>("getDotDotDotTokenOrThrow"), () => {
    function doTest(text: string, expected: string | undefined) {
      const { descendant } = getInfo(text);
      if (expected == null)
        expect(() => descendant.getDotDotDotTokenOrThrow()).to.throw();
      else
        expect(descendant.getDotDotDotTokenOrThrow().getText()).to.equal(expected);
    }

    it("should get the dot dot dot token", () => {
      doTest(`var t = (<jsx>{...test}</jsx>);`, "...");
    });

    it("should throw when it doesn't exist", () => {
      doTest(`var t = (<jsx>{test}</jsx>);`, undefined);
    });
  });

  describe(nameof<JsxExpression>("remove"), () => {
    describe("inside JsxElement", () => {
      function doTest(text: string, expected: string, index = 0) {
        const { sourceFile, descendant } = getInfoFromTextWithDescendant<JsxElement>(text, SyntaxKind.JsxElement, { isJsx: true });
        const children = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false });
        const expressions = children.filter(Node.isJsxExpression);
        const target = expressions[index];
        const siblings = children.filter(c => c !== target && !Node.isJsxText(c));
        target.remove();
        expect(target.wasForgotten()).to.be.true;
        expect(descendant.wasForgotten()).to.be.false;
        for (const sibling of siblings)
          expect(sibling.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal(expected);
      }

      it("should remove on a single line", () => {
        doTest("const v = <div>{a}</div>;", "const v = <div></div>;");
        doTest("const v = <div>{}</div>;", "const v = <div></div>;");
        doTest("const v = <div>{...items}</div>;", "const v = <div></div>;");
        doTest("const v = <div>{a}{b}</div>;", "const v = <div>{b}</div>;", 0);
        doTest("const v = <div>{a}{b}</div>;", "const v = <div>{a}</div>;", 1);
        doTest("const v = <div>hello {name} there</div>;", "const v = <div>hello there</div>;");
        doTest("const v = <div>hello {name}!</div>;", "const v = <div>hello !</div>;");
      });

      it("should remove on separate lines including JSX comments and CRLF", () => {
        doTest("const v = <div>\n    {a}\n</div>;", "const v = <div>\n</div>;");
        doTest("const v = <div>\n    {a}\n    <span />\n</div>;", "const v = <div>\n    <span />\n</div>;");
        doTest("const v = <div>\n    {/* comment */}\n    <span />\n</div>;", "const v = <div>\n    <span />\n</div>;");
        doTest("const v = <div>\r\n    {a}\r\n    <span />\r\n</div>;", "const v = <div>\r\n    <span />\r\n</div>;");
      });
    });

    describe("inside JsxFragment", () => {
      it("should remove an expression inside a fragment", () => {
        const { sourceFile, descendant } = getInfoFromTextWithDescendant<JsxFragment>(
          "const v = <>\n    {a}\n    <span />\n</>;",
          SyntaxKind.JsxFragment,
          { isJsx: true },
        );
        const [expr, span] = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false });
        (expr as JsxExpression).remove();
        expect(expr.wasForgotten()).to.be.true;
        expect(span.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("const v = <>\n    <span />\n</>;");
      });
    });

    describe("inside JsxAttribute", () => {
      it("should remove the attribute initializer", () => {
        const { sourceFile, descendant } = getInfo("const v = <Foo a={expr} b={2} />;");
        const attrA = descendant.getParentOrThrow() as JsxAttribute;
        const attrB = sourceFile.getDescendantsOfKind(SyntaxKind.JsxAttribute)[1];
        descendant.remove();
        expect(descendant.wasForgotten()).to.be.true;
        expect(attrA.wasForgotten()).to.be.false;
        expect(attrB.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("const v = <Foo a b={2} />;");
      });
    });
  });
});
