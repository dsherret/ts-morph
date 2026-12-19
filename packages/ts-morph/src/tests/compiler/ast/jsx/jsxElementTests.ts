import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { JsxElement, JsxFragment, Node } from "../../../../compiler";
import { JsxAttributeStructure, JsxElementStructure, StructureKind } from "../../../../structures";
import { MakeRequired } from "../../../../typings";
import { getInfoFromTextWithDescendant, OptionalKindAndTrivia, OptionalTrivia } from "../../testHelpers";

function getInfo(text: string) {
  return getInfoFromTextWithDescendant<JsxElement>(text, SyntaxKind.JsxElement, { isJsx: true });
}

describe("JsxElement", () => {
  describe(nameof<JsxElement>("getOpeningElement"), () => {
    function doTest(text: string, expected: string) {
      const { descendant } = getInfo(text);
      expect(descendant.getOpeningElement().getText()).to.equal(expected);
    }

    it("should get the opening element", () => {
      doTest(`var t = (<jsx></jsx>);`, "<jsx>");
    });
  });

  describe(nameof<JsxElement>("getClosingElement"), () => {
    function doTest(text: string, expected: string) {
      const { descendant } = getInfo(text);
      expect(descendant.getClosingElement().getText()).to.equal(expected);
    }

    it("should get the closing element", () => {
      doTest(`var t = (<jsx></jsx>);`, "</jsx>");
    });
  });

  describe(nameof<JsxElement>("getJsxChildren"), () => {
    function doTest(text: string, expected: string[]) {
      const { descendant } = getInfo(text);
      expect(descendant.getJsxChildren().map(c => c.getText())).to.deep.equal(expected);
    }

    it("should get the children", () => {
      doTest(`var t = (<jsx>\n    <Child1 />\n    <Child2 />\n</jsx>);`, ["", "<Child1 />", "", "<Child2 />", ""]);
    });
  });

  describe(nameof<JsxElement>("setBodyText"), () => {
    function doTest(text: string, bodyText: string, expected: string) {
      const { descendant, sourceFile } = getInfo(text);
      descendant.setBodyText(bodyText);
      expect(sourceFile.getFullText()).to.equal(expected);
    }

    it("should set the body text", () => {
      doTest("var t = (<jsx></jsx>);", "<element />", "var t = (<jsx>\n    <element />\n</jsx>);");
    });

    it("should set the body text when currently on multiple lines", () => {
      doTest("var t = (\n    <jsx>\n    </jsx>);", "<element />", "var t = (\n    <jsx>\n        <element />\n    </jsx>);");
    });

    it("should set the body text when specifying multiple lines", () => {
      doTest("var t = (<jsx></jsx>);", "<element>\n</element>", "var t = (<jsx>\n    <element>\n    </element>\n</jsx>);");
    });

    it("should set the body text when specifying multiple lines and other elements exist", () => {
      doTest("var t = (<jsx>   <Element> </Element>   </jsx>);", "<element>\n</element>", "var t = (<jsx>\n    <element>\n    </element>\n</jsx>);");
    });
  });

  describe(nameof<JsxElement>("setBodyTextInline"), () => {
    function doTest(text: string, bodyText: string, expected: string) {
      const { descendant, sourceFile } = getInfo(text);
      descendant.setBodyTextInline(bodyText);
      expect(sourceFile.getFullText()).to.equal(expected);
    }

    it("should set the body text inline", () => {
      doTest("var t = (<jsx></jsx>);", "<element />", "var t = (<jsx><element /></jsx>);");
    });

    it("should set the body text inline when other elements exist", () => {
      doTest("var t = (<jsx><element2 /></jsx>);", "<element />", "var t = (<jsx><element /></jsx>);");
    });

    it("should indent if writing a new line", () => {
      doTest("var t = (<jsx></jsx>);", "<element>\n</element>", "var t = (<jsx><element>\n    </element></jsx>);");
    });

    it("should indent if ending with a new line", () => {
      doTest("var t = (<jsx></jsx>);", "<element>\n</element>\n", "var t = (<jsx><element>\n    </element>\n</jsx>);");
    });
  });

  describe(nameof<JsxElement>("set"), () => {
    function doTest(text: string, structure: Partial<JsxElementStructure>, expected: string) {
      const { descendant, sourceFile } = getInfo(text);
      descendant.set(structure);
      expect(sourceFile.getFullText()).to.equal(expected);
    }

    it("should not change when empty", () => {
      const code = "const v = <div attr><inner /></div>";
      doTest(code, {}, code);
    });

    it("should change when all set", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<JsxElementStructure>> = {
        attributes: [{ name: "attr" }],
        bodyText: "<newElement />",
        children: undefined,
        name: "newName",
      };
      doTest("const v = <div a1 a2><inner /></div>", structure, "const v = <newName attr>\n    <newElement />\n</newName>");
    });

    it("should preserve type arguments when updating name and attributes", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<JsxElementStructure>> = {
        attributes: [{ name: "attr" }],
        bodyText: "<newElement />",
        children: undefined,
        name: "NewSelect",
      };
      doTest("const v = <Select<string> a1 a2><inner /></Select>", structure, "const v = <NewSelect<string> attr>\n    <newElement />\n</NewSelect>");
    });
  });

  describe(nameof<JsxElement>("getStructure"), () => {
    function doTest(text: string, expectedStructure: OptionalTrivia<MakeRequired<JsxElementStructure>>) {
      const { descendant } = getInfo(text);
      const structure = descendant.getStructure();

      structure.attributes = structure.attributes!.map(a => ({ name: (a as JsxAttributeStructure).name }));

      delete expectedStructure.children;
      expect(structure).to.deep.equal(expectedStructure);
    }

    it("should get when has nothing", () => {
      doTest("const v = <div></div>", {
        kind: StructureKind.JsxElement,
        attributes: [],
        children: undefined,
        bodyText: "",
        name: "div",
      });
    });

    it("should get when has everything", () => {
      doTest("const v = <div a><Inner /></div>", {
        kind: StructureKind.JsxElement,
        attributes: [{ name: "a" }],
        children: undefined,
        bodyText: "<Inner />",
        name: "div",
      });
    });

    it("should get when has children on multiple lines", () => {
      const code = `
const v = <div>
    <Inner />
    <div></div>
</div>`;
      doTest(code, {
        kind: StructureKind.JsxElement,
        attributes: [],
        children: undefined,
        bodyText: "<Inner />\n<div></div>",
        name: "div",
      });
    });
  });

  describe(nameof<JsxElement>("remove"), () => {
    describe("inside JsxElement", () => {
      function doTest(text: string, index: number, expected: string) {
        const { sourceFile, descendant } = getInfo(text);
        const childElements = descendant.getJsxChildren().filter(Node.isJsxElement);
        const target = childElements[index];
        const siblings = childElements.filter((_, i) => i !== index);
        target.remove();
        expect(target.wasForgotten()).to.be.true;
        expect(descendant.wasForgotten()).to.be.false;
        for (const sibling of siblings)
          expect(sibling.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal(expected);
      }

      it("should remove the only child on a single line", () => {
        doTest("const v = <div><span>a</span></div>;", 0, "const v = <div></div>;");
      });

      it("should remove the only child with surrounding spaces on a single line", () => {
        doTest("const v = <div> <span>a</span> </div>;", 0, "const v = <div></div>;");
      });

      it("should remove the first child on a single line", () => {
        doTest("const v = <div><span>a</span><p>b</p></div>;", 0, "const v = <div><p>b</p></div>;");
      });

      it("should remove a middle child on a single line", () => {
        doTest("const v = <div><span>a</span><p>b</p><b>c</b></div>;", 1, "const v = <div><span>a</span><b>c</b></div>;");
      });

      it("should remove the last child on a single line", () => {
        doTest("const v = <div><span>a</span><p>b</p></div>;", 1, "const v = <div><span>a</span></div>;");
      });

      it("should remove space-separated children on a single line", () => {
        doTest("const v = <div><span>a</span> <p>b</p> <b>c</b></div>;", 0, "const v = <div><p>b</p> <b>c</b></div>;");
        doTest("const v = <div><span>a</span> <p>b</p> <b>c</b></div>;", 1, "const v = <div><span>a</span> <b>c</b></div>;");
        doTest("const v = <div><span>a</span> <p>b</p> <b>c</b></div>;", 2, "const v = <div><span>a</span> <p>b</p></div>;");
      });

      it("should preserve outer padding when removing space-separated children on a single line", () => {
        doTest("const v = <div> <span>a</span> <p>b</p> </div>;", 0, "const v = <div> <p>b</p> </div>;");
        doTest("const v = <div> <span>a</span> <p>b</p> </div>;", 1, "const v = <div> <span>a</span> </div>;");
      });

      it("should preserve adjacent significant inline text", () => {
        doTest("const v = <div>hello <b>world</b>!</div>;", 0, "const v = <div>hello !</div>;");
        doTest("const v = <div>hello <b>world</b> there</div>;", 0, "const v = <div>hello there</div>;");
        doTest("const v = <div>hello <b>world</b><span>there</span></div>;", 0, "const v = <div>hello <span>there</span></div>;");
        doTest("const v = <div><b>icon</b> Settings</div>;", 0, "const v = <div>Settings</div>;");
        doTest("const v = <div>Settings <b>icon</b></div>;", 0, "const v = <div>Settings</div>;");
      });

      it("should remove the only child on a separate line", () => {
        doTest("const v = <div>\n    <span>a</span>\n</div>;", 0, "const v = <div>\n</div>;");
      });

      it("should preserve closing tag indentation when removing the only child", () => {
        doTest(
          "function f() {\n    return (\n        <div>\n            <span>a</span>\n        </div>\n    );\n}",
          0,
          "function f() {\n    return (\n        <div>\n        </div>\n    );\n}",
        );
      });

      it("should remove the first child on separate lines", () => {
        doTest(
          "const v = <div>\n    <span>a</span>\n    <p>b</p>\n    <b>c</b>\n</div>;",
          0,
          "const v = <div>\n    <p>b</p>\n    <b>c</b>\n</div>;",
        );
      });

      it("should remove a middle child on separate lines", () => {
        doTest(
          "const v = <div>\n    <span>a</span>\n    <p>b</p>\n    <b>c</b>\n</div>;",
          1,
          "const v = <div>\n    <span>a</span>\n    <b>c</b>\n</div>;",
        );
      });

      it("should remove the last child on separate lines", () => {
        doTest(
          "const v = <div>\n    <span>a</span>\n    <p>b</p>\n    <b>c</b>\n</div>;",
          2,
          "const v = <div>\n    <span>a</span>\n    <p>b</p>\n</div>;",
        );
      });

      it("should remove a multi-line child element", () => {
        doTest(
          "const v = <div>\n    <section>\n        <p>a</p>\n    </section>\n    <footer>b</footer>\n</div>;",
          0,
          "const v = <div>\n    <footer>b</footer>\n</div>;",
        );
      });

      it("should remove trailing spaces on the removed child's line", () => {
        doTest(
          "const v = <div>\n    <span>a</span>   \n    <p>b</p>\n</div>;",
          0,
          "const v = <div>\n    <p>b</p>\n</div>;",
        );
      });

      it("should handle CRLF line endings", () => {
        doTest(
          "const v = <div>\r\n    <span>a</span>\r\n    <p>b</p>\r\n</div>;",
          0,
          "const v = <div>\r\n    <p>b</p>\r\n</div>;",
        );
        doTest(
          "const v = <div>\r\n    <span>a</span>\r\n\r\n    <p>b</p>\r\n</div>;",
          1,
          "const v = <div>\r\n    <span>a</span>\r\n</div>;",
        );
      });

      it("should handle blank lines cleanly when removing children", () => {
        doTest(
          "const v = <div>\n    <span>a</span>\n\n    <p>b</p>\n</div>;",
          0,
          "const v = <div>\n    <p>b</p>\n</div>;",
        );
        doTest(
          "const v = <div>\n    <span>a</span>\n\n    <p>b</p>\n</div>;",
          1,
          "const v = <div>\n    <span>a</span>\n</div>;",
        );
        doTest(
          "const v = <div>\n    <span>a</span>\n\n    <p>b</p>\n\n    <b>c</b>\n</div>;",
          1,
          "const v = <div>\n    <span>a</span>\n\n    <b>c</b>\n</div>;",
        );
        doTest(
          "const v = <div>\n    <span>a</span>\n    <p>b</p>\n\n    <b>c</b>\n</div>;",
          1,
          "const v = <div>\n    <span>a</span>\n\n    <b>c</b>\n</div>;",
        );
        doTest(
          "const v = (\n    <div>\n\n        <span>a</span>\n\n    </div>\n);",
          0,
          "const v = (\n    <div>\n    </div>\n);",
        );
      });

      it("should handle child on the same line as opening or closing tag", () => {
        doTest("const v = <div><span>a</span>\n    <p>b</p>\n</div>;", 0, "const v = <div>\n    <p>b</p>\n</div>;");
        doTest("const v = <div>\n    <span>a</span>\n    <p>b</p></div>;", 1, "const v = <div>\n    <span>a</span></div>;");
        doTest("const v = <div>\n    <span>a</span></div>;", 0, "const v = <div></div>;");
      });

      it("should handle multiple children on the same line inside multi-line JSX", () => {
        doTest(
          "const v = <div>\n    <span>a</span> <p>b</p>\n</div>;",
          0,
          "const v = <div>\n    <p>b</p>\n</div>;",
        );
        doTest(
          "const v = <div>\n    <span>a</span> <p>b</p>\n</div>;",
          1,
          "const v = <div>\n    <span>a</span>\n</div>;",
        );
      });

      it("should handle a child between multi-line JsxText nodes", () => {
        doTest(
          "const v = <div>\n    hello\n    <b>world</b>\n    there\n</div>;",
          0,
          "const v = <div>\n    hello\n    there\n</div>;",
        );
      });

      it("should preserve JSX comments around removed children", () => {
        {
          const { sourceFile, descendant } = getInfo(
            "const v = <div>\n    {/* comment */}\n    <span>a</span>\n    <p>b</p>\n</div>;",
          );
          const comment = descendant.getFirstDescendantByKindOrThrow(SyntaxKind.JsxExpression);
          const [span, p] = descendant.getJsxChildren().filter(Node.isJsxElement);
          span.remove();
          expect(span.wasForgotten()).to.be.true;
          expect(comment.wasForgotten()).to.be.false;
          expect(p.wasForgotten()).to.be.false;
          expect(sourceFile.getFullText()).to.equal("const v = <div>\n    {/* comment */}\n    <p>b</p>\n</div>;");
        }
        {
          const { sourceFile, descendant } = getInfo(
            "const v = <div>\n    <span>a</span> {/* comment */}\n    <p>b</p>\n</div>;",
          );
          const comment = descendant.getFirstDescendantByKindOrThrow(SyntaxKind.JsxExpression);
          const [span, p] = descendant.getJsxChildren().filter(Node.isJsxElement);
          span.remove();
          expect(span.wasForgotten()).to.be.true;
          expect(comment.wasForgotten()).to.be.false;
          expect(p.wasForgotten()).to.be.false;
          expect(sourceFile.getFullText()).to.equal("const v = <div>\n    {/* comment */}\n    <p>b</p>\n</div>;");
        }
        {
          const { sourceFile, descendant } = getInfo(
            "const v = <div>\n    {/* comment */} <span>a</span>\n    <p>b</p>\n</div>;",
          );
          const comment = descendant.getFirstDescendantByKindOrThrow(SyntaxKind.JsxExpression);
          const [span, p] = descendant.getJsxChildren().filter(Node.isJsxElement);
          span.remove();
          expect(span.wasForgotten()).to.be.true;
          expect(comment.wasForgotten()).to.be.false;
          expect(p.wasForgotten()).to.be.false;
          expect(sourceFile.getFullText()).to.equal("const v = <div>\n    {/* comment */}\n    <p>b</p>\n</div>;");
        }
      });

      it("should forget descendants when removing a nested element while keeping outer siblings valid", () => {
        const { sourceFile, descendant } = getInfo(
          "const v = <div>\n    <section><span>inner</span></section>\n    <p>sibling</p>\n</div>;",
        );
        const [section, sibling] = descendant.getJsxChildren().filter(Node.isJsxElement);
        const inner = section.getJsxChildren().filter(Node.isJsxElement)[0];

        section.remove();

        expect(section.wasForgotten()).to.be.true;
        expect(inner.wasForgotten()).to.be.true;
        expect(sibling.wasForgotten()).to.be.false;
        expect(descendant.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("const v = <div>\n    <p>sibling</p>\n</div>;");
      });

      it("should preserve mixed JsxChild sibling types when removing", () => {
        const { sourceFile, descendant } = getInfo(
          "const v = <div>\n    <Header />\n    {value}\n    <span>middle</span>\n    <><Footer /></>\n</div>;",
        );
        const children = descendant.getJsxChildren();
        const header = children.find(Node.isJsxSelfClosingElement)!;
        const expr = children.find(Node.isJsxExpression)!;
        const span = children.find(Node.isJsxElement)!;
        const fragment = children.find(Node.isJsxFragment)!;

        span.remove();

        expect(span.wasForgotten()).to.be.true;
        expect(header.wasForgotten()).to.be.false;
        expect(expr.wasForgotten()).to.be.false;
        expect(fragment.wasForgotten()).to.be.false;
        expect(descendant.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("const v = <div>\n    <Header />\n    {value}\n    <><Footer /></>\n</div>;");
      });

      it("should remove multiple children sequentially while keeping remaining siblings valid", () => {
        const { sourceFile, descendant } = getInfo(
          "const v = <div>\n    <span>a</span>\n    <p>b</p>\n    <b>c</b>\n</div>;",
        );
        const [a, b, c] = descendant.getJsxChildren().filter(Node.isJsxElement);

        a.remove();
        expect(a.wasForgotten()).to.be.true;
        expect(b.wasForgotten()).to.be.false;
        expect(c.wasForgotten()).to.be.false;

        b.remove();
        expect(b.wasForgotten()).to.be.true;
        expect(c.wasForgotten()).to.be.false;

        c.remove();
        expect(c.wasForgotten()).to.be.true;
        expect(descendant.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("const v = <div>\n</div>;");
      });
    });

    describe("inside JsxFragment", () => {
      function doTest(text: string, index: number, expected: string) {
        const { sourceFile, descendant } = getInfoFromTextWithDescendant<JsxFragment>(text, SyntaxKind.JsxFragment, { isJsx: true });
        const elements = descendant.getJsxChildren().filter(Node.isJsxElement);
        const target = elements[index];
        const siblings = elements.filter((_, i) => i !== index);
        target.remove();
        expect(target.wasForgotten()).to.be.true;
        expect(descendant.wasForgotten()).to.be.false;
        for (const sibling of siblings)
          expect(sibling.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal(expected);
      }

      it("should remove a child on a single line", () => {
        doTest("const v = <><span>a</span><p>b</p></>;", 0, "const v = <><p>b</p></>;");
        doTest("const v = <><span>a</span></>;", 0, "const v = <></>;");
      });

      it("should remove a child on separate lines", () => {
        doTest(
          "const v = <>\n    <span>a</span>\n    <p>b</p>\n</>;",
          0,
          "const v = <>\n    <p>b</p>\n</>;",
        );
        doTest(
          "const v = <>\n    <span>a</span>\n    <p>b</p>\n</>;",
          1,
          "const v = <>\n    <span>a</span>\n</>;",
        );
      });
    });

    describe("inside comma-separated lists", () => {
      function doTest(text: string, index: number, expected: string) {
        const { sourceFile } = getInfo(text);
        const elements = sourceFile.getDescendantsOfKind(SyntaxKind.JsxElement);
        const target = elements[index];
        const siblings = elements.filter((_, i) => i !== index);
        target.remove();
        expect(target.wasForgotten()).to.be.true;
        for (const sibling of siblings)
          expect(sibling.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal(expected);
      }

      it("should remove from an array literal", () => {
        doTest("const a = [<div>1</div>];", 0, "const a = [];");
        doTest("const a = [<div>1</div>, <span>2</span>, <p>3</p>];", 0, "const a = [<span>2</span>, <p>3</p>];");
        doTest("const a = [<div>1</div>, <span>2</span>, <p>3</p>];", 1, "const a = [<div>1</div>, <p>3</p>];");
        doTest("const a = [<div>1</div>, <span>2</span>, <p>3</p>];", 2, "const a = [<div>1</div>, <span>2</span>];");
        doTest("const a = [, <div>1</div>];", 0, "const a = [,];");
        doTest(
          "const a = [\n    <div>1</div>,\n    <span>2</span>,\n];",
          0,
          "const a = [\n    <span>2</span>,\n];",
        );
      });

      it("should remove from call expression arguments", () => {
        doTest("foo(<div>1</div>);", 0, "foo();");
        doTest("foo(<div>1</div>, <span>2</span>);", 0, "foo(<span>2</span>);");
        doTest("foo(<div>1</div>, <span>2</span>);", 1, "foo(<div>1</div>);");
        doTest("foo?.(<div>1</div>);", 0, "foo?.();");
      });

      it("should remove from new expression arguments", () => {
        doTest("new Foo(<div>1</div>);", 0, "new Foo();");
        doTest("new Foo(<div>1</div>, <span>2</span>);", 0, "new Foo(<span>2</span>);");
        doTest("new Foo(<div>1</div>, <span>2</span>);", 1, "new Foo(<div>1</div>);");
      });
    });

    describe("inside ExpressionStatement", () => {
      function doTest(text: string, expected: string) {
        const { sourceFile, descendant } = getInfo(text);
        descendant.remove();
        expect(descendant.wasForgotten()).to.be.true;
        expect(sourceFile.getFullText()).to.equal(expected);
      }

      it("should remove a standalone expression statement", () => {
        doTest("<div>hello</div>;", "");
        doTest("<div>hello</div>", "");
      });

      it("should remove between other statements", () => {
        doTest("const a = 1;\n<div>hello</div>;\nconst b = 2;", "const a = 1;\nconst b = 2;");
      });

      it("should remove inside an else statement", () => {
        doTest("if (a) foo();\nelse <div>hello</div>;", "if (a) foo();");
      });
    });

    describe("invalid parent contexts", () => {
      function doThrowTest(text: string) {
        const { sourceFile, descendant } = getInfo(text);
        expect(() => descendant.remove()).to.throw(errors.InvalidOperationError);
        expect(descendant.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal(text);
      }

      it("should throw when parent is a VariableDeclaration", () => {
        doThrowTest("const v = <div>a</div>;");
      });

      it("should throw when parent is a ReturnStatement", () => {
        doThrowTest("function f() { return <div>a</div>; }");
      });

      it("should throw when parent is a ParenthesizedExpression", () => {
        doThrowTest("const v = (<div>a</div>);");
      });

      it("should throw when parent is an ArrowFunction", () => {
        doThrowTest("const f = () => <div>a</div>;");
      });

      it("should throw when parent is a JsxExpression or JsxAttribute", () => {
        doThrowTest("const v = <Foo prop={<div>a</div>} />;");
        doThrowTest("const v = <Foo prop=<div>a</div> />;");
        doThrowTest("const v = <>{<div>a</div>}</>;");
      });

      it("should throw when parent is a PropertyAssignment", () => {
        doThrowTest("const obj = { a: <div>a</div> };");
      });

      it("should throw when parent is a BinaryExpression or ConditionalExpression", () => {
        doThrowTest("const v = cond && <div>a</div>;");
        doThrowTest("const v = cond ? <div>a</div> : null;");
      });

      it("should throw when parent is an ExportAssignment", () => {
        doThrowTest("export default <div>a</div>;");
      });

      it("should throw when parent is an AsExpression or SpreadElement", () => {
        doThrowTest("const v = <div>a</div> as any;");
        doThrowTest("const v = [...<div>a</div>];");
      });

      it("should throw when inside a non-removable statement context", () => {
        doThrowTest("if (a) <div>a</div>;");
        doThrowTest("if (a) if (b) foo(); else <div>a</div>; else bar();");
        doThrowTest("while (a) <div>a</div>;");
      });
    });
  });
});
