import { nameof } from "@ts-morph/common";
import { expect } from "chai";
import { FormatCodeSettings } from "../../../compiler";
import { InterfaceDeclarationStructurePrinter } from "../../../structurePrinters";
import { InterfaceDeclarationStructure, OptionalKind } from "../../../structures";
import { getStructureFactoryAndWriter } from "../../testHelpers";

describe("InterfaceDeclarationStructurePrinter", () => {
  interface Options {
    formatCodeSettings?: FormatCodeSettings;
  }

  function doTest(structure: OptionalKind<InterfaceDeclarationStructure>, expectedOutput: string, options: Options = {}) {
    const { writer, factory } = getStructureFactoryAndWriter(options.formatCodeSettings);
    factory.forInterfaceDeclaration().printText(writer, structure);
    expect(writer.toString()).to.equal(expectedOutput);
  }

  // todo: more tests

  describe(nameof<InterfaceDeclarationStructurePrinter>("printText"), () => {
    describe("implements", () => {
      it("should write extends", () => {
        doTest({ name: "I", extends: ["Base1", writer => writer.write("Base2")] }, `interface I extends Base1, Base2 {\n}`);
      });

      it("should write with a writer with queued child indentation", () => {
        doTest({ name: "I", extends: writer => writer.writeLine("Base1,").write("Base2") }, `interface I extends Base1,\n    Base2 {\n}`);
      });

      it("should not write if empty", () => {
        doTest({ name: "I", extends: _ => {} }, `interface I {\n}`);
      });
    });

    describe("props and methods", () => {
      it("should quote invalid property and method names while preserving valid ones", () => {
        doTest(
          {
            name: "I",
            properties: [
              { name: "prop", type: "string" },
              { name: "prop-1", type: "string" },
              { name: "default", type: "number" },
              { name: "0", type: "boolean" },
              { name: "'quoted'", type: "string" },
              { name: "[Symbol.toStringTag]", type: "string" },
              { name: "#fff", type: "string" },
            ],
            methods: [
              { name: "method" },
              { name: "method-1" },
              { name: "[Symbol.iterator]" },
              { name: "#m" },
            ],
            getAccessors: [
              { name: "get-1", returnType: "string" },
              { name: "#get", returnType: "string" },
              { name: "[key]", returnType: "string" },
            ],
            setAccessors: [
              { name: "set-1", parameters: [{ name: "v", type: "string" }] },
              { name: "#set", parameters: [{ name: "v", type: "string" }] },
            ],
          },
          `interface I {
    get "get-1"(): string;
    get "#get"(): string;
    get [key](): string;
    set "set-1"(v: string);
    set "#set"(v: string);
    prop: string;
    "prop-1": string;
    default: number;
    0: boolean;
    'quoted': string;
    [Symbol.toStringTag]: string;
    "#fff": string;
    method();
    "method-1"();
    [Symbol.iterator]();
    "#m"();
}`,
        );
      });
    });
  });
});
