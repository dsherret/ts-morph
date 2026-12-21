import { errors } from "@ts-morph/common";
import { expect } from "chai";
import { CodeBlockWriter } from "../../../codeBlockWriter";
import { FormatCodeSettings } from "../../../compiler";
import { ImportDeclarationStructure, OptionalKind } from "../../../structures";
import { getStructureFactoryAndWriter } from "../../testHelpers";

describe("ImportDeclarationStructurePrinter", () => {
  function doTest(
    structure: OptionalKind<ImportDeclarationStructure>,
    expectedOutput: string,
    formatCodeSettings?: FormatCodeSettings,
    options?: { useSingleQuote?: boolean },
  ) {
    const { writer: defaultWriter, factory } = getStructureFactoryAndWriter(formatCodeSettings);
    const writer = options?.useSingleQuote ? new CodeBlockWriter({ useSingleQuote: true }) : defaultWriter;
    factory.forImportDeclaration().printText(writer, structure);
    expect(writer.toString()).to.equal(expectedOutput);
  }

  function doThrowTest(structure: OptionalKind<ImportDeclarationStructure>, expectedMessage: string, formatCodeSettings?: FormatCodeSettings) {
    const { writer, factory } = getStructureFactoryAndWriter(formatCodeSettings);
    expect(() => factory.forImportDeclaration().printText(writer, structure)).to.throw(errors.InvalidOperationError, expectedMessage);
  }

  // todo: more tests in the future

  describe("type only imports", () => {
    it("should write a type only import", () => {
      doTest({ isTypeOnly: true, namedImports: ["test"], moduleSpecifier: "test" }, `import type { test } from "test";`);
    });
  });

  describe("deferred imports", () => {
    it("should write a deferred namespace import", () => {
      doTest({ isDeferred: true, namespaceImport: "ns", moduleSpecifier: "./mod" }, `import defer * as ns from "./mod";`);
      doTest({ isDeferred: true, isTypeOnly: false, namespaceImport: "ns", namedImports: [], moduleSpecifier: "./mod" }, `import defer * as ns from "./mod";`);
      doTest({ isDeferred: false, namespaceImport: "ns", moduleSpecifier: "./mod" }, `import * as ns from "./mod";`);
    });

    it("should write a deferred import with docs and attributes", () => {
      doTest(
        {
          docs: [{ description: "Lazy" }],
          isDeferred: true,
          namespaceImport: "ns",
          moduleSpecifier: "./mod",
          attributes: [{ name: "type", value: `"json"` }],
        },
        `/** Lazy */\nimport defer * as ns from "./mod" with {\n    type: "json"\n};`,
      );
    });

    it("should throw when both isTypeOnly and isDeferred are true", () => {
      doThrowTest(
        { isTypeOnly: true, isDeferred: true, namespaceImport: "ns", moduleSpecifier: "./mod" },
        "An import declaration cannot be both type-only and deferred.",
      );
      doThrowTest(
        { isTypeOnly: true, isDeferred: true, moduleSpecifier: "./mod" },
        "An import declaration cannot be both type-only and deferred.",
      );
    });

    it("should throw when isDeferred is true without a namespace import", () => {
      doThrowTest(
        { isDeferred: true, moduleSpecifier: "./mod" },
        "A deferred import declaration must have a namespace import.",
      );
      doThrowTest(
        { isDeferred: true, namespaceImport: "  ", moduleSpecifier: "./mod" },
        "A deferred import declaration must have a namespace import.",
      );
      doThrowTest(
        { isDeferred: true, defaultImport: "foo", moduleSpecifier: "./mod" },
        "A deferred import declaration must have a namespace import.",
      );
      doThrowTest(
        { isDeferred: true, namedImports: ["foo"], moduleSpecifier: "./mod" },
        "A deferred import declaration must have a namespace import.",
      );
      doThrowTest(
        { isDeferred: true, namedImports: writer => writer.write("foo"), moduleSpecifier: "./mod" },
        "A deferred import declaration must have a namespace import.",
      );
      doThrowTest(
        { isDeferred: true, namedImports: (...args) => args[0].write("foo"), moduleSpecifier: "./mod" },
        "A deferred import declaration must have a namespace import.",
      );
    });

    it("should throw when isDeferred is combined with defaultImport or namedImports", () => {
      doThrowTest(
        { isDeferred: true, defaultImport: "foo", namespaceImport: "ns", moduleSpecifier: "./mod" },
        "A deferred import declaration cannot have a default import.",
      );
      doThrowTest(
        { isDeferred: true, namespaceImport: "ns", namedImports: ["foo"], moduleSpecifier: "./mod" },
        "An import declaration cannot have both a namespace import and a named import.",
      );
      doThrowTest(
        { isDeferred: true, namespaceImport: "ns", namedImports: writer => writer.write("foo"), moduleSpecifier: "./mod" },
        "An import declaration cannot have both a namespace import and a named import.",
      );
      doThrowTest(
        { isDeferred: true, namespaceImport: "ns", namedImports: (...args) => args[0].write("foo"), moduleSpecifier: "./mod" },
        "An import declaration cannot have both a namespace import and a named import.",
      );
    });
  });

  describe("named imports writer function", () => {
    it("should write named imports with 1-arg and 0-arg writer functions", () => {
      doTest({ namedImports: writer => writer.write("foo"), moduleSpecifier: "./mod" }, `import { foo } from "./mod";`);
      doTest({ namedImports: (...args) => args[0].write("foo"), moduleSpecifier: "./mod" }, `import { foo } from "./mod";`);
    });
  });

  describe("namespace import", () => {
    it("should throw when specifying a namespace import and a named import", () => {
      doThrowTest(
        { namespaceImport: "t", namedImports: ["test"], moduleSpecifier: "test" },
        "An import declaration cannot have both a namespace import and a named import.",
      );
    });
  });

  describe("insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces", () => {
    it("should write named imports with surrounding spaces by default", () => {
      doTest({ namedImports: ["test"], moduleSpecifier: "test" }, `import { test } from "test";`);
    });

    it("should not write named imports with surrounding spaces when providing setting as false", () => {
      doTest(
        { namedImports: ["test"], moduleSpecifier: "test" },
        `import {test} from "test";`,
        { insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces: false },
      );
    });
  });

  describe("asserts clause", () => {
    it("should write", () => {
      doTest(
        { namedImports: ["test"], attributes: [{ name: "type", value: `"test"` }], moduleSpecifier: "test" },
        "import { test } from \"test\" with {\n    type: \"test\"\n};",
      );
    });

    it("should write the value as provided", () => {
      doTest(
        { namedImports: ["test"], attributes: [{ name: "type", value: "'test'" }], moduleSpecifier: "test" },
        "import { test } from \"test\" with {\n    type: 'test'\n};",
      );
    });

    it("should auto-quote invalid attribute names and named import names", () => {
      doTest(
        {
          namedImports: [{ name: "a-b", alias: "ab" }, { name: "default", alias: "def" }],
          attributes: [{ name: "my-attr", value: `"val"` }, { name: `"already"`, value: `"ok"` }],
          moduleSpecifier: "test",
        },
        `import { "a-b" as ab, default as def } from "test" with {\n    "my-attr": "val",\n    "already": "ok"\n};`,
      );
      doTest(
        {
          namedImports: [{ name: "a-b", alias: "ab" }],
          attributes: [{ name: "my-attr", value: `'val'` }],
          moduleSpecifier: "test",
        },
        `import { 'a-b' as ab } from 'test' with {\n    'my-attr': 'val'\n};`,
        undefined,
        { useSingleQuote: true },
      );
    });
  });

  describe("docs", () => {
    it("should write docs", () => {
      doTest(
        { docs: [{ description: "Test" }], namedImports: ["test"], moduleSpecifier: "test" },
        `/** Test */\nimport { test } from "test";`,
      );
    });
  });
});
