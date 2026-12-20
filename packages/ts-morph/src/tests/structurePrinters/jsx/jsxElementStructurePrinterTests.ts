import { nameof } from "@ts-morph/common";
import { expect } from "chai";
import { CodeBlockWriter } from "../../../codeBlockWriter";
import { FormatCodeSettings } from "../../../compiler";
import { JsxElementStructurePrinter } from "../../../structurePrinters";
import { JsxElementStructure, OptionalKind, StructureKind } from "../../../structures";
import { getStructureFactory, getStructureFactoryAndWriter } from "../../testHelpers";

describe("JsxElementStructurePrinter", () => {
  interface Options {
    formatCodeSettings?: FormatCodeSettings;
  }

  function doTest(structure: OptionalKind<JsxElementStructure>, expectedOutput: string, options: Options = {}) {
    const { writer, factory } = getStructureFactoryAndWriter(options.formatCodeSettings);
    factory.forJsxElement().printText(writer, structure);
    expect(writer.toString()).to.equal(expectedOutput);
  }

  describe(nameof<JsxElementStructurePrinter>("printText"), () => {
    it("should write an empty element", () => {
      doTest({ name: "div" }, "<div></div>");
    });

    it("should write an element with attributes", () => {
      doTest(
        {
          name: "div",
          attributes: [
            { name: "id", initializer: `"main"` },
            { name: "hidden" },
            { kind: StructureKind.JsxSpreadAttribute, expression: "props" },
          ],
        },
        `<div id="main" hidden {...props}></div>`,
      );
    });

    it("should write an element with type arguments", () => {
      doTest({ name: "Select", typeArguments: [] }, "<Select></Select>");
      doTest({ name: "Select", typeArguments: ["string"] }, "<Select<string>></Select>");
      doTest(
        {
          name: "Select",
          typeArguments: ["string", "number"],
          attributes: [{ name: "value", initializer: "{v}" }],
          children: [{ kind: StructureKind.JsxSelfClosingElement, name: "Option" }],
        },
        "<Select<string, number> value={v}>\n    <Option />\n</Select>",
      );
    });

    it("should write an empty element when children is empty array", () => {
      doTest({ name: "div", children: [] }, "<div></div>");
      doTest({ name: "div", children: [], bodyText: "ignored" }, "<div></div>");
    });

    it("should write an element with mixed children", () => {
      doTest(
        {
          name: "div",
          children: [
            "Hello",
            writer => writer.write("{name}"),
            { name: "span", bodyText: "World" },
            { kind: StructureKind.JsxSelfClosingElement, name: "br" },
            {
              kind: StructureKind.JsxFragment,
              children: [
                { kind: StructureKind.JsxSelfClosingElement, name: "Item" },
              ],
            },
          ],
        },
        [
          "<div>",
          "    Hello",
          "    {name}",
          "    <span>",
          "        World",
          "    </span>",
          "    <br />",
          "    <>",
          "        <Item />",
          "    </>",
          "</div>",
        ].join("\n"),
      );
    });

    it("should not emit extra blank lines for writer children ending with a newline or empty children", () => {
      doTest(
        {
          name: "div",
          children: [
            "",
            writer => writer.writeLine("<a />"),
            () => {},
            "<b />",
          ],
        },
        "<div>\n    <a />\n    <b />\n</div>",
      );
      doTest({ name: "div", children: ["", () => {}] }, "<div></div>");
    });

    it("should write an element with bodyText string or writer", () => {
      doTest({ name: "div", bodyText: "" }, "<div></div>");
      doTest({ name: "div", bodyText: () => {} }, "<div></div>");
      doTest({ name: "div", bodyText: "<span />" }, "<div>\n    <span />\n</div>");
      doTest(
        { name: "div", bodyText: "<span>\n    hello\n</span>" },
        "<div>\n    <span>\n        hello\n    </span>\n</div>",
      );
      doTest(
        { name: "div", bodyText: writer => writer.writeLine("<span />") },
        "<div>\n    <span />\n</div>",
      );
    });

    it("should write leading and trailing trivia on outer and child elements", () => {
      doTest(
        {
          name: "div",
          leadingTrivia: "// outer\n",
          trailingTrivia: " /* end */",
          children: [
            {
              name: "span",
              leadingTrivia: "{/* child */}\n",
              bodyText: "text",
            },
          ],
        },
        "// outer\n<div>\n    {/* child */}\n    <span>\n        text\n    </span>\n</div> /* end */",
      );
    });

    it("should respect custom indentation settings", () => {
      const writer = new CodeBlockWriter({ indentNumberOfSpaces: 2 });
      const factory = getStructureFactory({ indentSize: 2 });
      factory.forJsxElement().printText(writer, {
        name: "div",
        children: [{ kind: StructureKind.JsxSelfClosingElement, name: "span" }],
      });
      expect(writer.toString()).to.equal("<div>\n  <span />\n</div>");
    });
  });
});
