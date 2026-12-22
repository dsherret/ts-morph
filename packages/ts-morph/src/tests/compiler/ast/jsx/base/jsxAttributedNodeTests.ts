import { nameof, NewLineKind, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import { JsxAttributedNode, JsxAttributeLike, JsxSelfClosingElement, Node } from "../../../../../compiler";
import { IndentationText } from "../../../../../options";
import { JsxAttributeStructure, JsxSpreadAttributeStructure, OptionalKind, StructureKind } from "../../../../../structures";
import { getInfoFromTextWithDescendant } from "../../../testHelpers";

function getInfo(text: string) {
  return getInfoFromTextWithDescendant<JsxAttributedNode & Node>(text, SyntaxKind.JsxOpeningElement, { isJsx: true });
}

function getInfoFromSelfClosing(text: string) {
  return getInfoFromTextWithDescendant<JsxAttributedNode & Node>(text, SyntaxKind.JsxSelfClosingElement, { isJsx: true });
}

describe("JsxAttributedNode", () => {
  describe(nameof<JsxAttributedNode>("getAttributes"), () => {
    function doTest(text: string, expected: string[]) {
      const { descendant } = getInfo(text);
      expect(descendant.getAttributes().map(c => c.getText())).to.deep.equal(expected);
    }

    it("should get the attributes", () => {
      doTest(`var t = (<jsx attrib1 attrib2={5} {...attribs}></jsx>);`, ["attrib1", "attrib2={5}", "{...attribs}"]);
    });
  });

  describe(nameof<JsxAttributedNode>("getAttribute"), () => {
    function doNameTest(text: string, name: string, expected: string | undefined) {
      const { descendant } = getInfo(text);
      const attrib = descendant.getAttribute(name);
      expect(attrib?.getText()).to.equal(expected);
    }

    it("should get the correct attribute", () => {
      doNameTest(`var t = (<jsx attrib1 attrib2={5} {...attribs} attrib3={7}></jsx>);`, "attrib3", "attrib3={7}");
    });

    it("should return undefined when not found", () => {
      doNameTest(`var t = (<jsx attrib1 attrib2={5} {...attribs} attrib3={7}></jsx>);`, "attrib4", undefined);
    });

    function doFindFunctionTest(text: string, findFunc: (attrib: JsxAttributeLike) => boolean, expected: string | undefined) {
      const { descendant } = getInfo(text);
      const attrib = descendant.getAttribute(findFunc);
      expect(attrib?.getText()).to.equal(expected);
    }

    it("should get the correct attribute using a find function", () => {
      doFindFunctionTest(`var t = (<jsx attrib1 attrib2={5} {...attribs} attrib3={7}></jsx>);`, attrib => attrib.getText() === "attrib1", "attrib1");
    });

    it("should be undefined when can't find using a find function", () => {
      doFindFunctionTest(`var t = (<jsx attrib1 attrib2={5} {...attribs} attrib3={7}></jsx>);`, () => false, undefined);
    });
  });

  describe(nameof<JsxAttributedNode>("getAttributeOrThrow"), () => {
    function doNameTest(text: string, name: string, expected: string | undefined) {
      const { descendant } = getInfo(text);
      if (expected == null)
        expect(() => descendant.getAttributeOrThrow(name)).to.throw();
      else
        expect(descendant.getAttributeOrThrow(name).getText()).to.equal(expected);
    }

    it("should get the correct attribute", () => {
      doNameTest(`var t = (<jsx attrib1 attrib2={5} {...attribs} attrib3={7}></jsx>);`, "attrib3", "attrib3={7}");
    });

    it("should return undefined when not found", () => {
      doNameTest(`var t = (<jsx attrib1 attrib2={5} {...attribs} attrib3={7}></jsx>);`, "attrib4", undefined);
    });
  });

  describe(nameof<JsxAttributedNode>("insertAttributes"), () => {
    describe("element", () => {
      function doTest(
        text: string,
        index: number,
        structures: (OptionalKind<JsxAttributeStructure> | JsxSpreadAttributeStructure)[],
        expected: string,
        options?: { useNewLines?: boolean },
      ) {
        const { descendant } = getInfo(text);
        const existing = descendant.getAttributes();
        expect(descendant.insertAttributes(index, structures, options).length).to.equal(structures.length);
        expect(descendant.getFullText()).to.equal(expected);
        for (const attr of existing)
          expect(attr.wasForgotten()).to.be.false;
      }

      it("should do nothing when providing an empty array", () => {
        doTest(`var t = (<jsx></jsx>);`, 0, [], `<jsx>`);
      });

      it("should insert the attributes when none exists", () => {
        doTest(`var t = (<jsx></jsx>);`, 0, [{ name: "attrib" }], `<jsx attrib>`);
      });

      it("should insert the attributes in the middle", () => {
        doTest(`var t = (<jsx attrib attrib5={2}></jsx>);`, 1, [{ name: "attrib2" }, { name: "attrib3", initializer: "{3}" }, {
          expression: "attrib4",
          kind: StructureKind.JsxSpreadAttribute,
        }], `<jsx attrib attrib2 attrib3={3} {...attrib4} attrib5={2}>`);
      });

      it("should insert the attributes at the end", () => {
        doTest(`var t = (<jsx attrib></jsx>);`, 1, [{ name: "attrib2" }], `<jsx attrib attrib2>`);
      });

      it("should insert the attributes when type arguments exist and no attributes exist", () => {
        doTest(`var t = (<jsx<string>></jsx>);`, 0, [{ name: "attrib" }], `<jsx<string> attrib>`);
      });

      it("should insert the attributes at the start when type arguments and attributes exist", () => {
        doTest(`var t = (<jsx<string, number> attrib2></jsx>);`, 0, [{ name: "attrib1" }], `<jsx<string, number> attrib1 attrib2>`);
      });

      it("should insert on new lines when attributes are on separate lines", () => {
        doTest(
          `const MyComponent = () => {\n    return (\n        <div\n            className="my-class"\n        >\n            Text\n        </div>\n    );\n};\n`,
          1,
          [{ name: "align", initializer: `"center"` }],
          `\n        <div\n            className="my-class"\n            align="center"\n        >`,
        );
        doTest(
          `var t = (\n    <div\n        a="1"\n        c="3"\n    ></div>\n);`,
          0,
          [{ name: "x", initializer: `"0"` }],
          `\n    <div\n        x="0"\n        a="1"\n        c="3"\n    >`,
        );
        doTest(
          `var t = (\n    <div\n        a="1"\n        c="3"\n    ></div>\n);`,
          1,
          [{ name: "b", initializer: `"2"` }, { kind: StructureKind.JsxSpreadAttribute, expression: "rest" }],
          `\n    <div\n        a="1"\n        b="2"\n        {...rest}\n        c="3"\n    >`,
        );
        doTest(
          `var t = (\n    <div\n        a="1"\n        c="3"\n    ></div>\n);`,
          -1,
          [{ name: "b", initializer: `"2"` }],
          `\n    <div\n        a="1"\n        b="2"\n        c="3"\n    >`,
        );
      });

      it("should insert on new lines for empty multi-line opening tags", () => {
        doTest(
          `function f() {\n    return (\n        <div\n        ></div>\n    );\n}`,
          0,
          [{ name: "a", initializer: `"1"` }, { name: "b", initializer: `"2"` }],
          `\n        <div\n            a="1"\n            b="2"\n        >`,
        );
      });

      it("should preserve bracket-same-line style for multi-line tags", () => {
        doTest(
          `var t = (\n    <div\n        a="1"></div>\n);`,
          1,
          [{ name: "b", initializer: `"2"` }],
          `\n    <div\n        a="1"\n        b="2">`,
        );
        doTest(
          `var t = (\n    <div\n        a="1"\n        b="2"></div>\n);`,
          2,
          [{ name: "c", initializer: `"3"` }],
          `\n    <div\n        a="1"\n        b="2"\n        c="3">`,
        );
      });

      it("should handle first attribute on the opening line when remaining attributes are on new lines", () => {
        doTest(
          `<div a="1"\n    b="2"\n></div>`,
          2,
          [{ name: "c", initializer: `"3"` }],
          `<div a="1"\n    b="2"\n    c="3"\n>`,
        );
        doTest(
          `<div a="1"\n    b="2"\n></div>`,
          0,
          [{ name: "x", initializer: `"0"` }],
          `<div\n    x="0"\n    a="1"\n    b="2"\n>`,
        );
        doTest(
          `<div a="1"\n     b="2"\n></div>`,
          2,
          [{ name: "c", initializer: `"3"` }],
          `<div a="1"\n     b="2"\n     c="3"\n>`,
        );
        doTest(
          `<div a="1"\n></div>`,
          1,
          [{ name: "b", initializer: `"2"` }],
          `<div a="1"\n    b="2"\n>`,
        );
        doTest(
          `<div a="1"\n></div>`,
          0,
          [{ name: "x", initializer: `"0"` }],
          `<div\n    x="0"\n    a="1"\n>`,
        );
      });

      it("should stay inline when two attributes share a line or a single multi-line attribute is on the tag lines", () => {
        doTest(
          `<div\n    a="1" b="2"\n    c="3"\n></div>`,
          3,
          [{ name: "d", initializer: `"4"` }],
          `<div\n    a="1" b="2"\n    c="3" d="4"\n>`,
        );
        doTest(
          `<div style={{\n    color: "red",\n}}></div>`,
          1,
          [{ name: "id", initializer: `"main"` }],
          `<div style={{\n    color: "red",\n}} id="main">`,
        );
        doTest(
          `<div style={{\n    color: "red",\n}} onClick={() => {\n    foo();\n}}></div>`,
          2,
          [{ name: "id", initializer: `"main"` }],
          `<div style={{\n    color: "red",\n}} onClick={() => {\n    foo();\n}} id="main">`,
        );
        doTest(
          `<div\n    style={{\n        color: "red",\n    }}\n></div>`,
          1,
          [{ name: "id", initializer: `"main"` }],
          `<div\n    style={{\n        color: "red",\n    }}\n    id="main"\n>`,
        );
      });

      it("should ignore multi-line typeArguments when deciding attribute layout", () => {
        doTest(
          `<Select<\n    string,\n    number\n>></Select>`,
          0,
          [{ name: "a", initializer: `"1"` }],
          `<Select<\n    string,\n    number\n> a="1">`,
        );
        doTest(
          `<Select<\n    string,\n    number\n>\n></Select>`,
          0,
          [{ name: "a", initializer: `"1"` }],
          `<Select<\n    string,\n    number\n>\n    a="1"\n>`,
        );
      });

      it("should support explicit useNewLines option", () => {
        doTest(
          `<div></div>`,
          0,
          [{ name: "a", initializer: `"1"` }, { name: "b", initializer: `"2"` }],
          `<div\n    a="1"\n    b="2"\n>`,
          { useNewLines: true },
        );
        doTest(
          `function f() {\n    return (\n        <div></div>\n    );\n}`,
          0,
          [{ name: "a", initializer: `"1"` }],
          `\n        <div\n            a="1"\n        >`,
          { useNewLines: true },
        );
        doTest(
          `<div a="1"></div>`,
          1,
          [{ name: "b", initializer: `"2"` }],
          `<div a="1"\n    b="2"\n>`,
          { useNewLines: true },
        );
        doTest(
          `<div a="1" c="3"></div>`,
          1,
          [{ name: "b", initializer: `"2"` }],
          `<div a="1"\n    b="2"\n    c="3">`,
          { useNewLines: true },
        );
        doTest(
          `<div a="1" b="2"></div>`,
          0,
          [{ name: "x", initializer: `"0"` }],
          `<div\n    x="0"\n    a="1" b="2">`,
          { useNewLines: true },
        );
        doTest(
          `<div\n    a="1"\n    b="2"\n></div>`,
          2,
          [{ name: "c", initializer: `"3"` }],
          `<div\n    a="1"\n    b="2" c="3"\n>`,
          { useNewLines: false },
        );
        doTest(
          `<div\n    a="1"\n    b="2"\n></div>`,
          0,
          [{ name: "x", initializer: `"0"` }],
          `<div x="0"\n    a="1"\n    b="2"\n>`,
          { useNewLines: false },
        );
      });

      it("should handle comments and trivia when inserting attributes", () => {
        doTest(
          `<div\n    a="1" // comment\n></div>`,
          1,
          [{ name: "b", initializer: `"2"` }],
          `<div\n    a="1" // comment\n    b="2"\n>`,
        );
        doTest(
          `<div\n    a="1" /* comment */\n></div>`,
          1,
          [{ name: "b", initializer: `"2"` }],
          `<div\n    a="1" /* comment */\n    b="2"\n>`,
        );
        doTest(
          `<div // tag comment\n    a="1"\n></div>`,
          0,
          [{ name: "x", initializer: `"0"` }],
          `<div // tag comment\n    x="0"\n    a="1"\n>`,
        );
        doTest(
          `<div\n    // attr comment\n    a="1"\n></div>`,
          0,
          [{ name: "x", initializer: `"0"` }],
          `<div\n    x="0"\n    // attr comment\n    a="1"\n>`,
        );
        doTest(
          `<div\n    /* inline */ a="1"\n></div>`,
          1,
          [{ name: "b", initializer: `"2"` }],
          `<div\n    /* inline */ a="1"\n    b="2"\n>`,
        );
        doTest(
          `<div\n    a="1"   \n></div>`,
          1,
          [{ name: "b", initializer: `"2"` }],
          `<div\n    a="1"\n    b="2"\n>`,
        );
        doTest(
          `<div\n    a="1"\n></div>`,
          1,
          [{ name: "b", initializer: `"2"`, leadingTrivia: "// comment" }],
          `<div\n    a="1"\n    // comment\n    b="2"\n>`,
        );
        doTest(
          `<div\n    a="1"\n></div>`,
          1,
          [{ name: "b", initializer: `"2"`, leadingTrivia: "\n" }],
          `<div\n    a="1"\n    b="2"\n>`,
        );
        doTest(
          `<div\n    a="1"></div>`,
          1,
          [{ name: "b", initializer: `"2"`, trailingTrivia: " // note" }],
          `<div\n    a="1"\n    b="2" // note\n>`,
        );
        doTest(
          `<div a="1" b="2"></div>`,
          1,
          [{ name: "x", initializer: `"0"`, trailingTrivia: " // note" }],
          `<div a="1" x="0" // note\n    b="2">`,
        );
        doTest(
          `<div a="1"></div>`,
          1,
          [{ name: "b", initializer: `"2"`, trailingTrivia: " // note" }],
          `<div a="1" b="2" // note\n>`,
        );
        doTest(
          `<div\n    a="1" // comment\n    b="2"\n></div>`,
          1,
          [{ name: "x", initializer: `"0"` }],
          `<div\n    a="1" x="0" // comment\n    b="2"\n>`,
          { useNewLines: false },
        );
      });

      it("should indent multi-line attribute values and spread attributes when inserting on new lines", () => {
        doTest(
          `function f() {\n    return (\n        <div\n            a="1"\n        ></div>\n    );\n}`,
          1,
          [
            { name: "style", initializer: "{{\n    color: \"red\",\n}}" },
            { kind: StructureKind.JsxSpreadAttribute, expression: "{\n    b: 2,\n}" },
          ],
          `\n        <div\n            a="1"\n            style={{\n                color: "red",\n            }}\n            {...{\n                    b: 2,\n                }}\n        >`,
        );
      });

      it("should preserve existing indentation and respect manipulation settings", () => {
        // 2-space file with default 4-space settings aligns with existing attributes
        doTest(
          `const MyComponent = () => {\n  return (\n    <div\n      className="my-class"\n    ></div>\n  );\n};`,
          1,
          [{ name: "align", initializer: `"center"` }],
          `\n    <div\n      className="my-class"\n      align="center"\n    >`,
        );
        // tab-indented file with default 4-space settings preserves existing tabs
        doTest(
          `const MyComponent = () => {\n\treturn (\n\t\t<div\n\t\t\tclassName="my-class"\n\t\t></div>\n\t);\n};`,
          1,
          [{ name: "align", initializer: `"center"` }],
          `\n\t\t<div\n\t\t\tclassName="my-class"\n\t\t\talign="center"\n\t\t>`,
        );
        // 2-space settings on empty multi-line tag
        {
          const { descendant, project, sourceFile } = getInfo(`function f() {\n  return (\n    <div\n    ></div>\n  );\n}`);
          project.manipulationSettings.set({ indentationText: IndentationText.TwoSpaces });
          descendant.addAttribute({ name: "a", initializer: `"1"` });
          expect(sourceFile.getFullText()).to.equal(`function f() {\n  return (\n    <div\n      a="1"\n    ></div>\n  );\n}`);
        }
        // tab settings on empty multi-line tag
        {
          const { descendant, project, sourceFile } = getInfo(`function f() {\n\treturn (\n\t\t<div\n\t\t></div>\n\t);\n}`);
          project.manipulationSettings.set({ indentationText: IndentationText.Tab });
          descendant.addAttribute({ name: "a", initializer: `"1"` });
          expect(sourceFile.getFullText()).to.equal(`function f() {\n\treturn (\n\t\t<div\n\t\t\ta="1"\n\t\t></div>\n\t);\n}`);
        }
        // CRLF newLineKind
        {
          const { descendant, project, sourceFile } = getInfo(`<div\r\n    a="1"\r\n></div>`);
          project.manipulationSettings.set({ newLineKind: NewLineKind.CarriageReturnLineFeed });
          descendant.addAttributes([{ name: "b", initializer: `"2"` }, { name: "c", initializer: `"3"` }]);
          expect(sourceFile.getFullText()).to.equal(`<div\r\n    a="1"\r\n    b="2"\r\n    c="3"\r\n></div>`);
        }
      });

      it("should keep parsed tokens and wrapped attribute descendants valid", () => {
        const { descendant, sourceFile } = getInfo(`<div\n    a="1"\n    c="3"\n></div>`);
        descendant.getChildren();
        const [a, c] = descendant.getAttributes();
        const aName = Node.isJsxAttribute(a) ? a.getNameNode() : undefined;
        const cInit = Node.isJsxAttribute(c) ? c.getInitializer() : undefined;

        const inserted = descendant.insertAttribute(1, { name: "b", initializer: `"2"` });
        expect(inserted.getText()).to.equal(`b="2"`);
        expect(a.wasForgotten()).to.be.false;
        expect(c.wasForgotten()).to.be.false;
        expect(aName?.wasForgotten()).to.be.false;
        expect(cInit?.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal(`<div\n    a="1"\n    b="2"\n    c="3"\n></div>`);
      });

      it("should auto-detect multi-line layout on subsequent addAttribute calls after explicit useNewLines", () => {
        const { descendant, sourceFile } = getInfo(`<div></div>`);
        descendant.addAttribute({ name: "a", initializer: `"1"` }, { useNewLines: true });
        descendant.addAttribute({ name: "b", initializer: `"2"` });
        expect(sourceFile.getFullText()).to.equal(`<div\n    a="1"\n    b="2"\n></div>`);
      });
    });

    describe("self closing", () => {
      function doTest(
        text: string,
        index: number,
        structures: (OptionalKind<JsxAttributeStructure> | JsxSpreadAttributeStructure)[],
        expected: string,
        options?: { useNewLines?: boolean },
      ) {
        const { descendant } = getInfoFromSelfClosing(text);
        const existing = descendant.getAttributes();
        expect(descendant.insertAttributes(index, structures, options).length).to.equal(structures.length);
        expect(descendant.getFullText()).to.equal(expected);
        for (const attr of existing)
          expect(attr.wasForgotten()).to.be.false;
      }

      it("should insert the attributes when none exists", () => {
        doTest(`var t = (<jsx />);`, 0, [{ name: "attrib" }], `<jsx attrib />`);
      });

      it("should insert the attributes at the end", () => {
        doTest(`var t = (<jsx attrib />);`, 1, [{ name: "attrib2" }], `<jsx attrib attrib2 />`);
      });

      it("should insert the attributes when type arguments exist and no attributes exist", () => {
        doTest(`var t = (<jsx<string> />);`, 0, [{ name: "attrib" }], `<jsx<string> attrib />`);
      });

      it("should insert the attributes at the start when type arguments and attributes exist", () => {
        doTest(`var t = (<jsx<string, number> attrib2 />);`, 0, [{ name: "attrib1" }], `<jsx<string, number> attrib1 attrib2 />`);
      });

      it("should insert on new lines for multi-line self-closing elements", () => {
        doTest(
          `var t = (\n    <jsx\n        a="1"\n    />\n);`,
          1,
          [{ name: "b", initializer: `"2"` }],
          `\n    <jsx\n        a="1"\n        b="2"\n    />`,
        );
        doTest(
          `var t = (\n    <jsx\n    />\n);`,
          0,
          [{ name: "a", initializer: `"1"` }],
          `\n    <jsx\n        a="1"\n    />`,
        );
        doTest(
          `var t = (\n    <jsx\n        a="1" />\n);`,
          1,
          [{ name: "b", initializer: `"2"` }],
          `\n    <jsx\n        a="1"\n        b="2" />`,
        );
        doTest(
          `var t = (\n    <jsx\n        a="1"/>\n);`,
          1,
          [{ name: "b", initializer: `"2"` }],
          `\n    <jsx\n        a="1"\n        b="2"/>`,
        );
        doTest(
          `<jsx\n    a="1"\n/ /* comment */ >`,
          1,
          [{ name: "b", initializer: `"2"` }],
          `<jsx\n    a="1"\n    b="2"\n/ /* comment */ >`,
        );
      });

      it("should support explicit useNewLines on self-closing elements", () => {
        doTest(`<jsx />`, 0, [{ name: "a", initializer: `"1"` }], `<jsx\n    a="1"\n/>`, { useNewLines: true });
        doTest(`<jsx/>`, 0, [{ name: "a", initializer: `"1"` }], `<jsx\n    a="1"\n/>`, { useNewLines: true });
        doTest(`<jsx a="1" />`, 1, [{ name: "b", initializer: `"2"` }], `<jsx a="1"\n    b="2"\n/>`, { useNewLines: true });
        doTest(
          `<jsx\n    a="1"\n/>`,
          1,
          [{ name: "b", initializer: `"2"` }],
          `<jsx\n    a="1" b="2"\n/>`,
          { useNewLines: false },
        );
        doTest(
          `<jsx\n    a="1" />`,
          1,
          [{ name: "b", initializer: `"2"`, trailingTrivia: " // note" }],
          `<jsx\n    a="1"\n    b="2" // note\n/>`,
        );
        doTest(
          `<jsx a="1" />`,
          1,
          [{ name: "b", initializer: `"2"`, trailingTrivia: " // note" }],
          `<jsx a="1" b="2" // note\n/>`,
        );
      });

      it("should preserve multi-line layout when calling set with attributes", () => {
        const { descendant, sourceFile } = getInfoFromTextWithDescendant<JsxSelfClosingElement>(
          `var t = (\n    <jsx\n        a="1"\n        b="2"\n    />\n);`,
          SyntaxKind.JsxSelfClosingElement,
          { isJsx: true },
        );
        descendant.set({ attributes: [{ name: "c", initializer: `"3"` }, { name: "d", initializer: `"4"` }] });
        expect(sourceFile.getFullText()).to.equal(`var t = (\n    <jsx\n        c="3"\n        d="4"\n    />\n);`);
      });
    });
  });

  describe(nameof<JsxAttributedNode>("insertAttribute"), () => {
    function doTest(
      text: string,
      index: number,
      structure: OptionalKind<JsxAttributeStructure>,
      expected: string,
      options?: { useNewLines?: boolean },
    ) {
      const { descendant } = getInfo(text);
      descendant.insertAttribute(index, structure, options);
      expect(descendant.getFullText()).to.equal(expected);
    }

    it("should insert the attribute", () => {
      doTest(`var t = (<jsx attrib></jsx>);`, 1, { name: "attrib1" }, `<jsx attrib attrib1>`);
    });

    it("should support useNewLines option", () => {
      doTest(`<jsx attrib></jsx>`, 1, { name: "attrib1" }, `<jsx attrib\n    attrib1\n>`, { useNewLines: true });
      doTest(`<jsx\n    attrib\n></jsx>`, 1, { name: "attrib1" }, `<jsx\n    attrib attrib1\n>`, { useNewLines: false });
    });
  });

  describe(nameof<JsxAttributedNode>("addAttributes"), () => {
    function doTest(
      text: string,
      structures: OptionalKind<JsxAttributeStructure>[],
      expected: string,
      options?: { useNewLines?: boolean },
    ) {
      const { descendant } = getInfo(text);
      expect(descendant.addAttributes(structures, options).length).to.equal(structures.length);
      expect(descendant.getFullText()).to.equal(expected);
    }

    it("should add the attributes", () => {
      doTest(`var t = (<jsx a1></jsx>);`, [{ name: "a2" }, { name: "a3" }], `<jsx a1 a2 a3>`);
    });

    it("should support useNewLines option", () => {
      doTest(`<jsx a1></jsx>`, [{ name: "a2" }, { name: "a3" }], `<jsx a1\n    a2\n    a3\n>`, { useNewLines: true });
      doTest(`<jsx\n    a1\n></jsx>`, [{ name: "a2" }, { name: "a3" }], `<jsx\n    a1 a2 a3\n>`, { useNewLines: false });
    });
  });

  describe(nameof<JsxAttributedNode>("addAttribute"), () => {
    function doTest(
      text: string,
      structure: OptionalKind<JsxAttributeStructure>,
      expected: string,
      options?: { useNewLines?: boolean },
    ) {
      const { descendant } = getInfo(text);
      descendant.addAttribute(structure, options);
      expect(descendant.getFullText()).to.equal(expected);
    }

    it("should add the attributes", () => {
      doTest(`var t = (<jsx a1></jsx>);`, { name: "a2" }, `<jsx a1 a2>`);
    });

    it("should support useNewLines option", () => {
      doTest(`<jsx a1></jsx>`, { name: "a2" }, `<jsx a1\n    a2\n>`, { useNewLines: true });
      doTest(`<jsx\n    a1\n></jsx>`, { name: "a2" }, `<jsx\n    a1 a2\n>`, { useNewLines: false });
    });

    it("should require kind on spread attribute structures and accept optional formatting options", () => {
      type ExpectedAttrInput = OptionalKind<JsxAttributeStructure> | JsxSpreadAttributeStructure;
      type ExpectedOptions = { useNewLines?: boolean } | undefined;
      assert<IsExact<Parameters<JsxAttributedNode["addAttribute"]>[0], ExpectedAttrInput>>(true);
      assert<IsExact<Parameters<JsxAttributedNode["addAttribute"]>[1], ExpectedOptions>>(true);
      assert<IsExact<Parameters<JsxAttributedNode["addAttributes"]>[0], ReadonlyArray<ExpectedAttrInput>>>(true);
      assert<IsExact<Parameters<JsxAttributedNode["addAttributes"]>[1], ExpectedOptions>>(true);
      assert<IsExact<Parameters<JsxAttributedNode["insertAttribute"]>[1], ExpectedAttrInput>>(true);
      assert<IsExact<Parameters<JsxAttributedNode["insertAttribute"]>[2], ExpectedOptions>>(true);
      assert<IsExact<Parameters<JsxAttributedNode["insertAttributes"]>[1], ReadonlyArray<ExpectedAttrInput>>>(true);
      assert<IsExact<Parameters<JsxAttributedNode["insertAttributes"]>[2], ExpectedOptions>>(true);
    });
  });
});
