import { nameof } from "@ts-morph/common";
import { expect } from "chai";
import { FormatCodeSettings, Scope } from "../../../compiler";
import { PropertyDeclarationStructurePrinter } from "../../../structurePrinters";
import { OptionalKind, PropertyDeclarationStructure } from "../../../structures";
import { MakeRequired } from "../../../typings";
import { OptionalKindAndTrivia } from "../../compiler/testHelpers";
import { getStructureFactoryAndWriter } from "../../testHelpers";

describe("PropertyDeclarationStructurePrinter", () => {
  interface Options {
    formatCodeSettings?: FormatCodeSettings;
    isAmbient?: boolean;
  }

  function doTest(structure: OptionalKind<PropertyDeclarationStructure>, expectedOutput: string, options: Options = {}) {
    const { writer, factory } = getStructureFactoryAndWriter(options.formatCodeSettings);
    factory.forPropertyDeclaration().printText(writer, structure);
    expect(writer.toString()).to.equal(expectedOutput);
  }

  // todo: more tests

  describe(nameof<PropertyDeclarationStructurePrinter>("printText"), () => {
    it("should write a property when the structure has everything", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<PropertyDeclarationStructure>> = {
        decorators: [{ name: "dec" }],
        docs: [{ description: "test" }],
        hasExclamationToken: false,
        hasAccessorKeyword: true,
        hasQuestionToken: true,
        hasDeclareKeyword: true,
        hasOverrideKeyword: true,
        initializer: "5",
        isAbstract: true,
        isReadonly: true,
        isStatic: true,
        name: "prop",
        scope: Scope.Public,
        type: "number",
      };

      doTest(
        structure,
        [
          "/** test */",
          "@dec",
          "declare public static abstract override readonly accessor prop?: number = 5;",
        ].join("\n"),
      );
    });

    it("should not emit a double space before initializer when type ends with a space", () => {
      doTest({ name: "a", type: "string ", initializer: "1" }, "a: string = 1;");

      const { writer: propSigWriter, factory: propSigFactory } = getStructureFactoryAndWriter();
      propSigFactory.forPropertySignature().printText(propSigWriter, { name: "a", type: "string ", initializer: "1" });
      expect(propSigWriter.toString()).to.equal("a: string = 1;");

      const { writer: varWriter, factory: varFactory } = getStructureFactoryAndWriter();
      varFactory.forVariableDeclaration().printText(varWriter, { name: "a ", initializer: "1" });
      expect(varWriter.toString()).to.equal("a = 1");

      const { writer: varTypeWriter, factory: varTypeFactory } = getStructureFactoryAndWriter();
      varTypeFactory.forVariableDeclaration().printText(varTypeWriter, { name: "a", type: "string ", initializer: "1" });
      expect(varTypeWriter.toString()).to.equal("a: string = 1");
    });
  });
});
