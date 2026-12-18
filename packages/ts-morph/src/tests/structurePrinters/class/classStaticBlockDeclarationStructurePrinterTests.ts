import { nameof } from "@ts-morph/common";
import { expect } from "chai";
import { FormatCodeSettings } from "../../../compiler";
import { ClassStaticBlockDeclarationStructurePrinter } from "../../../structurePrinters";
import { ClassStaticBlockDeclarationStructure, OptionalKind } from "../../../structures";
import { MakeRequired } from "../../../typings";
import { OptionalKindAndTrivia } from "../../compiler/testHelpers";
import { getStructureFactoryAndWriter } from "../../testHelpers";

describe("ClassStaticBlockDeclarationStructurePrinter", () => {
  interface Options {
    formatCodeSettings?: FormatCodeSettings;
  }

  function doTest(structure: OptionalKind<ClassStaticBlockDeclarationStructure>, expectedOutput: string, options: Options = {}) {
    const { writer, factory } = getStructureFactoryAndWriter(options.formatCodeSettings);
    factory.forClassStaticBlockDeclaration().printText(writer, structure);
    expect(writer.toString()).to.equal(expectedOutput);
  }

  describe(nameof<ClassStaticBlockDeclarationStructurePrinter>("printText"), () => {
    it("should write an empty static block", () => {
      doTest({}, "static {\n}");
    });

    it("should write a static block when the structure has everything", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<ClassStaticBlockDeclarationStructure>> = {
        docs: [{ description: "test" }],
        statements: ["console.log(1);"],
      };

      doTest(
        structure,
        [
          "/** test */",
          "static {",
          "    console.log(1);",
          "}",
        ].join("\n"),
      );
    });
  });
});
