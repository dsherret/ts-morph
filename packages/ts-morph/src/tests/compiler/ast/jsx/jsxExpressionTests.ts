import { errors, nameof, SyntaxKind } from "@ts-morph/common";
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

  describe(nameof<JsxExpression>("isSpread"), () => {
    function doTest(text: string, expected: boolean) {
      const { descendant } = getInfo(text);
      expect(descendant.isSpread()).to.equal(expected);
    }

    it("should return true for spread expressions and false otherwise", () => {
      doTest("var t = (<jsx>{...items}</jsx>);", true);
      doTest("var t = (<jsx>{items}</jsx>);", false);
      doTest("var t = (<jsx>{}</jsx>);", false);
    });
  });

  describe(nameof<JsxExpression>("setIsSpread"), () => {
    function doTest(text: string, value: boolean, expected: string) {
      const { descendant, sourceFile } = getInfo(text);
      const expr = descendant.getExpression();
      const result = descendant.setIsSpread(value);
      expect(result).to.equal(descendant);
      expect(descendant.wasForgotten()).to.be.false;
      if (expr != null)
        expect(expr.wasForgotten()).to.be.false;
      expect(descendant.isSpread()).to.equal(value);
      expect(sourceFile.getFullText()).to.equal(expected);
    }

    it("should add spread operator", () => {
      doTest("var t = (<jsx>{items}</jsx>);", true, "var t = (<jsx>{...items}</jsx>);");
      doTest("var t = (<jsx>{ items }</jsx>);", true, "var t = (<jsx>{ ...items }</jsx>);");
      doTest("var t = (<jsx>{ /* c */ items }</jsx>);", true, "var t = (<jsx>{ /* c */ ...items }</jsx>);");
    });

    it("should remove spread operator", () => {
      doTest("var t = (<jsx>{...items}</jsx>);", false, "var t = (<jsx>{items}</jsx>);");
      doTest("var t = (<jsx>{... items}</jsx>);", false, "var t = (<jsx>{items}</jsx>);");
      doTest("var t = (<jsx>{ ...items }</jsx>);", false, "var t = (<jsx>{ items }</jsx>);");
      doTest("var t = (<jsx>{ /* c */ ...items }</jsx>);", false, "var t = (<jsx>{ /* c */ items }</jsx>);");
      doTest("var t = (<jsx>{/* c */...items}</jsx>);", false, "var t = (<jsx>{/* c */items}</jsx>);");
      doTest("var t = (<jsx>{\n    // c\n    ...items\n}</jsx>);", false, "var t = (<jsx>{\n    // c\n    items\n}</jsx>);");
    });

    it("should be a no-op when already matching", () => {
      doTest("var t = (<jsx>{...items}</jsx>);", true, "var t = (<jsx>{...items}</jsx>);");
      doTest("var t = (<jsx>{items}</jsx>);", false, "var t = (<jsx>{items}</jsx>);");
      doTest("var t = (<jsx>{}</jsx>);", false, "var t = (<jsx>{}</jsx>);");
    });

    it("should throw when setting true on an empty JsxExpression or a JsxAttribute initializer", () => {
      const { descendant, sourceFile } = getInfo("var t = (<jsx>{}</jsx>);");
      expect(() => descendant.setIsSpread(true)).to.throw(errors.InvalidOperationError);
      expect(sourceFile.getFullText()).to.equal("var t = (<jsx>{}</jsx>);");

      const { descendant: commentExpr, sourceFile: sf2 } = getInfo("var t = (<jsx>{/* comment */}</jsx>);");
      expect(() => commentExpr.setIsSpread(true)).to.throw(errors.InvalidOperationError);
      expect(sf2.getFullText()).to.equal("var t = (<jsx>{/* comment */}</jsx>);");

      const { descendant: attrExpr, sourceFile: sf3 } = getInfo("var t = (<Foo a={items} />);");
      expect(() => attrExpr.setIsSpread(true)).to.throw(errors.InvalidOperationError);
      expect(attrExpr.wasForgotten()).to.be.false;
      expect(sf3.getFullText()).to.equal("var t = (<Foo a={items} />);");
    });
  });

  describe(nameof<JsxExpression>("setExpression"), () => {
    function doTest(text: string, value: string | ((writer: any) => void), expected: string) {
      const { descendant, sourceFile } = getInfo(text);
      const result = descendant.setExpression(value);
      expect(result).to.equal(descendant);
      expect(descendant.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(expected);
      return { descendant, sourceFile };
    }

    it("should set on empty braces", () => {
      doTest("var t = (<jsx>{}</jsx>);", "a + b", "var t = (<jsx>{a + b}</jsx>);");
      doTest("var t = (<jsx>{   }</jsx>);", "a", "var t = (<jsx>{a}</jsx>);");
      doTest("var t = (<jsx>{/* comment */}</jsx>);", "a", "var t = (<jsx>{/* comment */a}</jsx>);");
      doTest("var t = (<jsx>{ // comment\n}</jsx>);", "a", "var t = (<jsx>{ // comment\na}</jsx>);");
    });

    it("should replace an existing expression and preserve spread", () => {
      doTest("var t = (<jsx>{old}</jsx>);", "next", "var t = (<jsx>{next}</jsx>);");
      doTest("var t = (<jsx>{ old }</jsx>);", "next", "var t = (<jsx>{ next }</jsx>);");
      const { descendant } = doTest("var t = (<jsx>{...old}</jsx>);", "next", "var t = (<jsx>{...next}</jsx>);");
      expect(descendant.isSpread()).to.be.true;
      doTest("var t = (<jsx>{old}</jsx>);", writer => writer.write("fn(a, b)"), "var t = (<jsx>{fn(a, b)}</jsx>);");
      doTest("var t = (<Foo a={old} />);", "next", "var t = (<Foo a={next} />);");
    });

    it("should remove expression when given empty or whitespace input", () => {
      doTest("var t = (<jsx>{old}</jsx>);", "", "var t = (<jsx>{}</jsx>);");
      doTest("var t = (<jsx>{...old}</jsx>);", "   ", "var t = (<jsx>{}</jsx>);");
      doTest("var t = (<jsx>{old}</jsx>);", () => {}, "var t = (<jsx>{}</jsx>);");
    });
  });

  describe(nameof<JsxExpression>("removeExpression"), () => {
    function doTest(text: string, expected: string) {
      const { descendant, sourceFile } = getInfo(text);
      const result = descendant.removeExpression();
      expect(result).to.equal(descendant);
      expect(descendant.wasForgotten()).to.be.false;
      expect(descendant.getExpression()).to.be.undefined;
      expect(descendant.isSpread()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(expected);
    }

    it("should remove expression and spread operator", () => {
      doTest("var t = (<jsx>{a}</jsx>);", "var t = (<jsx>{}</jsx>);");
      doTest("var t = (<jsx>{ a }</jsx>);", "var t = (<jsx>{}</jsx>);");
      doTest("var t = (<jsx>{\n    a\n}</jsx>);", "var t = (<jsx>{}</jsx>);");
      doTest("var t = (<jsx>{...items}</jsx>);", "var t = (<jsx>{}</jsx>);");
      doTest("var t = (<jsx>{ ...items }</jsx>);", "var t = (<jsx>{}</jsx>);");
    });

    it("should be a no-op when already empty", () => {
      doTest("var t = (<jsx>{}</jsx>);", "var t = (<jsx>{}</jsx>);");
      doTest("var t = (<jsx>{/* comment */}</jsx>);", "var t = (<jsx>{/* comment */}</jsx>);");
    });

    it("should preserve comments when removing expression", () => {
      doTest("var t = (<jsx>{/* c */ a}</jsx>);", "var t = (<jsx>{/* c */}</jsx>);");
      doTest("var t = (<jsx>{ /* c */ a }</jsx>);", "var t = (<jsx>{ /* c */}</jsx>);");
      doTest("var t = (<jsx>{ a /* c */ }</jsx>);", "var t = (<jsx>{/* c */ }</jsx>);");
      doTest("var t = (<jsx>{ /* c1 */ a /* c2 */ }</jsx>);", "var t = (<jsx>{ /* c1 */ /* c2 */ }</jsx>);");
      doTest("var t = (<jsx>{ // c\n    a\n}</jsx>);", "var t = (<jsx>{ // c\n\n}</jsx>);");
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
