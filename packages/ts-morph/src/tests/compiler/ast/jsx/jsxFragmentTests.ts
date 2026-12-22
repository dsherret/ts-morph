import { errors, nameof, NewLineKind, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { JsxElement, JsxFragment, Node } from "../../../../compiler";
import { JsxChildStructure, JsxFragmentStructure, StructureKind } from "../../../../structures";
import { MakeRequired } from "../../../../typings";
import { getInfoFromTextWithDescendant, OptionalKindAndTrivia, OptionalTrivia } from "../../testHelpers";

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
    function doTest(text: string, expected: string[], options?: { includeTriviaWhiteSpaces?: boolean }) {
      const { descendant } = getInfo(text);
      expect(descendant.getJsxChildren(options).map(c => c.getText())).to.deep.equal(expected);
    }

    it("should get the children including trivia whitespace by default", () => {
      doTest(`var t = (<>\n    <Child1 />\n    <Child2 />\n</>);`, ["", "<Child1 />", "", "<Child2 />", ""]);
      doTest(`var t = (<>\n    <Child1 />\n    <Child2 />\n</>);`, ["", "<Child1 />", "", "<Child2 />", ""], { includeTriviaWhiteSpaces: true });
    });

    it("should filter trivia-only whitespace when includeTriviaWhiteSpaces is false", () => {
      doTest(`var t = (<>\n    <Child1 />\n    <Child2 />\n</>);`, ["<Child1 />", "<Child2 />"], { includeTriviaWhiteSpaces: false });
    });
  });

  describe(nameof<JsxFragment>("insertJsxChildren"), () => {
    function doTest(
      text: string,
      index: number,
      children: ReadonlyArray<JsxChildStructure>,
      expected: string,
      options?: { useNewLines?: boolean; expectedReturnedCount?: number; newLineKind?: NewLineKind },
    ) {
      const { descendant, sourceFile, project } = getInfo(text);
      if (options?.newLineKind != null)
        project.manipulationSettings.set({ newLineKind: options.newLineKind });
      const returned = descendant.insertJsxChildren(index, children, options?.useNewLines == null ? undefined : { useNewLines: options.useNewLines });
      expect(sourceFile.getFullText()).to.equal(expected);
      if (options?.expectedReturnedCount != null)
        expect(returned.length).to.equal(options.expectedReturnedCount);
      return { descendant, sourceFile, returned };
    }

    it("should do nothing when inserting empty array", () => {
      doTest("const v = <></>;", 0, [], "const v = <></>;", { expectedReturnedCount: 0 });
    });

    it("should insert into an empty fragment", () => {
      doTest(
        "const v = <></>;",
        0,
        [{ kind: StructureKind.JsxSelfClosingElement, name: "a" }],
        "const v = <>\n    <a />\n</>;",
        { expectedReturnedCount: 1 },
      );
      doTest(
        "const v = <>\n</>;",
        0,
        [{ kind: StructureKind.JsxSelfClosingElement, name: "a" }],
        "const v = <>\n    <a />\n</>;",
        { expectedReturnedCount: 1 },
      );
      doTest(
        "const v = <></>;",
        0,
        [{ kind: StructureKind.JsxSelfClosingElement, name: "a" }],
        "const v = <><a /></>;",
        { useNewLines: false, expectedReturnedCount: 1 },
      );
    });

    it("should insert into a multi-line fragment while keeping siblings valid", () => {
      const { descendant, sourceFile } = getInfo("const v = <>\n    <a />\n    <b />\n</>;");
      const [a, b] = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false });
      const inserted = descendant.insertJsxChildren(1, [{ name: "mid", bodyText: "hi" }]);
      expect(inserted.map(c => c.getKind())).to.deep.equal([SyntaxKind.JsxElement]);
      expect(a.wasForgotten()).to.be.false;
      expect(b.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal("const v = <>\n    <a />\n    <mid>\n        hi\n    </mid>\n    <b />\n</>;");
    });

    it("should insert inline into a single-line fragment", () => {
      doTest("const v = <><a /><b /></>;", 1, ["<x />"], "const v = <><a /><x /><b /></>;", { expectedReturnedCount: 1 });
    });

    it("should handle JsxText, nested indentation, and CRLF", () => {
      doTest(
        "function f() {\n    return (\n        <>\n            hello\n            <span />\n        </>\n    );\n}",
        1,
        [{ kind: StructureKind.JsxSelfClosingElement, name: "b" }],
        "function f() {\n    return (\n        <>\n            hello\n            <b />\n            <span />\n        </>\n    );\n}",
        { expectedReturnedCount: 1 },
      );
      doTest(
        "const v = <>\r\n    <a />\r\n</>;",
        1,
        [{ kind: StructureKind.JsxSelfClosingElement, name: "b" }],
        "const v = <>\r\n    <a />\r\n    <b />\r\n</>;",
        { newLineKind: NewLineKind.CarriageReturnLineFeed, expectedReturnedCount: 1 },
      );
    });
  });

  describe(nameof<JsxFragment>("insertJsxChild"), () => {
    it("should insert a single child", () => {
      const { descendant, sourceFile } = getInfo("const v = <>\n    <b />\n</>;");
      const inserted = descendant.insertJsxChild(0, "<a />");
      expect(inserted.getText()).to.equal("<a />");
      expect(sourceFile.getFullText()).to.equal("const v = <>\n    <a />\n    <b />\n</>;");
    });
  });

  describe(nameof<JsxFragment>("addJsxChildren"), () => {
    it("should add children at the end", () => {
      const { descendant, sourceFile } = getInfo("const v = <>\n    <a />\n</>;");
      const added = descendant.addJsxChildren(["<b />", "{c}"]);
      expect(added.map(c => c.getText())).to.deep.equal(["<b />", "{c}"]);
      expect(sourceFile.getFullText()).to.equal("const v = <>\n    <a />\n    <b />\n    {c}\n</>;");
    });
  });

  describe(nameof<JsxFragment>("addJsxChild"), () => {
    it("should add a single child at the end", () => {
      const { descendant, sourceFile } = getInfo("const v = <></>;");
      const added = descendant.addJsxChild({ kind: StructureKind.JsxSelfClosingElement, name: "a" });
      expect(added.getText()).to.equal("<a />");
      expect(sourceFile.getFullText()).to.equal("const v = <>\n    <a />\n</>;");
    });
  });

  describe(nameof<JsxFragment>("removeJsxChild"), () => {
    it("should remove a child by index and by node", () => {
      {
        const { descendant, sourceFile } = getInfo("const v = <>\n    <a />\n    <b />\n    <c />\n</>;");
        const [a, b, c] = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false });
        expect(descendant.removeJsxChild(1)).to.equal(descendant);
        expect(b.wasForgotten()).to.be.true;
        expect(a.wasForgotten()).to.be.false;
        expect(c.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("const v = <>\n    <a />\n    <c />\n</>;");
      }
      {
        const { descendant, sourceFile } = getInfo("const v = <>\n    <a />\n    <b />\n</>;");
        descendant.removeJsxChild(-1);
        expect(sourceFile.getFullText()).to.equal("const v = <>\n    <a />\n</>;");
      }
      {
        const { descendant, sourceFile } = getInfo("const v = <>\n    hello\n    <span />\n    {value}\n</>;");
        const [text, span, expr] = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false });
        descendant.removeJsxChild(text).removeJsxChild(span).removeJsxChild(expr);
        expect(sourceFile.getFullText()).to.equal("const v = <>\n</>;");
      }
    });

    it("should throw when empty, out of range, or not a direct child", () => {
      {
        const { descendant } = getInfo("const v = <></>;");
        expect(() => descendant.removeJsxChild(0)).to.throw(errors.InvalidOperationError);
      }
      {
        const { descendant } = getInfo("const v = <><a /></>;");
        expect(() => descendant.removeJsxChild(1)).to.throw(errors.InvalidOperationError);
      }
      {
        const { descendant } = getInfo("const v = <><div><span /></div></>;");
        const div = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false })[0] as JsxElement;
        const grandchild = div.getJsxChildren({ includeTriviaWhiteSpaces: false })[0];
        expect(() => descendant.removeJsxChild(grandchild)).to.throw(errors.InvalidOperationError);
        expect(grandchild.wasForgotten()).to.be.false;
      }
    });
  });

  describe(nameof<JsxFragment>("getBodyText"), () => {
    function doTest(text: string, expected: string) {
      const { descendant } = getInfo(text);
      expect(descendant.getBodyText()).to.equal(expected);
    }

    it("should get the body text without leading indentation", () => {
      doTest("const v = <></>;", "");
      doTest("const v = <><Inner /></>;", "<Inner />");
      doTest(
        "function f() {\n    return (\n        <>\n            <Inner />\n            <div>\n                hi\n            </div>\n        </>\n    );\n}",
        "<Inner />\n<div>\n    hi\n</div>",
      );
    });
  });

  describe(nameof<JsxFragment>("toJsxElement"), () => {
    function doTest(text: string, tagName: string, expected: string) {
      const { descendant, sourceFile } = getInfo(text);
      const result = descendant.toJsxElement(tagName);
      expect(descendant.wasForgotten()).to.be.true;
      expect(result.wasForgotten()).to.be.false;
      expect(Node.isJsxElement(result)).to.be.true;
      expect(result.getTagName()).to.equal(tagName);
      expect(sourceFile.getFullText()).to.equal(expected);
      return { result, sourceFile };
    }

    it("should convert an empty fragment", () => {
      doTest("const v = <></>;", "div", "const v = <div></div>;");
    });

    it("should convert with simple, member, and namespaced tag names", () => {
      doTest("const v = <><span>hello</span></>;", "section", "const v = <section><span>hello</span></section>;");
      doTest("const v = <><a /></>;", "Foo.Bar", "const v = <Foo.Bar><a /></Foo.Bar>;");
      doTest("const v = <><path /></>;", "svg:g", "const v = <svg:g><path /></svg:g>;");
    });

    it("should preserve multiline indentation and comments and forget old children", () => {
      const { descendant, sourceFile } = getInfo(
        "function f() {\n    return (\n        <>\n            {/* comment */}\n            <span>hello</span>\n        </>\n    );\n}",
      );
      const opening = descendant.getOpeningFragment();
      const closing = descendant.getClosingFragment();
      const span = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false })[1];

      const element = descendant.toJsxElement("section");

      expect(descendant.wasForgotten()).to.be.true;
      expect(opening.wasForgotten()).to.be.true;
      expect(closing.wasForgotten()).to.be.true;
      expect(span.wasForgotten()).to.be.true;
      expect(element.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(
        "function f() {\n    return (\n        <section>\n            {/* comment */}\n            <span>hello</span>\n        </section>\n    );\n}",
      );
    });

    it("should keep siblings valid and round-trip with toJsxFragment", () => {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<JsxElement>(
        "const v = <div>\n    <a />\n    <><span>x</span></>\n    <b />\n</div>;",
        SyntaxKind.JsxElement,
        { isJsx: true },
      );
      const [a, fragment, b] = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false });
      const element = (fragment as JsxFragment).toJsxElement("section");
      expect(fragment.wasForgotten()).to.be.true;
      expect(a.wasForgotten()).to.be.false;
      expect(b.wasForgotten()).to.be.false;
      expect(descendant.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal("const v = <div>\n    <a />\n    <section><span>x</span></section>\n    <b />\n</div>;");

      const roundTripped = element.toJsxFragment();
      expect(element.wasForgotten()).to.be.true;
      expect(roundTripped.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal("const v = <div>\n    <a />\n    <><span>x</span></>\n    <b />\n</div>;");
    });

    it("should throw for empty or whitespace tag names without mutating", () => {
      const { descendant, sourceFile } = getInfo("const v = <><a /></>;");
      expect(() => descendant.toJsxElement("")).to.throw(errors.ArgumentError);
      expect(() => descendant.toJsxElement("   ")).to.throw(errors.ArgumentError);
      expect(descendant.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal("const v = <><a /></>;");
    });
  });

  describe(nameof<JsxFragment>("setBodyText"), () => {
    it("should set body text from string and writer", () => {
      {
        const { descendant, sourceFile } = getInfo("const v = <></>;");
        descendant.setBodyText("<a />");
        expect(sourceFile.getFullText()).to.equal("const v = <>\n    <a />\n</>;");
      }
      {
        const { descendant, sourceFile } = getInfo("const v = (\n    <>\n    </>);");
        descendant.setBodyText(writer => writer.write("<a />\n<b />"));
        expect(sourceFile.getFullText()).to.equal("const v = (\n    <>\n        <a />\n        <b />\n    </>);");
      }
      {
        const { descendant, sourceFile } = getInfo("function f() {\n    return (\n        <></>\n    );\n}");
        descendant.setBodyText("Price: `10");
        expect(sourceFile.getFullText()).to.equal("function f() {\n    return (\n        <>\n            Price: `10\n        </>\n    );\n}");
      }
    });
  });

  describe(nameof<JsxFragment>("setBodyTextInline"), () => {
    it("should set body text inline", () => {
      const { descendant, sourceFile } = getInfo("const v = <><old /></>;");
      descendant.setBodyTextInline("<a />");
      expect(sourceFile.getFullText()).to.equal("const v = <><a /></>;");
    });
  });

  describe(nameof<JsxFragment>("set"), () => {
    function doTest(text: string, structure: Partial<JsxFragmentStructure>, expected: string) {
      const { descendant, sourceFile } = getInfo(text);
      descendant.set(structure);
      expect(sourceFile.getFullText()).to.equal(expected);
    }

    it("should not change when empty", () => {
      const code = "const v = <><a /></>;";
      doTest(code, {}, code);
    });

    it("should set when all properties provided", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<JsxFragmentStructure>> = {
        children: undefined,
        bodyText: "<newElement />",
      };
      doTest("const v = <><old /></>;", structure, "const v = <>\n    <newElement />\n</>;");
    });

    it("should set children and respect precedence over bodyText", () => {
      doTest(
        "const v = <><old /></>;",
        {
          children: [
            { kind: StructureKind.JsxSelfClosingElement, name: "a" },
            { name: "b", bodyText: "hi" },
          ],
          bodyText: "<ignored />",
        },
        "const v = <>\n    <a />\n    <b>\n        hi\n    </b>\n</>;",
      );
      doTest("const v = <><old /></>;", { children: [], bodyText: "<ignored />" }, "const v = <></>;");
      doTest("const v = <><old /></>;", { children: undefined }, "const v = <></>;");
      doTest("const v = <><old /></>;", { bodyText: undefined }, "const v = <></>;");
      doTest("const v = <><old /></>;", { bodyText: "" }, "const v = <></>;");
      doTest("const v = <><old /></>;", { bodyText: () => {} }, "const v = <></>;");
    });

    it("should stay empty when round-tripping getStructure on an empty fragment", () => {
      const { descendant, sourceFile } = getInfo("const v = <></>;");
      descendant.set(descendant.getStructure());
      expect(sourceFile.getFullText()).to.equal("const v = <></>;");
    });

    it("should preserve indentation when setting children", () => {
      doTest(
        "function f() {\n    return (\n        <><old /></>\n    );\n}",
        { children: [{ kind: StructureKind.JsxSelfClosingElement, name: "Item" }] },
        "function f() {\n    return (\n        <>\n            <Item />\n        </>\n    );\n}",
      );
      doTest(
        "function f() {\n    return (\n        <><old /></>\n    );\n}",
        {
          children: [
            "src/*",
            { kind: StructureKind.JsxSelfClosingElement, name: "br" },
            "Press ` to toggle",
          ],
        },
        "function f() {\n    return (\n        <>\n            src/*\n            <br />\n            Press ` to toggle\n        </>\n    );\n}",
      );
    });
  });

  describe(nameof<JsxFragment>("getStructure"), () => {
    function doTest(text: string, expectedStructure: OptionalTrivia<MakeRequired<JsxFragmentStructure>>) {
      const { descendant } = getInfo(text);
      expect(Node.hasStructure(descendant)).to.be.true;
      const structure = descendant.getStructure();
      delete expectedStructure.children;
      expect(structure).to.deep.equal(expectedStructure);
    }

    it("should get when empty", () => {
      doTest("const v = <></>;", {
        kind: StructureKind.JsxFragment,
        children: undefined,
        bodyText: "",
      });
    });

    it("should get when has children on a single line", () => {
      doTest("const v = <><Inner /></>;", {
        kind: StructureKind.JsxFragment,
        children: undefined,
        bodyText: "<Inner />",
      });
    });

    it("should get when has children on multiple lines", () => {
      const code = `
const v = <>
    <Inner />
    <div></div>
</>`;
      doTest(code, {
        kind: StructureKind.JsxFragment,
        children: undefined,
        bodyText: "<Inner />\n<div></div>",
      });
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
