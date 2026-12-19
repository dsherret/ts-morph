import { nameof } from "@ts-morph/common";
import { expect } from "chai";
import { FormatCodeSettings } from "../../../compiler";
import { DefaultClauseStructurePrinter } from "../../../structurePrinters";
import { DefaultClauseStructure, OptionalKind, StructureKind } from "../../../structures";
import { MakeRequired } from "../../../typings";
import { OptionalKindAndTrivia } from "../../compiler/testHelpers";
import { getStructureFactoryAndWriter } from "../../testHelpers";

describe("DefaultClauseStructurePrinter", () => {
  interface Options {
    formatCodeSettings?: FormatCodeSettings;
  }

  function doTest(structure: OptionalKind<DefaultClauseStructure>, expectedOutput: string, options: Options = {}) {
    const { writer, factory } = getStructureFactoryAndWriter(options.formatCodeSettings);
    factory.forDefaultClause().printText(writer, structure);
    expect(writer.toString()).to.equal(expectedOutput);
  }

  describe(nameof<DefaultClauseStructurePrinter>("printText"), () => {
    it("should write an empty default clause", () => {
      doTest({}, "default:");
      doTest({ statements: [] }, "default:");
      doTest({ statements: "" }, "default:");
    });

    it("should write a default clause with a writer statement ending in a newline", () => {
      doTest(
        { statements: writer => writer.writeLine("break;") },
        "default:\n    break;",
      );
    });

    it("should write a default clause when the structure has everything", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<DefaultClauseStructure>> = {
        leadingTrivia: "// fallback",
        trailingTrivia: " // end",
        statements: [
          { kind: StructureKind.VariableStatement, declarations: [{ name: "a", initializer: "1" }] },
          "break;",
        ],
      };

      doTest(
        structure,
        [
          "// fallback",
          "default:",
          "    let a = 1;",
          "    break; // end",
        ].join("\n"),
      );
    });
  });

  describe(nameof<DefaultClauseStructurePrinter>("printTexts"), () => {
    it("should write multiple default clauses separated by newlines", () => {
      const { writer, factory } = getStructureFactoryAndWriter();
      factory.forDefaultClause().printTexts(writer, [
        {},
        { statements: ["console.log('default');", "break;"] },
      ]);
      expect(writer.toString()).to.equal("default:\ndefault:\n    console.log('default');\n    break;");
    });
  });
});
