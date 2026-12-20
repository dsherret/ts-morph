import { expect } from "chai";
import { CodeBlockWriter } from "../../../codeBlockWriter";
import { FormatCodeSettings } from "../../../compiler";
import { ExportDeclarationStructure, OptionalKind } from "../../../structures";
import { getStructureFactoryAndWriter } from "../../testHelpers";

describe("ExportDeclarationStructurePrinter", () => {
  function doTest(
    structure: OptionalKind<ExportDeclarationStructure>,
    expectedOutput: string,
    formatCodeSettings?: FormatCodeSettings,
    options?: { useSingleQuote?: boolean },
  ) {
    const { writer: defaultWriter, factory } = getStructureFactoryAndWriter(formatCodeSettings);
    const writer = options?.useSingleQuote ? new CodeBlockWriter({ useSingleQuote: true }) : defaultWriter;
    factory.forExportDeclaration().printText(writer, structure);
    expect(writer.toString()).to.equal(expectedOutput);
  }

  function doThrowTest(structure: OptionalKind<ExportDeclarationStructure>, expectedMessage: string, formatCodeSettings?: FormatCodeSettings) {
    const { writer, factory } = getStructureFactoryAndWriter(formatCodeSettings);
    expect(() => factory.forExportDeclaration().printText(writer, structure)).to.throw(expectedMessage);
  }

  // todo: more tests in the future

  describe("type only", () => {
    it("should write a type only export", () => {
      doTest({ isTypeOnly: true, namedExports: ["test"] }, "export type { test };");
    });
  });

  describe("namespace export", () => {
    it("should write a namespace export", () => {
      doTest({ namespaceExport: "ns", moduleSpecifier: "test" }, `export * as ns from "test";`);
    });

    it("should auto-quote invalid namespace export names and preserve keywords and string literals", () => {
      doTest({ namespaceExport: "a-b", moduleSpecifier: "test" }, `export * as "a-b" from "test";`);
      doTest({ namespaceExport: "123", moduleSpecifier: "test" }, `export * as "123" from "test";`);
      doTest({ namespaceExport: "default", moduleSpecifier: "test" }, `export * as default from "test";`);
      doTest({ namespaceExport: `"a-b"`, moduleSpecifier: "test" }, `export * as "a-b" from "test";`);
      doTest({ namespaceExport: "a-b", moduleSpecifier: "test" }, `export * as 'a-b' from 'test';`, undefined, { useSingleQuote: true });
    });

    it("should write an asterisk when empty", () => {
      doTest({ namespaceExport: "", moduleSpecifier: "test" }, `export * from "test";`);
    });

    it("should throw when specifying a namespace export and named exports", () => {
      doThrowTest(
        { namespaceExport: "ns", namedExports: ["test"], moduleSpecifier: "test" },
        "An export declaration cannot have both a namespace export and a named export",
      );
    });
  });

  describe("insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces", () => {
    it("should write named exports with surrounding spaces by default", () => {
      doTest({ namedExports: ["test"] }, "export { test };");
    });

    it("should not write named exports with surrounding spaces when providing setting as false", () => {
      doTest({ namedExports: ["test"] }, "export {test};", { insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces: false });
    });

    it("should write empty named exports with surrounding spaces by default", () => {
      doTest({}, "export { };");
    });

    it("should not write empty named exports with surrounding spaces by when providing setting as false", () => {
      doTest({}, "export {};", { insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces: false });
    });
  });

  describe("asserts clause", () => {
    it("should write", () => {
      doTest(
        { namedExports: ["test"], attributes: [{ name: "type", value: `"test"` }] },
        "export { test } with {\n    type: \"test\"\n};",
      );
    });

    it("should auto-quote invalid attribute names", () => {
      doTest(
        { namedExports: ["test"], attributes: [{ name: "my-attr", value: `"val"` }, { name: "123", value: `"num"` }, { name: "default", value: `"kw"` }] },
        `export { test } with {\n    "my-attr": "val",\n    "123": "num",\n    default: "kw"\n};`,
      );
      doTest(
        { namedExports: ["test"], attributes: [{ name: "my-attr", value: `'val'` }] },
        `export { test } with {\n    'my-attr': 'val'\n};`,
        undefined,
        { useSingleQuote: true },
      );
    });
  });

  describe("docs", () => {
    it("should write docs", () => {
      doTest(
        { docs: [{ description: "Test" }], namedExports: ["test"], moduleSpecifier: "test" },
        `/** Test */\nexport { test } from "test";`,
      );
    });
  });
});
