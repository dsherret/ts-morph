import { nameof } from "@ts-morph/common";
import { expect } from "chai";
import { CaseOrDefaultClauseStructurePrinter } from "../../../structurePrinters";
import { StructureKind } from "../../../structures";
import { getStructureFactoryAndWriter } from "../../testHelpers";

describe("CaseOrDefaultClauseStructurePrinter", () => {
  describe(nameof<CaseOrDefaultClauseStructurePrinter>("printTexts"), () => {
    it("should write strings, writer functions, case clauses, and default clauses", () => {
      const { writer, factory } = getStructureFactoryAndWriter();
      factory.forCaseOrDefaultClause().printTexts(writer, [
        { kind: StructureKind.CaseClause, expression: "1" },
        "case 2:\n    break;",
        w => w.writeLine("case 3:").indent(() => w.writeLine("break;")),
        { kind: StructureKind.DefaultClause, statements: "return;" },
      ]);

      expect(writer.toString()).to.equal(
        [
          "case 1:",
          "case 2:",
          "    break;",
          "case 3:",
          "    break;",
          "default:",
          "    return;",
        ].join("\n"),
      );
    });

    it("should skip empty string and no-op writer items without adding extra newlines", () => {
      const { writer, factory } = getStructureFactoryAndWriter();
      factory.forCaseOrDefaultClause().printTexts(writer, [
        "",
        () => {},
        { kind: StructureKind.CaseClause, expression: "1" },
        "",
        () => {},
      ]);

      expect(writer.toString()).to.equal("case 1:");
    });

    it("should not prepend a newline when writer already has content", () => {
      const { writer, factory } = getStructureFactoryAndWriter();
      writer.write("// prefix\n");
      factory.forCaseOrDefaultClause().printTexts(writer, [
        { kind: StructureKind.CaseClause, expression: "1" },
        { kind: StructureKind.DefaultClause, statements: "break;" },
      ]);

      expect(writer.toString()).to.equal("// prefix\ncase 1:\ndefault:\n    break;");

      const { writer: inlineWriter, factory: inlineFactory } = getStructureFactoryAndWriter();
      inlineWriter.write("/* start */ ");
      inlineFactory.forCaseOrDefaultClause().printTexts(inlineWriter, [
        { kind: StructureKind.CaseClause, expression: "1" },
      ]);

      expect(inlineWriter.toString()).to.equal("/* start */ case 1:");
    });
  });
});
