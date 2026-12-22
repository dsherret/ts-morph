import { errors, nameof } from "@ts-morph/common";
import { expect } from "chai";
import { CodeBlockWriter } from "../../../codeBlockWriter";
import { FormatCodeSettings } from "../../../compiler";
import { ImportEqualsDeclarationStructurePrinter } from "../../../structurePrinters";
import { ImportEqualsDeclarationStructure, OptionalKind } from "../../../structures";
import { getStructureFactoryAndWriter } from "../../testHelpers";

describe("ImportEqualsDeclarationStructurePrinter", () => {
  interface Options {
    formatCodeSettings?: FormatCodeSettings;
    useSingleQuote?: boolean;
  }

  function doTest(structure: OptionalKind<ImportEqualsDeclarationStructure>, expectedOutput: string, options: Options = {}) {
    const { writer: defaultWriter, factory } = getStructureFactoryAndWriter(options.formatCodeSettings);
    const writer = options.useSingleQuote ? new CodeBlockWriter({ useSingleQuote: true }) : defaultWriter;
    factory.forImportEqualsDeclaration().printText(writer, structure);
    expect(writer.toString()).to.equal(expectedOutput);
  }

  function doTextsTest(structures: ReadonlyArray<OptionalKind<ImportEqualsDeclarationStructure>>, expectedOutput: string, options: Options = {}) {
    const { writer: defaultWriter, factory } = getStructureFactoryAndWriter(options.formatCodeSettings);
    const writer = options.useSingleQuote ? new CodeBlockWriter({ useSingleQuote: true }) : defaultWriter;
    factory.forImportEqualsDeclaration().printTexts(writer, structures);
    expect(writer.toString()).to.equal(expectedOutput);
  }

  describe(nameof<ImportEqualsDeclarationStructurePrinter>("printText"), () => {
    it("should write an entity name reference", () => {
      doTest({ name: "foo", moduleReference: "Namespace.Test" }, "import foo = Namespace.Test;");
    });

    it("should write an external module reference", () => {
      doTest({ name: "foo", moduleReference: `require("./foo")` }, `import foo = require("./foo");`);
    });

    it("should write with a writer function respecting queued child indentation and quote style", () => {
      doTest(
        { name: "foo", moduleReference: writer => writer.write("require(").quote("./foo").write(")") },
        `import foo = require("./foo");`,
      );
      doTest(
        { name: "foo", moduleReference: writer => writer.write("require(").quote("./foo").write(")") },
        `import foo = require('./foo');`,
        { useSingleQuote: true },
      );
      doTest(
        { name: "foo", moduleReference: writer => writer.writeLine("Namespace.").write("Test") },
        "import foo = Namespace.\n    Test;",
      );
    });

    it("should write exported, type-only, docs, and trivia", () => {
      doTest({ name: "foo", moduleReference: "A.B", isExported: true }, "export import foo = A.B;");
      doTest({ name: "foo", moduleReference: "A.B", isTypeOnly: true }, "import type foo = A.B;");
      doTest({ name: "foo", moduleReference: "A.B", isExported: true, isTypeOnly: true }, "export import type foo = A.B;");
      doTest(
        {
          docs: [{ description: "Doc" }],
          isExported: true,
          isTypeOnly: true,
          name: "foo",
          moduleReference: `require("./foo")`,
          leadingTrivia: "// before\n",
          trailingTrivia: " // after",
        },
        `// before\n/** Doc */\nexport import type foo = require("./foo"); // after`,
      );
    });

    it("should throw when isDefaultExport is true", () => {
      const { writer, factory } = getStructureFactoryAndWriter();
      expect(() =>
        factory.forImportEqualsDeclaration().printText(writer, {
          name: "foo",
          moduleReference: "A.B",
          isDefaultExport: true,
        })
      ).to.throw(errors.InvalidOperationError, "An import equals declaration cannot have a default export modifier.");
    });
  });

  describe(nameof<ImportEqualsDeclarationStructurePrinter>("printTexts"), () => {
    it("should print multiple declarations separated by newlines", () => {
      doTextsTest(
        [
          { name: "a", moduleReference: `require("./a")` },
          { isExported: true, isTypeOnly: true, name: "b", moduleReference: "Ns.B" },
        ],
        `import a = require("./a");\nexport import type b = Ns.B;`,
      );
    });
  });
});
