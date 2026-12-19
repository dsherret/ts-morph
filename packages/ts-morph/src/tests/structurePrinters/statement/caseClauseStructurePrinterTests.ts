import { nameof } from "@ts-morph/common";
import { expect } from "chai";
import { FormatCodeSettings } from "../../../compiler";
import { CaseClauseStructurePrinter } from "../../../structurePrinters";
import { CaseClauseStructure, OptionalKind, StructureKind } from "../../../structures";
import { MakeRequired } from "../../../typings";
import { OptionalKindAndTrivia } from "../../compiler/testHelpers";
import { getStructureFactoryAndWriter } from "../../testHelpers";

describe("CaseClauseStructurePrinter", () => {
  interface Options {
    formatCodeSettings?: FormatCodeSettings;
  }

  function doTest(structure: OptionalKind<CaseClauseStructure>, expectedOutput: string, options: Options = {}) {
    const { writer, factory } = getStructureFactoryAndWriter(options.formatCodeSettings);
    factory.forCaseClause().printText(writer, structure);
    expect(writer.toString()).to.equal(expectedOutput);
  }

  describe(nameof<CaseClauseStructurePrinter>("printText"), () => {
    it("should write a fallthrough case clause with no statements", () => {
      doTest({ expression: "5" }, "case 5:");
    });

    it("should write a fallthrough case clause when statements is empty or whitespace-only", () => {
      doTest({ expression: "5", statements: [] }, "case 5:");
      doTest({ expression: "5", statements: "" }, "case 5:");
      doTest({ expression: "5", statements: "   " }, "case 5:");
      doTest({ expression: "5", statements: ["  "] }, "case 5:");
      doTest({ expression: "5", statements: () => {} }, "case 5:");
      doTest({ expression: "5", statements: w => w.write("  ") }, "case 5:");
    });

    it("should write a case clause with a multiline expression", () => {
      doTest(
        { expression: "a +\nb", statements: "break;" },
        "case a +\n    b:\n    break;",
      );
    });

    it("should write a case clause with a writer statement ending in a newline without a trailing blank line", () => {
      doTest(
        { expression: "5", statements: writer => writer.writeLine("console.log(5);") },
        "case 5:\n    console.log(5);",
      );
    });

    it("should write a case clause with a block-bodied statement structure without a leading blank line", () => {
      doTest(
        {
          expression: "5",
          statements: [
            { kind: StructureKind.Function, name: "f" },
            "break;",
          ],
        },
        "case 5:\n    function f() {\n    }\n\n    break;",
      );
    });

    it("should write a case clause when the structure has everything", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<CaseClauseStructure>> = {
        leadingTrivia: "// comment",
        trailingTrivia: " // end",
        docs: [{ description: "test" }],
        expression: writer => writer.write("5"),
        statements: ["console.log(5);", "break;"],
      };

      doTest(
        structure,
        [
          "// comment",
          "/** test */",
          "case 5:",
          "    console.log(5);",
          "    break; // end",
        ].join("\n"),
      );
    });
  });

  describe(nameof<CaseClauseStructurePrinter>("printTexts"), () => {
    it("should write multiple case clauses separated by newlines", () => {
      const { writer, factory } = getStructureFactoryAndWriter();
      factory.forCaseClause().printTexts(writer, [
        { expression: "1" },
        { expression: "2", statements: ["console.log(2);", "break;"] },
      ]);
      expect(writer.toString()).to.equal("case 1:\ncase 2:\n    console.log(2);\n    break;");
    });
  });
});
