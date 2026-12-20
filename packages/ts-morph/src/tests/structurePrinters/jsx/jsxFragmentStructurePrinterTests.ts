import { nameof } from "@ts-morph/common";
import { expect } from "chai";
import { CodeBlockWriter } from "../../../codeBlockWriter";
import { FormatCodeSettings } from "../../../compiler";
import { JsxFragmentStructurePrinter } from "../../../structurePrinters";
import { JsxFragmentStructure, OptionalKind, StructureKind } from "../../../structures";
import { getStructureFactory, getStructureFactoryAndWriter } from "../../testHelpers";

describe("JsxFragmentStructurePrinter", () => {
  interface Options {
    formatCodeSettings?: FormatCodeSettings;
  }

  function doTest(structure: OptionalKind<JsxFragmentStructure>, expectedOutput: string, options: Options = {}) {
    const { writer, factory } = getStructureFactoryAndWriter(options.formatCodeSettings);
    factory.forJsxFragment().printText(writer, structure);
    expect(writer.toString()).to.equal(expectedOutput);
  }

  describe(nameof<JsxFragmentStructurePrinter>("printText"), () => {
    it("should write an empty fragment", () => {
      doTest({}, "<></>");
    });

    it("should write an empty fragment when children is empty array", () => {
      doTest({ children: [] }, "<></>");
      doTest({ children: [], bodyText: "ignored" }, "<></>");
    });

    it("should write a fragment with mixed children", () => {
      doTest(
        {
          children: [
            "Hello",
            writer => writer.write("{value}"),
            { name: "div", bodyText: "Inside" },
            { kind: StructureKind.JsxSelfClosingElement, name: "hr" },
            {
              kind: StructureKind.JsxFragment,
              children: ["Nested"],
            },
          ],
        },
        [
          "<>",
          "    Hello",
          "    {value}",
          "    <div>",
          "        Inside",
          "    </div>",
          "    <hr />",
          "    <>",
          "        Nested",
          "    </>",
          "</>",
        ].join("\n"),
      );
    });

    it("should write a fragment with bodyText string or writer", () => {
      doTest({ bodyText: "" }, "<></>");
      doTest({ bodyText: () => {} }, "<></>");
      doTest({ bodyText: "<span />" }, "<>\n    <span />\n</>");
      doTest({ bodyText: writer => writer.writeLine("<a />\n<b />") }, "<>\n    <a />\n    <b />\n</>");
    });

    it("should write leading and trailing trivia", () => {
      doTest(
        {
          leadingTrivia: "// start\n",
          trailingTrivia: " /* end */",
          children: [{ kind: StructureKind.JsxSelfClosingElement, name: "a" }],
        },
        "// start\n<>\n    <a />\n</> /* end */",
      );
    });

    it("should respect custom indentation settings", () => {
      const writer = new CodeBlockWriter({ indentNumberOfSpaces: 2 });
      const factory = getStructureFactory({ indentSize: 2 });
      factory.forJsxFragment().printText(writer, {
        children: [{ kind: StructureKind.JsxSelfClosingElement, name: "a" }],
      });
      expect(writer.toString()).to.equal("<>\n  <a />\n</>");
    });
  });
});
