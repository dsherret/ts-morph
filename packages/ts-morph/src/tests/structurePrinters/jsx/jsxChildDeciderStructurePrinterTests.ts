import { nameof } from "@ts-morph/common";
import { expect } from "chai";
import { JsxChildDeciderStructurePrinter } from "../../../structurePrinters";
import { JsxChildStructure, StructureKind } from "../../../structures";
import { getStructureFactoryAndWriter } from "../../testHelpers";

describe("JsxChildDeciderStructurePrinter", () => {
  function doTest(structure: JsxChildStructure, expectedOutput: string) {
    const { writer, factory } = getStructureFactoryAndWriter();
    factory.forJsxChildDecider().printText(writer, structure);
    expect(writer.toString()).to.equal(expectedOutput);
  }

  describe(nameof<JsxChildDeciderStructurePrinter>("printText"), () => {
    it("should print strings and writer functions", () => {
      doTest("", "");
      doTest("hello", "hello");
      doTest(writer => writer.write("{value}"), "{value}");
    });

    it("should print JsxElement structures with or without kind", () => {
      doTest({ name: "span", bodyText: "hi" }, "<span>\n    hi\n</span>");
      doTest({ kind: StructureKind.JsxElement, name: "div" }, "<div></div>");
    });

    it("should print JsxSelfClosingElement structures", () => {
      doTest({ kind: StructureKind.JsxSelfClosingElement, name: "br" }, "<br />");
    });

    it("should print JsxFragment structures", () => {
      doTest({ kind: StructureKind.JsxFragment, children: ["hi"] }, "<>\n    hi\n</>");
    });

    it("should print trivia once on delegated child structures", () => {
      doTest(
        {
          kind: StructureKind.JsxSelfClosingElement,
          name: "br",
          leadingTrivia: "{/* before */}\n",
          trailingTrivia: " {/* after */}",
        },
        "{/* before */}\n<br /> {/* after */}",
      );
    });
  });
});
