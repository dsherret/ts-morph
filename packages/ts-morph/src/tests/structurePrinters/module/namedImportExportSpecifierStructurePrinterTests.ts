import { nameof } from "@ts-morph/common";
import { expect } from "chai";
import { CodeBlockWriter } from "../../../codeBlockWriter";
import { FormatCodeSettings } from "../../../compiler";
import { NamedImportExportSpecifierStructurePrinter, NamedImportExportSpecifierStructureToTextItem } from "../../../structurePrinters";
import { ExportSpecifierStructure, ImportSpecifierStructure, OptionalKind, StructureKind } from "../../../structures";
import { getStructureFactoryAndWriter } from "../../testHelpers";

describe("NamedImportExportSpecifierStructurePrinter", () => {
  interface Options {
    formatCodeSettings?: FormatCodeSettings;
    useSingleQuote?: boolean;
    allowStringLiteralAlias?: boolean;
  }

  // todo: more tests

  describe(nameof<NamedImportExportSpecifierStructurePrinter>("printText"), () => {
    function doTest(
      structure: OptionalKind<ImportSpecifierStructure> | OptionalKind<ExportSpecifierStructure>,
      expectedOutput: string,
      options: Options = {},
    ) {
      const { writer: defaultWriter, factory } = getStructureFactoryAndWriter(options.formatCodeSettings);
      const writer = options.useSingleQuote ? new CodeBlockWriter({ useSingleQuote: true }) : defaultWriter;
      const printer = options.allowStringLiteralAlias == null
        ? factory.forNamedImportExportSpecifier()
        : factory.forNamedImportExportSpecifier({ allowStringLiteralAlias: options.allowStringLiteralAlias });
      printer.printText(writer, structure);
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

    it("should auto-quote invalid module export names while preserving keywords and string literals", () => {
      doTest({ name: "a-b", alias: "alias" }, `"a-b" as alias`);
      doTest({ name: "123", alias: "alias" }, `"123" as alias`);
      doTest({ name: "#foo", alias: "alias" }, `"#foo" as alias`);
      doTest({ name: "[x]", alias: "alias" }, `"[x]" as alias`);
      doTest({ name: "default", alias: "alias" }, `default as alias`);
      doTest({ name: `"a-b"`, alias: `"c-d"` }, `"a-b" as "c-d"`);
      doTest({ name: "a-b", alias: "c-d" }, `"a-b" as "c-d"`);
      doTest({ name: "a-b", alias: "123" }, `"a-b" as "123"`);
      doTest({ name: "a-b", alias: "default" }, `"a-b" as default`);
      doTest({ name: "a-b", alias: "c-d" }, `'a-b' as 'c-d'`, { useSingleQuote: true });
      doTest({ kind: StructureKind.ImportSpecifier, name: "a-b", alias: "alias" }, `"a-b" as alias`);
      doTest({ kind: StructureKind.ImportSpecifier, name: "a-b", alias: "c-d" }, `"a-b" as c-d`);
      doTest({ name: "a-b", alias: "c-d" }, `"a-b" as c-d`, { allowStringLiteralAlias: false });
    });
  });

  describe(nameof<NamedImportExportSpecifierStructurePrinter>("printTextsWithBraces"), () => {
    function doTest(
      structures: NamedImportExportSpecifierStructureToTextItem[],
      expectedOutput: string,
      options: Options = {},
    ) {
      const { writer, factory } = getStructureFactoryAndWriter(options.formatCodeSettings);
      factory.forNamedImportExportSpecifier().printTextsWithBraces(writer, structures);
      expect(writer.toString()).to.equal(expectedOutput);
    }

    it("should write with queued child indentation", () => {
      doTest(["test\nas test2"], `{ test\n    as test2 }`);
      doTest([writer => writer.writeLine("test").write("as test2")], `{ test\n    as test2 }`);
    });

    it("should quote specifier names containing newlines", () => {
      doTest([{ name: "test\n", alias: "test2" }], `{ "test\\n\\\n" as test2 }`);
    });

    it("should write mixed export specifiers with and without docs", () => {
      doTest(
        [{ name: "a" }, { docs: [{ description: "Doc for b" }], name: "b", isTypeOnly: true }, { name: "c", alias: "d" }],
        `{ a, /** Doc for b */\n    type b, c as d }`,
      );
    });
  });
});
