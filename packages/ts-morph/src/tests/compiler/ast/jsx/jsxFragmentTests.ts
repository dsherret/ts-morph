import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { JsxElement, JsxFragment, Node } from "../../../../compiler";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

function getInfo(text: string) {
  return getInfoFromTextWithDescendant<JsxFragment>(text, SyntaxKind.JsxFragment, { isJsx: true });
}

describe("JsxFragment", () => {
  describe(nameof<JsxFragment>("getOpeningFragment"), () => {
    function doTest(text: string, expected: string) {
      const { descendant } = getInfo(text);
      expect(descendant.getOpeningFragment().getText()).to.equal(expected);
    }

    it("should get the opening fragment", () => {
      doTest(`var t = (<></>);`, "<>");
    });
  });

  describe(nameof<JsxFragment>("getClosingFragment"), () => {
    function doTest(text: string, expected: string) {
      const { descendant } = getInfo(text);
      expect(descendant.getClosingFragment().getText()).to.equal(expected);
    }

    it("should get the closing fragment", () => {
      doTest(`var t = (<></>);`, "</>");
    });
  });

  describe(nameof<JsxFragment>("getJsxChildren"), () => {
    function doTest(text: string, expected: string[]) {
      const { descendant } = getInfo(text);
      expect(descendant.getJsxChildren().map(c => c.getText())).to.deep.equal(expected);
    }

    it("should get the children", () => {
      doTest(`var t = (<>\n    <Child1 />\n    <Child2 />\n</>);`, ["", "<Child1 />", "", "<Child2 />", ""]);
    });
  });

  describe(nameof<JsxFragment>("remove"), () => {
    describe("inside JsxElement", () => {
      function doTest(text: string, index: number, expected: string) {
        const { sourceFile, descendant } = getInfoFromTextWithDescendant<JsxElement>(text, SyntaxKind.JsxElement, { isJsx: true });
        const fragments = descendant.getJsxChildren().filter(Node.isJsxFragment);
        const target = fragments[index];
        const siblings = fragments.filter((_, i) => i !== index);
        target.remove();
        expect(target.wasForgotten()).to.be.true;
        expect(descendant.wasForgotten()).to.be.false;
        for (const sibling of siblings)
          expect(sibling.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal(expected);
      }

      it("should remove on a single line", () => {
        doTest("const v = <div><><a /></></div>;", 0, "const v = <div></div>;");
        doTest("const v = <div><><a /></><><b /></></div>;", 0, "const v = <div><><b /></></div>;");
        doTest("const v = <div><><a /></><><b /></></div>;", 1, "const v = <div><><a /></></div>;");
      });

      it("should remove on separate lines", () => {
        doTest("const v = <div>\n    <><a /></>\n</div>;", 0, "const v = <div>\n</div>;");
        doTest(
          "const v = <div>\n    <>\n        <a />\n    </>\n    <><b /></>\n</div>;",
          0,
          "const v = <div>\n    <><b /></>\n</div>;",
        );
        doTest(
          "const v = <div>\n    <><a /></>\n\n    <><b /></>\n</div>;",
          1,
          "const v = <div>\n    <><a /></>\n</div>;",
        );
      });
    });

    describe("inside JsxFragment", () => {
      it("should remove a nested fragment", () => {
        const { sourceFile, descendant } = getInfo("const v = <>\n    <><a /></>\n    <b />\n</>;");
        const inner = descendant.getJsxChildren().filter(Node.isJsxFragment)[0];
        const sibling = descendant.getJsxChildren().filter(Node.isJsxSelfClosingElement)[0];
        inner.remove();
        expect(inner.wasForgotten()).to.be.true;
        expect(sibling.wasForgotten()).to.be.false;
        expect(descendant.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("const v = <>\n    <b />\n</>;");
      });
    });

    describe("inside comma-separated lists", () => {
      it("should remove from an array literal", () => {
        const { sourceFile } = getInfo("const a = [<><a /></>, <><b /></>];");
        const [first, second] = sourceFile.getDescendantsOfKind(SyntaxKind.JsxFragment);
        first.remove();
        expect(first.wasForgotten()).to.be.true;
        expect(second.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("const a = [<><b /></>];");
      });

      it("should remove from call expression and new expression arguments", () => {
        {
          const { sourceFile, descendant } = getInfo("foo(<><a /></>, 1);");
          descendant.remove();
          expect(descendant.wasForgotten()).to.be.true;
          expect(sourceFile.getFullText()).to.equal("foo(1);");
        }
        {
          const { sourceFile, descendant } = getInfo("new Foo(1, <><a /></>);");
          descendant.remove();
          expect(descendant.wasForgotten()).to.be.true;
          expect(sourceFile.getFullText()).to.equal("new Foo(1);");
        }
      });
    });

    describe("inside ExpressionStatement", () => {
      it("should remove a standalone expression statement", () => {
        const { sourceFile, descendant } = getInfo("<><a /></>;");
        descendant.remove();
        expect(descendant.wasForgotten()).to.be.true;
        expect(sourceFile.getFullText()).to.equal("");
      });
    });

    describe("invalid parent contexts", () => {
      function doThrowTest(text: string) {
        const { sourceFile, descendant } = getInfo(text);
        expect(() => descendant.remove()).to.throw(errors.InvalidOperationError);
        expect(descendant.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal(text);
      }

      it("should throw when parent does not allow removal", () => {
        doThrowTest("const v = <><a /></>;");
        doThrowTest("const v = (<><a /></>);");
        doThrowTest("function f() { return <><a /></>; }");
        doThrowTest("const v = <Foo prop={<><a /></>} />;");
        doThrowTest("const v = <Foo prop=<><a /></> />;");
        doThrowTest("const v = <div>{<><a /></>}</div>;");
        doThrowTest("while (a) <><a /></>;");
      });
    });
  });
});
