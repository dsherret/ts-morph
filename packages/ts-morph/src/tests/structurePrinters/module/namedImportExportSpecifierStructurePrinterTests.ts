import { nameof } from "@ts-morph/common";
import { expect } from "chai";
import { FormatCodeSettings } from "../../../compiler";
import { NamedImportExportSpecifierStructurePrinter } from "../../../structurePrinters";
import { ExportSpecifierStructure, ImportSpecifierStructure, OptionalKind } from "../../../structures";
import { getStructureFactoryAndWriter } from "../../testHelpers";

describe("NamedImportExportSpecifierStructurePrinter", () => {
  interface Options {
    formatCodeSettings?: FormatCodeSettings;
  }

  // todo: more tests

  describe(nameof<NamedImportExportSpecifierStructurePrinter>("printText"), () => {
    function doTest(
      structure: OptionalKind<ImportSpecifierStructure> | OptionalKind<ExportSpecifierStructure>,
      expectedOutput: string,
      options: Options = {},
    ) {
      const { writer, factory } = getStructureFactoryAndWriter(options.formatCodeSettings);
      factory.forNamedImportExportSpecifier().printText(writer, structure);
      expect(writer.toString()).to.equal(expectedOutput);
    }

    it("should write with type only", () => {
      doTest({ name: "test", isTypeOnly: true }, "type test");
    });

    it("should write with alias", () => {
      doTest({ name: "test", alias: "alias" }, "test as alias");
    });

    it("should not write alias if it's empty", () => {
      doTest({ name: "test", alias: "" }, "test");
    });

    it("should not write alias if it's whitespace", () => {
      doTest({ name: "test", alias: "  \n" }, "test");
    });

    it("should write docs before type only export specifier", () => {
      doTest({ docs: [{ description: "Test" }], name: "test", alias: "alias", isTypeOnly: true }, "/** Test */\n    type test as alias");
    });
  });

  describe(nameof<NamedImportExportSpecifierStructurePrinter>("printTextsWithBraces"), () => {
    function doTest(
      structures: (OptionalKind<ImportSpecifierStructure> | OptionalKind<ExportSpecifierStructure>)[],
      expectedOutput: string,
      options: Options = {},
    ) {
      const { writer, factory } = getStructureFactoryAndWriter(options.formatCodeSettings);
      factory.forNamedImportExportSpecifier().printTextsWithBraces(writer, structures);
      expect(writer.toString()).to.equal(expectedOutput);
    }

    it("should write with queued child identation", () => {
      doTest([{ name: "test\n", alias: "test2" }], `{ test\n    as test2 }`);
    });

    it("should write mixed export specifiers with and without docs", () => {
      doTest(
        [{ name: "a" }, { docs: [{ description: "Doc for b" }], name: "b", isTypeOnly: true }, { name: "c", alias: "d" }],
        `{ a, /** Doc for b */\n    type b, c as d }`,
      );
    });
  });
});
