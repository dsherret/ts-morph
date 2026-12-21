import { StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { FunctionDeclarationOverloadStructure, FunctionDeclarationStructure, OptionalKind } from "../../structures";
import { withStructureDefaults } from "../../utils";
import { NodePrinter } from "../NodePrinter";

const NON_AMBIENT_OPTIONS = { isAmbient: false } as const;

export class FunctionDeclarationStructurePrinter extends NodePrinter<OptionalKind<FunctionDeclarationStructure>> {
  readonly #options: { isAmbient: boolean };

  constructor(factory: StructurePrinterFactory, options: { isAmbient: boolean }) {
    super(factory);
    this.#options = options;
  }

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<FunctionDeclarationStructure>> | undefined) {
    if (structures == null)
      return;

    for (let i = 0; i < structures.length; i++) {
      const currentStructure = structures[i];
      if (i > 0) {
        const previousStructure = structures[i - 1];
        if (this.#options.isAmbient || previousStructure.hasDeclareKeyword && currentStructure.hasDeclareKeyword)
          writer.newLine();
        else
          writer.blankLine();
      }

      this.printText(writer, currentStructure);
    }
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<FunctionDeclarationStructure>) {
    // read once because the name may be a getter that returns different values
    const name = structure.name;
    const overloads = structure.overloads;
    if (overloads != null && overloads.length > 0) {
      // all the overloads need to have similar properties as the implementation
      const defaults = {
        hasDeclareKeyword: structure.hasDeclareKeyword,
        isExported: structure.isExported,
        isDefaultExport: structure.isDefaultExport,
      };
      for (let i = 0; i < overloads.length; i++) {
        this.printOverload(writer, name, withStructureDefaults(overloads[i], defaults));
        writer.newLine();
      }
    }
    this.#printHeader(writer, name, structure);
    if (this.#options.isAmbient || structure.hasDeclareKeyword)
      writer.write(";");
    else {
      const statements = structure.statements;
      if (statements == null || (Array.isArray(statements) && statements.length === 0))
        writer.space().inlineBlock();
      else {
        writer.space().inlineBlock(() => {
          this.factory.forStatementedNode(NON_AMBIENT_OPTIONS).printText(writer, structure);
        });
      }
    }
  }

  printOverload(writer: CodeBlockWriter, name: string | undefined, structure: OptionalKind<FunctionDeclarationOverloadStructure>) {
    this.printLeadingTrivia(writer, structure);
    this.#printHeader(writer, name, structure);
    writer.write(";");
    this.printTrailingTrivia(writer, structure);
  }

  #printHeader(
    writer: CodeBlockWriter,
    name: string | undefined,
    structure: OptionalKind<FunctionDeclarationOverloadStructure> | OptionalKind<FunctionDeclarationStructure>,
  ) {
    if (structure.docs != null && structure.docs.length > 0)
      this.factory.forJSDoc().printDocs(writer, structure.docs);

    this.factory.forModifierableNode().printText(writer, structure);
    writer.write("function");
    writer.conditionalWrite(structure.isGenerator, "*");
    if (!StringUtils.isNullOrWhitespace(name))
      writer.write(` ${name}`);
    if (structure.typeParameters != null && structure.typeParameters.length > 0)
      this.factory.forTypeParameterDeclaration().printTextsWithBrackets(writer, structure.typeParameters);
    this.factory.forParameterDeclaration().printTextsWithParenthesis(writer, structure.parameters);
    if (structure.returnType != null)
      this.factory.forReturnTypedNode().printText(writer, structure);
  }
}
