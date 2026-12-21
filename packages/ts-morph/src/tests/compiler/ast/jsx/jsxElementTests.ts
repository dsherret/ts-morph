import { errors, nameof, NewLineKind, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { JsxElement, JsxFragment, Node } from "../../../../compiler";
import { IndentationText } from "../../../../options";
import { JsxAttributeStructure, JsxChildStructure, JsxElementStructure, StructureKind } from "../../../../structures";
import { MakeRequired } from "../../../../typings";
import { getInfoFromTextWithDescendant, OptionalKindAndTrivia, OptionalTrivia } from "../../testHelpers";

function getInfo(text: string) {
  return getInfoFromTextWithDescendant<JsxElement>(text, SyntaxKind.JsxElement, { isJsx: true });
}

describe("JsxElement", () => {
  describe(nameof<JsxElement>("getTagName"), () => {
    function doTest(text: string, expected: string) {
      const { descendant } = getInfo(text);
      expect(descendant.getTagName()).to.equal(expected);
    }

    it("should get the tag name", () => {
      doTest("var t = (<jsx></jsx>);", "jsx");
      doTest("var t = (<Foo.Bar></Foo.Bar>);", "Foo.Bar");
      doTest("var t = (<svg:g></svg:g>);", "svg:g");
      doTest("var t = (<this></this>);", "this");
    });
  });

  describe(nameof<JsxElement>("setTagName"), () => {
    function doTest(text: string, newName: string, expected: string) {
      const { descendant, sourceFile } = getInfo(text);
      const result = descendant.setTagName(newName);
      expect(result).to.equal(descendant);
      expect(descendant.wasForgotten()).to.be.false;
      expect(descendant.getTagName()).to.equal(newName);
      expect(sourceFile.getFullText()).to.equal(expected);
    }

    it("should update both opening and closing tag names", () => {
      doTest("const v = <div>hello</div>;", "section", "const v = <section>hello</section>;");
      doTest("const v = <div>hello</div>;", "Foo.Bar", "const v = <Foo.Bar>hello</Foo.Bar>;");
      doTest("const v = <Foo.Bar>hello</Foo.Bar>;", "div", "const v = <div>hello</div>;");
      doTest("const v = <div>hello</div>;", "svg:g", "const v = <svg:g>hello</svg:g>;");
      doTest("const v = <Select<string> a={1}><span>x</span></Select>;", "ns.Dropdown", "const v = <ns.Dropdown<string> a={1}><span>x</span></ns.Dropdown>;");
    });

    it("should handle nested same-tag elements and keep attributes, type arguments, and children valid", () => {
      {
        const { sourceFile } = getInfo("const v = <div><div>hello</div></div>;");
        const [outer, inner] = sourceFile.getDescendantsOfKind(SyntaxKind.JsxElement);
        const text = inner.getJsxChildren({ includeTriviaWhiteSpaces: false })[0];
        inner.setTagName("span");
        expect(outer.wasForgotten()).to.be.false;
        expect(inner.wasForgotten()).to.be.false;
        expect(text.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("const v = <div><span>hello</span></div>;");
      }
      {
        const { sourceFile } = getInfo("const v = <div><div>hello</div></div>;");
        const [outer, inner] = sourceFile.getDescendantsOfKind(SyntaxKind.JsxElement);
        outer.setTagName("section");
        expect(outer.wasForgotten()).to.be.false;
        expect(inner.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("const v = <section><div>hello</div></section>;");
      }
      {
        const { descendant, sourceFile } = getInfo("const v = <Select<string> a={1}><span>x</span></Select>;");
        const opening = descendant.getOpeningElement();
        const closing = descendant.getClosingElement();
        const openTag = opening.getTagNameNode();
        const closeTag = closing.getTagNameNode();
        const attr = opening.getAttributeOrThrow("a");
        const typeArg = opening.getTypeArguments()[0];
        const child = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false })[0];

        descendant.setTagName("Foo.Bar");

        expect(openTag.wasForgotten()).to.be.true;
        expect(closeTag.wasForgotten()).to.be.true;
        expect(opening.wasForgotten()).to.be.false;
        expect(closing.wasForgotten()).to.be.false;
        expect(attr.wasForgotten()).to.be.false;
        expect(typeArg.wasForgotten()).to.be.false;
        expect(child.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("const v = <Foo.Bar<string> a={1}><span>x</span></Foo.Bar>;");
      }
    });

    it("should handle same-kind replacements with wrapped tag-name nodes, descendants, and parsed tokens", () => {
      {
        const { descendant, sourceFile } = getInfo("const v = <div><span>x</span></div>;");
        const opening = descendant.getOpeningElement();
        opening.getChildren(); // parse tokens before manipulation
        const openTag = opening.getTagNameNode();
        const closeTag = descendant.getClosingElement().getTagNameNode();
        const child = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false })[0];

        descendant.setTagName("section");

        expect(openTag.wasForgotten()).to.be.false;
        expect(closeTag.wasForgotten()).to.be.false;
        expect(openTag.getText()).to.equal("section");
        expect(closeTag.getText()).to.equal("section");
        expect(child.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("const v = <section><span>x</span></section>;");
      }
      {
        const { descendant, sourceFile } = getInfo("const v = <Foo.Bar>hi</Foo.Bar>;");
        const openTag = descendant.getOpeningElement().getTagNameNode();
        const openTagDescendant = openTag.getFirstDescendantByKindOrThrow(SyntaxKind.Identifier);

        descendant.setTagName("Baz.Qux");

        expect(openTag.wasForgotten()).to.be.false;
        expect(openTag.getText()).to.equal("Baz.Qux");
        expect(openTagDescendant.wasForgotten()).to.be.true;
        expect(sourceFile.getFullText()).to.equal("const v = <Baz.Qux>hi</Baz.Qux>;");
      }
      {
        const { descendant, sourceFile } = getInfo("const v = <svg:g><path /></svg:g>;");
        const openTag = descendant.getOpeningElement().getTagNameNode();
        const openNs = openTag.getFirstDescendantByKindOrThrow(SyntaxKind.Identifier);

        descendant.setTagName("svg:path");

        expect(openTag.wasForgotten()).to.be.false;
        expect(openTag.getText()).to.equal("svg:path");
        expect(openNs.wasForgotten()).to.be.true;
        expect(sourceFile.getFullText()).to.equal("const v = <svg:path><path /></svg:path>;");
      }
    });

    it("should throw for empty or whitespace tag names", () => {
      const { descendant, sourceFile } = getInfo("const v = <div>hello</div>;");
      expect(() => descendant.setTagName("")).to.throw(errors.ArgumentError);
      expect(() => descendant.setTagName("   ")).to.throw(errors.ArgumentError);
      expect(sourceFile.getFullText()).to.equal("const v = <div>hello</div>;");
    });
  });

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
    function doTest(text: string, expected: string[], options?: { includeTriviaWhiteSpaces?: boolean }) {
      const { descendant } = getInfo(text);
      expect(descendant.getJsxChildren(options).map(c => c.getText())).to.deep.equal(expected);
    }

    it("should get the children including trivia whitespace by default", () => {
      doTest(`var t = (<jsx>\n    <Child1 />\n    <Child2 />\n</jsx>);`, ["", "<Child1 />", "", "<Child2 />", ""]);
      doTest(`var t = (<jsx>\n    <Child1 />\n    <Child2 />\n</jsx>);`, ["", "<Child1 />", "", "<Child2 />", ""], { includeTriviaWhiteSpaces: true });
    });

    it("should filter trivia-only whitespace when includeTriviaWhiteSpaces is false", () => {
      doTest(`var t = (<jsx>\n    <Child1 />\n    <Child2 />\n</jsx>);`, ["<Child1 />", "<Child2 />"], { includeTriviaWhiteSpaces: false });
      doTest(`var t = (<jsx>\n    hello\n    <Child1 />\n    {value}\n</jsx>);`, ["hello\n    ", "<Child1 />", "{value}"], {
        includeTriviaWhiteSpaces: false,
      });
    });

    it("should keep significant single-line whitespace JsxText when includeTriviaWhiteSpaces is false", () => {
      const { descendant } = getInfo(`var t = (<jsx><a /> <b /></jsx>);`);
      const children = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false });
      expect(children.length).to.equal(3);
      expect(children.map(c => c.getKind())).to.deep.equal([
        SyntaxKind.JsxSelfClosingElement,
        SyntaxKind.JsxText,
        SyntaxKind.JsxSelfClosingElement,
      ]);
    });
  });

  describe(nameof<JsxElement>("insertJsxChildren"), () => {
    function doTest(
      text: string,
      index: number,
      children: ReadonlyArray<JsxChildStructure>,
      expected: string,
      options?: { useNewLines?: boolean; expectedReturnedCount?: number; newLineKind?: NewLineKind; indentationText?: IndentationText },
    ) {
      const { descendant, sourceFile, project } = getInfo(text);
      if (options?.newLineKind != null)
        project.manipulationSettings.set({ newLineKind: options.newLineKind });
      if (options?.indentationText != null)
        project.manipulationSettings.set({ indentationText: options.indentationText });
      const returned = descendant.insertJsxChildren(index, children, options?.useNewLines == null ? undefined : { useNewLines: options.useNewLines });
      expect(sourceFile.getFullText()).to.equal(expected);
      if (options?.expectedReturnedCount != null)
        expect(returned.length).to.equal(options.expectedReturnedCount);
      return { descendant, sourceFile, returned };
    }

    it("should do nothing when inserting empty array or empty strings", () => {
      doTest("const v = <div></div>;", 0, [], "const v = <div></div>;", { expectedReturnedCount: 0 });
      doTest("const v = <div></div>;", 0, ["", () => {}], "const v = <div></div>;", { expectedReturnedCount: 0 });
      doTest("const v = <div><a /></div>;", 0, [""], "const v = <div><a /></div>;", { expectedReturnedCount: 0 });
    });

    it("should insert into an empty element with newlines by default", () => {
      const { returned } = doTest(
        "const v = <div></div>;",
        0,
        [{ kind: StructureKind.JsxSelfClosingElement, name: "span" }],
        "const v = <div>\n    <span />\n</div>;",
        { expectedReturnedCount: 1 },
      );
      expect(returned[0].getText()).to.equal("<span />");

      doTest(
        "const v = <div>\n</div>;",
        0,
        [{ kind: StructureKind.JsxSelfClosingElement, name: "span" }],
        "const v = <div>\n    <span />\n</div>;",
        { expectedReturnedCount: 1 },
      );

      doTest(
        "function f() {\n    return (\n        <div></div>\n    );\n}",
        0,
        [{ kind: StructureKind.JsxSelfClosingElement, name: "a" }, { kind: StructureKind.JsxSelfClosingElement, name: "b" }],
        "function f() {\n    return (\n        <div>\n            <a />\n            <b />\n        </div>\n    );\n}",
        { expectedReturnedCount: 2 },
      );
    });

    it("should insert into an empty element inline when useNewLines is false", () => {
      const { returned } = doTest(
        "const v = <div></div>;",
        0,
        [{ kind: StructureKind.JsxSelfClosingElement, name: "span" }],
        "const v = <div><span /></div>;",
        { useNewLines: false, expectedReturnedCount: 1 },
      );
      expect(returned[0].getText()).to.equal("<span />");

      doTest(
        "const v = <div>\n</div>;",
        0,
        ["<a />", "<b />"],
        "const v = <div><a /><b /></div>;",
        { useNewLines: false, expectedReturnedCount: 2 },
      );
    });

    it("should insert at start, middle, and end of a multi-line element while keeping siblings valid", () => {
      {
        const { descendant, sourceFile } = getInfo("const v = <div>\n    <a />\n    <b />\n</div>;");
        const [a, b] = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false });
        const inserted = descendant.insertJsxChildren(0, [{ kind: StructureKind.JsxSelfClosingElement, name: "start" }]);
        expect(inserted.map(n => n.getText())).to.deep.equal(["<start />"]);
        expect(a.wasForgotten()).to.be.false;
        expect(b.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("const v = <div>\n    <start />\n    <a />\n    <b />\n</div>;");
      }
      {
        const { descendant, sourceFile } = getInfo("const v = <div>\n    <a />\n    <b />\n</div>;");
        const [a, b] = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false });
        const inserted = descendant.insertJsxChildren(1, [
          { name: "mid", bodyText: "text" },
          { kind: StructureKind.JsxFragment, children: [{ kind: StructureKind.JsxSelfClosingElement, name: "c" }] },
        ]);
        expect(inserted.map(n => n.getKind())).to.deep.equal([SyntaxKind.JsxElement, SyntaxKind.JsxFragment]);
        expect(a.wasForgotten()).to.be.false;
        expect(b.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal([
          "const v = <div>",
          "    <a />",
          "    <mid>",
          "        text",
          "    </mid>",
          "    <>",
          "        <c />",
          "    </>",
          "    <b />",
          "</div>;",
        ].join("\n"));
      }
      {
        const { descendant, sourceFile } = getInfo("const v = <div>\n    <a />\n    <b />\n</div>;");
        const [a, b] = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false });
        const inserted = descendant.insertJsxChildren(2, [writer => writer.writeLine("<end />")]);
        expect(inserted.map(n => n.getText())).to.deep.equal(["<end />"]);
        expect(a.wasForgotten()).to.be.false;
        expect(b.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("const v = <div>\n    <a />\n    <b />\n    <end />\n</div>;");
      }
    });

    it("should treat a multi-line opening tag with single-line children as single-line", () => {
      doTest(
        "const v = <div\n    a=\"1\"\n><a /></div>;",
        1,
        [{ kind: StructureKind.JsxSelfClosingElement, name: "b" }],
        "const v = <div\n    a=\"1\"\n><a /><b /></div>;",
        { expectedReturnedCount: 1 },
      );
    });

    it("should insert inline at start, middle, and end of a single-line element", () => {
      doTest("const v = <div><a /><b /></div>;", 0, ["<x />"], "const v = <div><x /><a /><b /></div>;", { expectedReturnedCount: 1 });
      doTest("const v = <div><a /><b /></div>;", 1, ["<x />"], "const v = <div><a /><x /><b /></div>;", { expectedReturnedCount: 1 });
      doTest("const v = <div><a /><b /></div>;", 2, ["<x />"], "const v = <div><a /><b /><x /></div>;", { expectedReturnedCount: 1 });
    });

    it("should respect explicit useNewLines override on single-line and multi-line elements", () => {
      doTest(
        "const v = <div><a /><b /></div>;",
        1,
        ["<x />"],
        "const v = <div><a />\n    <x />\n    <b /></div>;",
        { useNewLines: true, expectedReturnedCount: 1 },
      );
      doTest(
        "const v = <div><a /></div>;",
        0,
        ["<x />"],
        "const v = <div>\n    <x />\n    <a /></div>;",
        { useNewLines: true, expectedReturnedCount: 1 },
      );
      doTest(
        "const v = <div><a /></div>;",
        1,
        ["<x />"],
        "const v = <div><a />\n    <x />\n</div>;",
        { useNewLines: true, expectedReturnedCount: 1 },
      );
      doTest(
        "const v = <div>\n    <a />\n</div>;",
        1,
        ["<x />"],
        "const v = <div>\n    <a /><x />\n</div>;",
        { useNewLines: false, expectedReturnedCount: 1 },
      );
      doTest(
        "const v = <div>\n    <a />\n</div>;",
        0,
        ["<x />"],
        "const v = <div>\n    <x /><a />\n</div>;",
        { useNewLines: false, expectedReturnedCount: 1 },
      );
    });

    it("should handle JsxText with trailing newlines/indentation cleanly in multi-line mode", () => {
      {
        const { descendant, sourceFile } = getInfo("const v = <div>\n    hello\n    <span />\n</div>;");
        const span = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false })[1];
        const inserted = descendant.insertJsxChildren(1, [{ kind: StructureKind.JsxSelfClosingElement, name: "b" }]);
        expect(inserted.map(n => n.getText())).to.deep.equal(["<b />"]);
        expect(span.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("const v = <div>\n    hello\n    <b />\n    <span />\n</div>;");
      }
      {
        const { returned } = doTest(
          "const v = <div>\n    hello\n</div>;",
          1,
          [{ kind: StructureKind.JsxSelfClosingElement, name: "b" }],
          "const v = <div>\n    hello\n    <b />\n</div>;",
          { expectedReturnedCount: 1 },
        );
        expect(returned[0].getText()).to.equal("<b />");
      }
      {
        const { returned } = doTest(
          "const v = <div>\n    hello\n</div>;",
          0,
          [{ kind: StructureKind.JsxSelfClosingElement, name: "a" }],
          "const v = <div>\n    <a />\n    hello\n</div>;",
          { expectedReturnedCount: 1 },
        );
        expect(returned[0].getText()).to.equal("<a />");
      }
    });

    it("should not return pre-existing adjacent JsxText when inserted content has leading or trailing whitespace or trivia", () => {
      {
        const { returned } = doTest(
          "const v = <div>\n    hello\n</div>;",
          1,
          [{ kind: StructureKind.JsxSelfClosingElement, name: "span", leadingTrivia: "\n" }],
          "const v = <div>\n    hello\n\n    <span />\n</div>;",
          { expectedReturnedCount: 1 },
        );
        expect(returned.map(n => n.getText())).to.deep.equal(["<span />"]);
      }
      {
        const { returned } = doTest(
          "const v = <div>\n    hello\n</div>;",
          1,
          ["  <span />"],
          "const v = <div>\n    hello\n      <span />\n</div>;",
          { expectedReturnedCount: 1 },
        );
        expect(returned.map(n => n.getText())).to.deep.equal(["<span />"]);
      }
      {
        const { returned } = doTest(
          "const v = <div>\n    hello\n</div>;",
          1,
          [writer => {
            writer.newLine();
            writer.write("<span />");
          }],
          "const v = <div>\n    hello\n\n    <span />\n</div>;",
          { expectedReturnedCount: 1 },
        );
        expect(returned.map(n => n.getText())).to.deep.equal(["<span />"]);
      }
      {
        const { returned } = doTest(
          "const v = <div>\n    hello\n</div>;",
          0,
          [{ kind: StructureKind.JsxSelfClosingElement, name: "a", trailingTrivia: " " }],
          "const v = <div>\n    <a /> \n    hello\n</div>;",
          { expectedReturnedCount: 1 },
        );
        expect(returned.map(n => n.getText())).to.deep.equal(["<a />"]);
      }
      {
        const { returned } = doTest(
          "const v = <div>\n    hello\n</div>;",
          0,
          ["<a />\n\n"],
          "const v = <div>\n    <a />\n\n    hello\n</div>;",
          { expectedReturnedCount: 1 },
        );
        expect(returned.map(n => n.getText())).to.deep.equal(["<a />"]);
      }
      {
        const { returned } = doTest(
          "const v = <div>\n    hello\n</div>;",
          0,
          [writer => writer.writeLine("<a />").blankLine()],
          "const v = <div>\n    <a />\n\n    hello\n</div>;",
          { expectedReturnedCount: 1 },
        );
        expect(returned.map(n => n.getText())).to.deep.equal(["<a />"]);
      }
      {
        const { returned } = doTest(
          "const v = <div>hello</div>;",
          1,
          ["  <span />"],
          "const v = <div>hello  <span /></div>;",
          { expectedReturnedCount: 1 },
        );
        expect(returned.map(n => n.getText())).to.deep.equal(["<span />"]);
      }
      {
        const { returned } = doTest(
          "const v = <div>hello</div>;",
          0,
          ["<span />  "],
          "const v = <div><span />  hello</div>;",
          { expectedReturnedCount: 1 },
        );
        expect(returned.map(n => n.getText())).to.deep.equal(["<span />"]);
      }
    });

    it("should handle whitespace-only inputs cleanly without emitting trailing spaces on blank lines", () => {
      // horizontal-only spaces on empty or single-line containers are preserved inline
      {
        const { returned } = doTest("const v = <div></div>;", 0, ["   "], "const v = <div>   </div>;", { expectedReturnedCount: 1 });
        expect(Node.isJsxText(returned[0])).to.be.true;
      }
      {
        const { returned } = doTest("const v = <div>\n</div>;", 0, [" "], "const v = <div> </div>;", { expectedReturnedCount: 1 });
        expect(Node.isJsxText(returned[0])).to.be.true;
      }
      {
        const { returned } = doTest("const v = <div><span>a</span></div>;", 1, [" "], "const v = <div><span>a</span> </div>;", { expectedReturnedCount: 1 });
        expect(Node.isJsxText(returned[0])).to.be.true;
      }
      {
        const { returned } = doTest(
          "const v = <div><a /></div>;",
          1,
          [" ", "<b />"],
          "const v = <div><a /> <b /></div>;",
          { expectedReturnedCount: 2 },
        );
        expect(returned.map(n => n.getKind())).to.deep.equal([SyntaxKind.JsxText, SyntaxKind.JsxSelfClosingElement]);
      }
      {
        const { returned } = doTest(
          "const v = <div>\n    <a /><b />\n</div>;",
          1,
          [" "],
          "const v = <div>\n    <a /> <b />\n</div>;",
          { useNewLines: false, expectedReturnedCount: 1 },
        );
        expect(Node.isJsxText(returned[0])).to.be.true;
      }

      // trivia-only inputs and whitespace-only items in multi-line mode do not emit trailing spaces or mutate needlessly
      doTest("const v = <div></div>;", 0, ["\n"], "const v = <div></div>;", { expectedReturnedCount: 0 });
      doTest("const v = <div></div>;", 0, ["   "], "const v = <div></div>;", { useNewLines: true, expectedReturnedCount: 0 });
      doTest("const v = <div>\n    <a />\n</div>;", 1, ["   "], "const v = <div>\n    <a />\n</div>;", { expectedReturnedCount: 0 });
      doTest("const v = <div>\n    <a />\n</div>;", 1, ["   "], "const v = <div>\n    <a />\n</div>;", { useNewLines: false, expectedReturnedCount: 0 });
      doTest(
        "const v = <div></div>;",
        0,
        ["<a />", "   ", "\n", "<b />"],
        "const v = <div>\n    <a />\n    <b />\n</div>;",
        { expectedReturnedCount: 2 },
      );
    });

    it("should respect tab indentation", () => {
      doTest(
        "function f() {\n\treturn (\n\t\t<div>\n\t\t\t<a />\n\t\t</div>\n\t);\n}",
        1,
        [{ name: "b", bodyText: "hi" }],
        "function f() {\n\treturn (\n\t\t<div>\n\t\t\t<a />\n\t\t\t<b>\n\t\t\t\thi\n\t\t\t</b>\n\t\t</div>\n\t);\n}",
        { indentationText: IndentationText.Tab, expectedReturnedCount: 1 },
      );
    });

    it("should not leak comment or string state across sibling children", () => {
      doTest(
        "function f() {\n    return (\n        <div></div>\n    );\n}",
        0,
        [
          "src/*",
          { kind: StructureKind.JsxSelfClosingElement, name: "br" },
          "Press ` to toggle",
          "Don't use C:\\",
          "<span />",
        ],
        [
          "function f() {",
          "    return (",
          "        <div>",
          "            src/*",
          "            <br />",
          "            Press ` to toggle",
          "            Don't use C:\\",
          "            <span />",
          "        </div>",
          "    );",
          "}",
        ].join("\n"),
      );
    });

    it("should handle 2-space indented TSX files under default 4-space settings without stray spaces", () => {
      // level 0.5 inline
      {
        const { descendant, sourceFile } = getInfo("function App() {\n  return <div><a /></div>;\n}");
        const added = descendant.addJsxChild("<b />");
        expect(added.getText()).to.equal("<b />");
        expect(descendant.getJsxChildren({ includeTriviaWhiteSpaces: false }).map(c => c.getText())).to.deep.equal(["<a />", "<b />"]);
        expect(sourceFile.getFullText()).to.equal("function App() {\n  return <div><a /><b /></div>;\n}");
      }
      // level 1.5 inline
      {
        const { descendant, sourceFile } = getInfo("function App() {\n  return (\n    <div><a /></div>\n  );\n}");
        const inserted = descendant.insertJsxChild(0, "<x />");
        const added = descendant.addJsxChild("<b />");
        expect(inserted.getText()).to.equal("<x />");
        expect(added.getText()).to.equal("<b />");
        expect(descendant.getJsxChildren({ includeTriviaWhiteSpaces: false }).map(c => c.getText())).to.deep.equal(["<x />", "<a />", "<b />"]);
        expect(sourceFile.getFullText()).to.equal("function App() {\n  return (\n    <div><x /><a /><b /></div>\n  );\n}");
      }
      // level 1.5 empty and multi-line (childIndentLevel = 2.5 -> 10 spaces, parentIndentLevel = 1.5 -> 6 spaces)
      {
        const { descendant, sourceFile } = getInfo("function App() {\n  return (\n    <div></div>\n  );\n}");
        const added = descendant.addJsxChild("<a />");
        expect(added.getText()).to.equal("<a />");
        expect(sourceFile.getFullText()).to.equal("function App() {\n  return (\n    <div>\n          <a />\n      </div>\n  );\n}");
      }
      {
        const { descendant, sourceFile } = getInfo("function App() {\n  return (\n    <div>\n      hello\n    </div>\n  );\n}");
        const added = descendant.addJsxChild("<b />");
        expect(added.getText()).to.equal("<b />");
        expect(sourceFile.getFullText()).to.equal("function App() {\n  return (\n    <div>\n      hello\n          <b />\n    </div>\n  );\n}");
      }
      // queued child indentation for multi-line structure inserted inline
      {
        const { descendant, sourceFile } = getInfo("function App() {\n    return <div><a /></div>;\n}");
        const added = descendant.addJsxChild({ name: "section", children: ["hi"] });
        expect(added.getKind()).to.equal(SyntaxKind.JsxElement);
        expect(sourceFile.getFullText()).to.equal("function App() {\n    return <div><a /><section>\n            hi\n        </section></div>;\n}");
      }
      // inline structure with multiline attributes (hangingIndent) on 4-space and fractional 2-space indentation
      {
        const { descendant, sourceFile } = getInfo("function App() {\n    return <div><a /></div>;\n}");
        descendant.addJsxChild({
          kind: StructureKind.JsxSelfClosingElement,
          name: "Input",
          attributes: [{ name: "a", initializer: `"1"`, leadingTrivia: "// attr\n" }],
        });
        expect(sourceFile.getFullText()).to.equal(
          "function App() {\n    return <div><a /><Input // attr\n            a=\"1\" /></div>;\n}",
        );
      }
      {
        const { descendant, sourceFile } = getInfo("function App() {\n  return (\n    <div><a /></div>\n  );\n}");
        descendant.addJsxChild({
          kind: StructureKind.JsxSelfClosingElement,
          name: "Input",
          attributes: [{ name: "a", initializer: `"1"`, leadingTrivia: "// attr\n" }],
        });
        expect(sourceFile.getFullText()).to.equal(
          "function App() {\n  return (\n    <div><a /><Input // attr\n              a=\"1\" /></div>\n  );\n}",
        );
      }
      // multi-item inline insert where an earlier item ends with a newline
      {
        const { descendant, sourceFile } = getInfo("function App() {\n    return <div></div>;\n}");
        const inserted = descendant.insertJsxChildren(0, [w => w.writeLine("<a />"), "<b />", { kind: StructureKind.JsxSelfClosingElement, name: "c" }], {
          useNewLines: false,
        });
        expect(inserted.map(c => c.getText())).to.deep.equal(["<a />", "<b />", "<c />"]);
        expect(sourceFile.getFullText()).to.equal("function App() {\n    return <div><a />\n        <b /><c /></div>;\n}");
      }
      {
        const { descendant, sourceFile } = getInfo("function App() {\n    return <div></div>;\n}");
        const inserted = descendant.insertJsxChildren(0, [w => w.writeLine("<a />"), { kind: StructureKind.JsxSelfClosingElement, name: "b" }], {
          useNewLines: false,
        });
        expect(inserted.map(c => c.getText())).to.deep.equal(["<a />", "<b />"]);
        expect(sourceFile.getFullText()).to.equal("function App() {\n    return <div><a />\n        <b /></div>;\n}");
      }
    });

    it("should preserve trailing horizontal space when inserting inline after JsxText", () => {
      const { returned } = doTest(
        "const v = <div>hello <span /></div>;",
        1,
        ["<b>world</b>"],
        "const v = <div>hello <b>world</b><span /></div>;",
        { expectedReturnedCount: 1 },
      );
      expect(returned[0].getText()).to.equal("<b>world</b>");
    });

    it("should return all nodes when inserting a multi-node string", () => {
      const { returned } = doTest(
        "const v = <div><a /></div>;",
        1,
        ["<b /><c />"],
        "const v = <div><a /><b /><c /></div>;",
        { expectedReturnedCount: 2 },
      );
      expect(returned.map(n => n.getText())).to.deep.equal(["<b />", "<c />"]);
    });

    it("should return the merged JsxText when inserting text adjacent to existing JsxText", () => {
      {
        const { returned } = doTest(
          "const v = <div>hello</div>;",
          1,
          [" world"],
          "const v = <div>hello world</div>;",
          { expectedReturnedCount: 1 },
        );
        expect(Node.isJsxText(returned[0])).to.be.true;
        expect(returned[0].getText()).to.equal("hello world");
      }
      {
        const { returned } = doTest(
          "const v = <div>\n    hello\n</div>;",
          1,
          ["world"],
          "const v = <div>\n    hello\n    world\n</div>;",
          { expectedReturnedCount: 1 },
        );
        expect(Node.isJsxText(returned[0])).to.be.true;
        expect(returned[0].getText()).to.equal("hello\n    world\n");
      }
    });

    it("should preserve hanging indentation on multi-line child attributes inside nested elements", () => {
      doTest(
        "function f() {\n    return (\n        <div>\n            <a />\n        </div>\n    );\n}",
        1,
        [{
          name: "section",
          attributes: [{ name: "id", initializer: `"x"`, leadingTrivia: "// attr\n" }],
          children: [{ kind: StructureKind.JsxSelfClosingElement, name: "p" }],
        }],
        [
          "function f() {",
          "    return (",
          "        <div>",
          "            <a />",
          "            <section // attr",
          `                id="x">`,
          "                <p />",
          "            </section>",
          "        </div>",
          "    );",
          "}",
        ].join("\n"),
        { expectedReturnedCount: 1 },
      );
    });

    it("should handle CRLF line endings", () => {
      doTest(
        "const v = <div>\r\n    hello\r\n    <span />\r\n</div>;",
        1,
        [{ kind: StructureKind.JsxSelfClosingElement, name: "b" }],
        "const v = <div>\r\n    hello\r\n    <b />\r\n    <span />\r\n</div>;",
        { newLineKind: NewLineKind.CarriageReturnLineFeed, expectedReturnedCount: 1 },
      );
      doTest(
        "const v = <div></div>;",
        0,
        [{ kind: StructureKind.JsxSelfClosingElement, name: "a" }],
        "const v = <div>\r\n    <a />\r\n</div>;",
        { newLineKind: NewLineKind.CarriageReturnLineFeed, expectedReturnedCount: 1 },
      );
    });

    it("should handle children on the same line as opening or closing tag in multi-line JSX", () => {
      doTest(
        "const v = <div><a />\n    <b />\n</div>;",
        0,
        ["<x />"],
        "const v = <div>\n    <x />\n    <a />\n    <b />\n</div>;",
        { expectedReturnedCount: 1 },
      );
      doTest(
        "const v = <div>\n    <a />\n    <b /></div>;",
        2,
        ["<x />"],
        "const v = <div>\n    <a />\n    <b />\n    <x />\n</div>;",
        { expectedReturnedCount: 1 },
      );
      doTest(
        "const v = <div>\n    hello\n</div>;",
        0,
        ["<a />"],
        "const v = <div>\n    <a />hello\n</div>;",
        { useNewLines: false, expectedReturnedCount: 1 },
      );
      doTest(
        "const v = <div>\n    hello\n</div>;",
        1,
        ["<a />"],
        "const v = <div>\n    hello<a />\n</div>;",
        { useNewLines: false, expectedReturnedCount: 1 },
      );
    });

    it("should support negative indices and throw for out-of-range indices", () => {
      doTest(
        "const v = <div><a /><b /></div>;",
        -1,
        ["<x />"],
        "const v = <div><a /><x /><b /></div>;",
        { expectedReturnedCount: 1 },
      );

      const { descendant } = getInfo("const v = <div><a /></div>;");
      expect(() => descendant.insertJsxChildren(2, ["<x />"])).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<JsxElement>("insertJsxChild"), () => {
    it("should insert a single child and return it", () => {
      const { descendant, sourceFile } = getInfo("const v = <div>\n    <b />\n</div>;");
      const inserted = descendant.insertJsxChild(0, { kind: StructureKind.JsxSelfClosingElement, name: "a" });
      expect(inserted.getText()).to.equal("<a />");
      expect(sourceFile.getFullText()).to.equal("const v = <div>\n    <a />\n    <b />\n</div>;");
    });

    it("should throw without mutating when the child produces no non-trivia JSX child", () => {
      for (const input of ["", () => {}, "\n", "  \n  "] as JsxChildStructure[]) {
        const code = "const v = <div></div>;";
        const { descendant, sourceFile } = getInfo(code);
        expect(() => descendant.insertJsxChild(0, input)).to.throw(errors.InvalidOperationError);
        expect(sourceFile.getFullText()).to.equal(code);
      }
      {
        const code = "const v = <div>\n    <a />\n</div>;";
        const { descendant, sourceFile } = getInfo(code);
        expect(() => descendant.insertJsxChild(0, "   ")).to.throw(errors.InvalidOperationError);
        expect(() => descendant.insertJsxChild(0, "   ", { useNewLines: false })).to.throw(errors.InvalidOperationError);
        expect(sourceFile.getFullText()).to.equal(code);
      }
    });
  });

  describe(nameof<JsxElement>("addJsxChildren"), () => {
    it("should add children at the end", () => {
      const { descendant, sourceFile } = getInfo("const v = <div>\n    <a />\n</div>;");
      const added = descendant.addJsxChildren([
        { kind: StructureKind.JsxSelfClosingElement, name: "b" },
        { name: "c", bodyText: "hi" },
      ]);
      expect(added.map(c => c.getKind())).to.deep.equal([SyntaxKind.JsxSelfClosingElement, SyntaxKind.JsxElement]);
      expect(sourceFile.getFullText()).to.equal("const v = <div>\n    <a />\n    <b />\n    <c>\n        hi\n    </c>\n</div>;");
    });
  });

  describe(nameof<JsxElement>("addJsxChild"), () => {
    it("should add a single child at the end", () => {
      const { descendant, sourceFile } = getInfo("const v = <div></div>;");
      const added = descendant.addJsxChild("{value}");
      expect(Node.isJsxExpression(added)).to.be.true;
      expect(sourceFile.getFullText()).to.equal("const v = <div>\n    {value}\n</div>;");
    });

    it("should preserve horizontal space on empty or single-line element and throw for trivia-only inputs", () => {
      {
        const { descendant, sourceFile } = getInfo("const v = <div></div>;");
        const added = descendant.addJsxChild(" ");
        expect(Node.isJsxText(added)).to.be.true;
        expect(sourceFile.getFullText()).to.equal("const v = <div> </div>;");
      }
      {
        const { descendant, sourceFile } = getInfo("const v = <div><span>a</span></div>;");
        const added = descendant.addJsxChild(" ");
        expect(Node.isJsxText(added)).to.be.true;
        expect(sourceFile.getFullText()).to.equal("const v = <div><span>a</span> </div>;");
      }
      {
        const code = "const v = <div></div>;";
        const { descendant, sourceFile } = getInfo(code);
        expect(() => descendant.addJsxChild("")).to.throw(errors.InvalidOperationError);
        expect(() => descendant.addJsxChild(() => {})).to.throw(errors.InvalidOperationError);
        expect(() => descendant.addJsxChild("\n")).to.throw(errors.InvalidOperationError);
        expect(() => descendant.addJsxChild("\u2028")).to.throw(errors.InvalidOperationError);
        expect(() => descendant.addJsxChild("\u2029")).to.throw(errors.InvalidOperationError);
        expect(() => descendant.insertJsxChild(0, "\u2028", { useNewLines: false })).to.throw(errors.InvalidOperationError);
        expect(() => descendant.addJsxChild("   ", { useNewLines: true })).to.throw(errors.InvalidOperationError);
        expect(sourceFile.getFullText()).to.equal(code);
      }
      {
        const code = "const v = <div>\n    <span>a</span>\n</div>;";
        const { descendant, sourceFile } = getInfo(code);
        expect(() => descendant.addJsxChild("   ")).to.throw(errors.InvalidOperationError);
        expect(() => descendant.addJsxChild("   ", { useNewLines: true })).to.throw(errors.InvalidOperationError);
        expect(() => descendant.addJsxChild("   ", { useNewLines: false })).to.throw(errors.InvalidOperationError);
        expect(sourceFile.getFullText()).to.equal(code);
      }
    });
  });

  describe(nameof<JsxElement>("removeJsxChild"), () => {
    it("should remove a child by index among non-trivia-whitespace children", () => {
      {
        const { descendant, sourceFile } = getInfo("const v = <div>\n    <a />\n    <b />\n    <c />\n</div>;");
        const [a, b, c] = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false });
        const result = descendant.removeJsxChild(1);
        expect(result).to.equal(descendant);
        expect(b.wasForgotten()).to.be.true;
        expect(a.wasForgotten()).to.be.false;
        expect(c.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("const v = <div>\n    <a />\n    <c />\n</div>;");
      }
      {
        const { descendant, sourceFile } = getInfo("const v = <div>\n    <a />\n    <b />\n</div>;");
        descendant.removeJsxChild(-1);
        expect(sourceFile.getFullText()).to.equal("const v = <div>\n    <a />\n</div>;");
      }
      {
        const { descendant, sourceFile } = getInfo("const v = <div><a /><b /></div>;");
        descendant.removeJsxChild(0).removeJsxChild(0);
        expect(sourceFile.getFullText()).to.equal("const v = <div></div>;");
      }
    });

    it("should remove a child by node", () => {
      const { descendant, sourceFile } = getInfo("const v = <div>\n    hello\n    <span />\n    {value}\n    <><a /></>\n</div>;");
      const [text, span, expr, fragment] = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false });
      descendant.removeJsxChild(text).removeJsxChild(span).removeJsxChild(expr).removeJsxChild(fragment);
      expect(text.wasForgotten()).to.be.true;
      expect(span.wasForgotten()).to.be.true;
      expect(expr.wasForgotten()).to.be.true;
      expect(fragment.wasForgotten()).to.be.true;
      expect(sourceFile.getFullText()).to.equal("const v = <div>\n</div>;");
    });

    it("should remove a whitespace-only JsxText direct child node", () => {
      {
        const { descendant, sourceFile } = getInfo("const v = <div><a /> <b /></div>;");
        const [a, space, b] = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false });
        descendant.removeJsxChild(space);
        expect(space.wasForgotten()).to.be.true;
        expect(a.wasForgotten()).to.be.false;
        expect(b.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("const v = <div><a /><b /></div>;");
      }
      {
        const { descendant, sourceFile } = getInfo("const v = <div>\n    <span />\n</div>;");
        const leadingTriviaText = descendant.getJsxChildren()[0];
        descendant.removeJsxChild(leadingTriviaText);
        expect(leadingTriviaText.wasForgotten()).to.be.true;
        expect(sourceFile.getFullText()).to.equal("const v = <div><span />\n</div>;");
      }
    });

    it("should throw when empty, out of range, forgotten, or not a direct child", () => {
      {
        const { descendant } = getInfo("const v = <div></div>;");
        expect(() => descendant.removeJsxChild(0)).to.throw(errors.InvalidOperationError);
      }
      {
        const { descendant } = getInfo("const v = <div>\n</div>;");
        expect(() => descendant.removeJsxChild(0)).to.throw(errors.InvalidOperationError);
      }
      {
        const { descendant } = getInfo("const v = <div><a /></div>;");
        expect(() => descendant.removeJsxChild(1)).to.throw(errors.InvalidOperationError);
        expect(() => descendant.removeJsxChild(-2)).to.throw(errors.InvalidOperationError);
      }
      {
        const { descendant } = getInfo("const v = <div><section><span /></section></div>;");
        const section = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false })[0] as JsxElement;
        const grandchild = section.getJsxChildren({ includeTriviaWhiteSpaces: false })[0];
        expect(() => descendant.removeJsxChild(grandchild)).to.throw(errors.InvalidOperationError);
        expect(grandchild.wasForgotten()).to.be.false;
      }
      {
        const { descendant } = getInfo("const v = <div><a /></div>;");
        const a = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false })[0];
        a.remove();
        expect(() => descendant.removeJsxChild(a)).to.throw(errors.InvalidOperationError);
      }
    });
  });

  describe(nameof<JsxElement>("toJsxSelfClosingElement"), () => {
    function doTest(text: string, expected: string) {
      const { descendant, sourceFile } = getInfo(text);
      const result = descendant.toJsxSelfClosingElement();
      expect(descendant.wasForgotten()).to.be.true;
      expect(result.wasForgotten()).to.be.false;
      expect(Node.isJsxSelfClosingElement(result)).to.be.true;
      expect(sourceFile.getFullText()).to.equal(expected);
      return { result, sourceFile };
    }

    it("should convert an empty element", () => {
      doTest("const v = <div></div>;", "const v = <div />;");
    });

    it("should convert an element with children and forget old children", () => {
      const { descendant, sourceFile } = getInfo("const v = <div><span>hello</span></div>;");
      const span = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false })[0];
      const selfClosing = descendant.toJsxSelfClosingElement();
      expect(descendant.wasForgotten()).to.be.true;
      expect(span.wasForgotten()).to.be.true;
      expect(selfClosing.getText()).to.equal("<div />");
      expect(sourceFile.getFullText()).to.equal("const v = <div />;");
    });

    it("should preserve tag names, type arguments, attributes, and spread attributes", () => {
      doTest("const v = <Foo.Bar a=\"1\" {...props}>x</Foo.Bar>;", "const v = <Foo.Bar a=\"1\" {...props} />;");
      doTest("const v = <svg:path d=\"M0\"></svg:path>;", "const v = <svg:path d=\"M0\" />;");
      doTest("const v = <this>x</this>;", "const v = <this />;");
      doTest("const v = <this.Comp>x</this.Comp>;", "const v = <this.Comp />;");
      doTest("const v = <Select<string, number> a={1}><span>x</span></Select>;", "const v = <Select<string, number> a={1} />;");
      doTest("const v = <Select<Map<string, number>>></Select>;", "const v = <Select<Map<string, number>> />;");
      doTest("const v = <div onClick={() => {}}>x</div>;", "const v = <div onClick={() => {}} />;");
    });

    it("should convert in expression parent contexts", () => {
      doTest("const f = () => <div>x</div>;", "const f = () => <div />;");
      doTest("function f() { return <div>x</div>; }", "function f() { return <div />; }");
      doTest("const v = ok ? <div>x</div> : <span />;", "const v = ok ? <div /> : <span />;");
      doTest("const v = (<div>x</div>);", "const v = (<div />);");
      doTest("const v = <A b={<div>x</div>} />;", "const v = <A b={<div />} />;");
      doTest("const v = <A b=<div>x</div> />;", "const v = <A b=<div /> />;");
    });

    it("should preserve multiline opening tag formatting and comments", () => {
      doTest("const v = <div\n    a=\"1\"\n></div>;", "const v = <div\n    a=\"1\"\n/>;");
      doTest(
        "function f() {\n    return (\n        <div\n            a=\"1\"\n        >\n            hi\n        </div>\n    );\n}",
        "function f() {\n    return (\n        <div\n            a=\"1\"\n        />\n    );\n}",
      );
      doTest("const v = <div /* comment */ a=\"1\">x</div>;", "const v = <div /* comment */ a=\"1\" />;");
      doTest("const v = <div a=\"1\" /* comment */>x</div>;", "const v = <div a=\"1\" /* comment */ />;");
      doTest("const v = <div a=\"1\" /* comment */ >x</div>;", "const v = <div a=\"1\" /* comment */ />;");
      doTest("const v = <div\n    // comment\n>x</div>;", "const v = <div\n    // comment\n/>;");
    });

    it("should keep sibling nodes valid when converting inside a parent element", () => {
      const { descendant, sourceFile } = getInfo("const v = <div>\n    <a />\n    <span>x</span>\n    <b />\n</div>;");
      const [a, span, b] = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false });
      const selfClosing = (span as JsxElement).toJsxSelfClosingElement();
      expect(span.wasForgotten()).to.be.true;
      expect(a.wasForgotten()).to.be.false;
      expect(b.wasForgotten()).to.be.false;
      expect(descendant.wasForgotten()).to.be.false;
      expect(selfClosing.getText()).to.equal("<span />");
      expect(sourceFile.getFullText()).to.equal("const v = <div>\n    <a />\n    <span />\n    <b />\n</div>;");
    });
  });

  describe(nameof<JsxElement>("toJsxFragment"), () => {
    function doTest(text: string, expected: string) {
      const { descendant, sourceFile } = getInfo(text);
      const result = descendant.toJsxFragment();
      expect(descendant.wasForgotten()).to.be.true;
      expect(result.wasForgotten()).to.be.false;
      expect(Node.isJsxFragment(result)).to.be.true;
      expect(sourceFile.getFullText()).to.equal(expected);
      return { result, sourceFile };
    }

    it("should convert an empty element", () => {
      doTest("const v = <div></div>;", "const v = <></>;");
    });

    it("should remove tag name, type arguments, and attributes while preserving body", () => {
      doTest(`const v = <div className="a" {...props}>hello</div>;`, "const v = <>hello</>;");
      doTest("const v = <Select<string, number> a={1}><span>x</span></Select>;", "const v = <><span>x</span></>;");
      doTest("const v = <Foo.Bar><span>x</span></Foo.Bar>;", "const v = <><span>x</span></>;");
      doTest("const v = <svg:g><path /></svg:g>;", "const v = <><path /></>;");
    });

    it("should preserve multiline body indentation and comments and forget old descendants", () => {
      const { descendant, sourceFile } = getInfo(
        "function f() {\n    return (\n        <div className=\"a\">\n            {/* comment */}\n            <span>hello</span>\n        </div>\n    );\n}",
      );
      const opening = descendant.getOpeningElement();
      const closing = descendant.getClosingElement();
      const span = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false })[1];

      const fragment = descendant.toJsxFragment();

      expect(descendant.wasForgotten()).to.be.true;
      expect(opening.wasForgotten()).to.be.true;
      expect(closing.wasForgotten()).to.be.true;
      expect(span.wasForgotten()).to.be.true;
      expect(fragment.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(
        "function f() {\n    return (\n        <>\n            {/* comment */}\n            <span>hello</span>\n        </>\n    );\n}",
      );
    });

    it("should convert in expression contexts and keep siblings valid", () => {
      doTest("const f = () => <div>x</div>;", "const f = () => <>x</>;");
      doTest("const v = /* lead */ <div>x</div> /* trail */;", "const v = /* lead */ <>x</> /* trail */;");
      doTest("const v = <A b=<div>x</div> />;", "const v = <A b=<>x</> />;");

      const { descendant, sourceFile } = getInfo("const v = <div>\n    <a />\n    <section><span>x</span></section>\n    <b />\n</div>;");
      const [a, section, b] = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false });
      const fragment = (section as JsxElement).toJsxFragment();
      expect(section.wasForgotten()).to.be.true;
      expect(a.wasForgotten()).to.be.false;
      expect(b.wasForgotten()).to.be.false;
      expect(descendant.wasForgotten()).to.be.false;
      expect(fragment.getText()).to.equal("<><span>x</span></>");
      expect(sourceFile.getFullText()).to.equal("const v = <div>\n    <a />\n    <><span>x</span></>\n    <b />\n</div>;");
    });
  });

  describe(nameof<JsxElement>("getBodyText"), () => {
    function doTest(text: string, expected: string) {
      const { descendant } = getInfo(text);
      expect(descendant.getBodyText()).to.equal(expected);
    }

    it("should get the body text without leading indentation", () => {
      doTest("const v = <div></div>;", "");
      doTest("const v = <div>   </div>;", "");
      doTest("const v = <div><Inner /></div>;", "<Inner />");
      doTest("const v = <div>\n    <Inner />\n    <span>hello</span>\n</div>;", "<Inner />\n<span>hello</span>");
      doTest(
        "function f() {\n    return (\n        <div>\n            <Inner />\n            <span>\n                hi\n            </span>\n        </div>\n    );\n}",
        "<Inner />\n<span>\n    hi\n</span>",
      );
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

    it("should preserve explicit newline body text", () => {
      doTest("const v = <div></div>;", "\n", "const v = <div>\n\n</div>;");
    });

    it("should preserve closing tag indentation when body text contains unpaired backticks, comment starts, or trailing backslashes", () => {
      doTest(
        "function f() {\n    return (\n        <div></div>\n    );\n}",
        "Price: `10",
        "function f() {\n    return (\n        <div>\n            Price: `10\n        </div>\n    );\n}",
      );
      doTest(
        "function f() {\n    return (\n        <div></div>\n    );\n}",
        "src/*",
        "function f() {\n    return (\n        <div>\n            src/*\n        </div>\n    );\n}",
      );
      doTest(
        "function f() {\n    return (\n        <div></div>\n    );\n}",
        "Don't use C:\\",
        "function f() {\n    return (\n        <div>\n            Don't use C:\\\n        </div>\n    );\n}",
      );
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

    it("should preserve inline comments between attributes when replacing attributes", () => {
      doTest("const v = <div a={1} /* keep */ b={2}></div>;", { attributes: [{ name: "c", initializer: "{3}" }] }, "const v = <div c={3} /* keep */></div>;");
    });

    it("should change when all set", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<JsxElementStructure>> = {
        attributes: [{ name: "attr" }],
        bodyText: "<newElement />",
        children: undefined,
        name: "newName",
        typeArguments: ["string", "number"],
      };
      doTest("const v = <div a1 a2><inner /></div>", structure, "const v = <newName<string, number> attr>\n    <newElement />\n</newName>");
    });

    it("should preserve type arguments when updating name and attributes without specifying typeArguments", () => {
      doTest(
        "const v = <Select<string> a1 a2><inner /></Select>",
        {
          attributes: [{ name: "attr" }],
          bodyText: "<newElement />",
          children: undefined,
          name: "NewSelect",
        },
        "const v = <NewSelect<string> attr>\n    <newElement />\n</NewSelect>",
      );
    });

    it("should set, replace, and clear typeArguments", () => {
      doTest("const v = <Select a1><inner /></Select>", { typeArguments: ["string"] }, "const v = <Select<string> a1><inner /></Select>");
      doTest(
        "const v = <Select<string> a1><inner /></Select>",
        { typeArguments: ["number", "boolean"] },
        "const v = <Select<number, boolean> a1><inner /></Select>",
      );
      doTest("const v = <Select<string> a1><inner /></Select>", { typeArguments: [] }, "const v = <Select a1><inner /></Select>");
      doTest("const v = <Select<string> a1><inner /></Select>", { typeArguments: undefined }, "const v = <Select a1><inner /></Select>");
      doTest("const v = <Select><inner /></Select>", { typeArguments: undefined }, "const v = <Select><inner /></Select>");

      const { descendant, sourceFile } = getInfo("const v = <Select<string, number> a={1}><inner /></Select>;");
      descendant.set(descendant.getStructure());
      expect(sourceFile.getFullText()).to.equal("const v = <Select<string, number> a={1}>\n    <inner />\n</Select>;");
    });

    it("should set children from structures, strings, and writer functions", () => {
      doTest(
        "const v = <div><old /></div>;",
        {
          children: [
            { kind: StructureKind.JsxSelfClosingElement, name: "a" },
            { name: "b", bodyText: "text" },
            { kind: StructureKind.JsxFragment, children: ["frag"] },
            writer => writer.write("{expr}"),
          ],
        },
        "const v = <div>\n    <a />\n    <b>\n        text\n    </b>\n    <>\n        frag\n    </>\n    {expr}\n</div>;",
      );
    });

    it("should prefer children over bodyText and clear body when children is empty or undefined", () => {
      doTest("const v = <div><old /></div>;", { children: [], bodyText: "<ignored />" }, "const v = <div></div>;");
      doTest(
        "const v = <div><old /></div>;",
        { children: [{ kind: StructureKind.JsxSelfClosingElement, name: "a" }], bodyText: "<ignored />" },
        "const v = <div>\n    <a />\n</div>;",
      );
      doTest("const v = <div><old /></div>;", { children: undefined }, "const v = <div></div>;");
      doTest("const v = <div><old /></div>;", { bodyText: undefined }, "const v = <div></div>;");
    });

    it("should set bodyText from a writer function", () => {
      doTest("const v = <div></div>;", { bodyText: writer => writer.write("<a />") }, "const v = <div>\n    <a />\n</div>;");
    });

    it("should stay empty for empty bodyText, empty writer, and round-trip getStructure on empty element", () => {
      doTest("const v = <div><old /></div>;", { bodyText: "" }, "const v = <div></div>;");
      doTest("const v = <div><old /></div>;", { bodyText: () => {} }, "const v = <div></div>;");

      const { descendant, sourceFile } = getInfo("const v = <div></div>;");
      descendant.set(descendant.getStructure());
      expect(sourceFile.getFullText()).to.equal("const v = <div></div>;");
    });

    it("should replace children when spreading getStructure with children", () => {
      const { descendant, sourceFile } = getInfo(`const v = <div id="a"><old /></div>;`);
      descendant.set({
        ...descendant.getStructure(),
        children: [{ kind: StructureKind.JsxSelfClosingElement, name: "next" }],
      });
      expect(sourceFile.getFullText()).to.equal(`const v = <div id="a">\n    <next />\n</div>;`);
    });

    it("should preserve indentation and avoid leaking comment or string state during set", () => {
      doTest(
        "function f() {\n    return (\n        <div><old /></div>\n    );\n}",
        {
          children: [
            "src/*",
            { kind: StructureKind.JsxSelfClosingElement, name: "br" },
            "Press ` to toggle",
            "Don't use C:\\",
            { kind: StructureKind.JsxSelfClosingElement, name: "span" },
          ],
        },
        [
          "function f() {",
          "    return (",
          "        <div>",
          "            src/*",
          "            <br />",
          "            Press ` to toggle",
          "            Don't use C:\\",
          "            <span />",
          "        </div>",
          "    );",
          "}",
        ].join("\n"),
      );
    });

    it("should preserve indentation and type arguments when setting children", () => {
      doTest(
        "function f() {\n    return (\n        <Select<string> a1><old /></Select>\n    );\n}",
        {
          name: "NewSelect",
          attributes: [{ name: "a2" }],
          children: [{ kind: StructureKind.JsxSelfClosingElement, name: "Option" }],
        },
        "function f() {\n    return (\n        <NewSelect<string> a2>\n            <Option />\n        </NewSelect>\n    );\n}",
      );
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
        typeArguments: undefined,
      });
    });

    it("should get when has everything", () => {
      doTest("const v = <div<string, number> a><Inner /></div>", {
        kind: StructureKind.JsxElement,
        attributes: [{ name: "a" }],
        children: undefined,
        bodyText: "<Inner />",
        name: "div",
        typeArguments: ["string", "number"],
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
        typeArguments: undefined,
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
