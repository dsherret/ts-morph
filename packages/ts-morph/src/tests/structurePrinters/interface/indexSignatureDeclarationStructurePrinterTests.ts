import { nameof } from "@ts-morph/common";
import { expect } from "chai";
import { FormatCodeSettings } from "../../../compiler";
import { IndexSignatureDeclarationStructurePrinter } from "../../../structurePrinters";
import { Writers } from "../../../structurePrinters/Writers";
import { IndexSignatureDeclarationStructure, OptionalKind } from "../../../structures";
import { getStructureFactoryAndWriter } from "../../testHelpers";

describe("IndexSignatureDeclarationStructurePrinter", () => {
  interface Options {
    formatCodeSettings?: FormatCodeSettings;
  }

  function doTest(structure: OptionalKind<IndexSignatureDeclarationStructure>, expectedOutput: string, options: Options = {}) {
    const { writer, factory } = getStructureFactoryAndWriter(options.formatCodeSettings);
    factory.forIndexSignatureDeclaration().printText(writer, structure);
    expect(writer.toString()).to.equal(expectedOutput);
  }

  describe(nameof<IndexSignatureDeclarationStructurePrinter>("printText"), () => {
    it("should write defaults when keyName and keyType are undefined", () => {
      doTest({ returnType: "any" }, `[key: string]: any;`);
    });

    it("should write keyType when providing a string", () => {
      doTest({ keyName: "prop", keyType: "number", returnType: "boolean" }, `[prop: number]: boolean;`);
    });

    it("should write keyType when providing a writer", () => {
      doTest({ keyType: writer => writer.write("symbol"), returnType: "unknown" }, `[key: symbol]: unknown;`);
    });

    it("should write keyType with Writers.unionType", () => {
      doTest({ keyType: Writers.unionType("string", "number"), returnType: "any" }, `[key: string | number]: any;`);
    });

    it("should write multi-line keyType with hanging indentation", () => {
      doTest(
        { keyType: writer => writer.writeLine("string |").write("number"), returnType: "Date" },
        `[key: string |\n    number]: Date;`,
      );
    });

    it("should default keyType to string when empty or whitespace", () => {
      doTest({ keyType: "", returnType: "any" }, `[key: string]: any;`);
      doTest({ keyType: "   ", returnType: "any" }, `[key: string]: any;`);
      doTest({ keyType: () => {}, returnType: "any" }, `[key: string]: any;`);
      doTest({ keyType: writer => writer.write(" \n "), returnType: "any" }, `[key: string]: any;`);
    });
  });
});
