import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { ConstructorDeclarationOverloadStructure, ConstructorDeclarationStructure, OptionalKind } from "../../structures";
import { withStructureDefaults } from "../../utils";
import { NodePrinter } from "../NodePrinter";

export class ConstructorDeclarationStructurePrinter extends NodePrinter<OptionalKind<ConstructorDeclarationStructure>> {
  readonly #options: { isAmbient: boolean };

  constructor(factory: StructurePrinterFactory, options: { isAmbient: boolean }) {
    super(factory);
    this.#options = options;
  }

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<ConstructorDeclarationStructure>> | undefined) {
    // todo: move this code to a common printer similar to blank line formatting structure printer
    if (structures == null)
      return;

    for (let i = 0; i < structures.length; i++) {
      if (i > 0) {
        if (this.#options.isAmbient)
          writer.newLine();
        else
          writer.blankLine();
      }
      this.printText(writer, structures[i]);
    }
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<ConstructorDeclarationStructure>) {
    const overloads = structure.overloads;
    if (overloads != null && overloads.length > 0) {
      // all the overloads need to have the same scope as the implementation
      const defaults = { scope: structure.scope };
      for (let i = 0; i < overloads.length; i++) {
        this.printOverload(writer, withStructureDefaults(overloads[i], defaults));
        writer.newLine();
      }
    }
    this.#printHeader(writer, structure);
    if (this.#options.isAmbient)
      writer.write(";");
    else {
      const statements = structure.statements;
      if (statements == null || (Array.isArray(statements) && statements.length === 0))
        writer.space().inlineBlock();
      else {
        writer.space().inlineBlock(() => {
          this.factory.forStatementedNode(this.#options).printText(writer, structure);
        });
      }
    }
  }

  printOverload(writer: CodeBlockWriter, structure: OptionalKind<ConstructorDeclarationOverloadStructure>) {
    this.printLeadingTrivia(writer, structure);
    this.#printHeader(writer, structure);
    writer.write(";");
    this.printTrailingTrivia(writer, structure);
  }

  #printHeader(writer: CodeBlockWriter, structure: OptionalKind<ConstructorDeclarationStructure | ConstructorDeclarationOverloadStructure>) {
    if (structure.docs != null && structure.docs.length > 0)
      this.factory.forJSDoc().printDocs(writer, structure.docs);
    this.factory.forModifierableNode().printText(writer, structure);
    writer.write("constructor");
    if (structure.typeParameters != null && structure.typeParameters.length > 0)
      this.factory.forTypeParameterDeclaration().printTextsWithBrackets(writer, structure.typeParameters);
    this.factory.forParameterDeclaration().printTextsWithParenthesis(writer, structure.parameters);
  }
}
