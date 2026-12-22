import { nameof } from "@ts-morph/common";
import { expect } from "chai";
import { FormatCodeSettings } from "../../../compiler";
import { JsxSelfClosingElementStructurePrinter } from "../../../structurePrinters";
import { JsxSelfClosingElementStructure, OptionalKind, StructureKind } from "../../../structures";
import { getStructureFactoryAndWriter } from "../../testHelpers";

describe("JsxSelfClosingElementStructurePrinter", () => {
  interface Options {
    formatCodeSettings?: FormatCodeSettings;
  }

  function doTest(structure: OptionalKind<JsxSelfClosingElementStructure>, expectedOutput: string, options: Options = {}) {
    const { writer, factory } = getStructureFactoryAndWriter(options.formatCodeSettings);
    factory.forJsxSelfClosingElement().printText(writer, structure);
    expect(writer.toString()).to.equal(expectedOutput);
  }

  describe(nameof<JsxSelfClosingElementStructurePrinter>("printText"), () => {
    it("should write a basic self-closing element", () => {
      doTest({ name: "br" }, "<br />");
    });

    it("should write attributes and spread attributes", () => {
      doTest(
        {
          name: "Input",
          attributes: [
            { name: "type", initializer: `"text"` },
            { name: "disabled" },
            { kind: StructureKind.JsxSpreadAttribute, expression: "props" },
          ],
        },
        `<Input type="text" disabled {...props} />`,
      );
    });

    it("should write type arguments with and without attributes", () => {
      doTest({ name: "Select", typeArguments: [] }, "<Select />");
      doTest({ name: "Select", typeArguments: ["string"] }, "<Select<string> />");
      doTest(
        {
          name: "Select",
          typeArguments: ["string", "number"],
          attributes: [{ name: "value", initializer: "{v}" }],
        },
        "<Select<string, number> value={v} />",
      );
    });

    it("should write leading and trailing trivia", () => {
      doTest(
        {
          name: "Icon",
          leadingTrivia: "// icon\n",
          trailingTrivia: " /* end */",
        },
        "// icon\n<Icon /> /* end */",
      );
    });
  });
});
