import { CodeBlockWriter } from "../../codeBlockWriter";
import { OptionalKind, PropertyDeclarationStructure } from "../../structures";
import { WriterUtils } from "../../utils";
import { NewLineFormattingStructuresPrinter } from "../formatting";
import { NodePrinter } from "../NodePrinter";

const ALLOW_PRIVATE_IDENTIFIER_OPTIONS = { allowPrivateIdentifier: true } as const;

export class PropertyDeclarationStructurePrinter extends NodePrinter<OptionalKind<PropertyDeclarationStructure>> {
  readonly #multipleWriter = new NewLineFormattingStructuresPrinter(this);

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<PropertyDeclarationStructure>> | undefined) {
    this.#multipleWriter.printText(writer, structures);
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<PropertyDeclarationStructure>) {
    if (structure.docs != null && structure.docs.length > 0)
      this.factory.forJSDoc().printDocs(writer, structure.docs);
    if (structure.decorators != null && structure.decorators.length > 0)
      this.factory.forDecorator().printTexts(writer, structure.decorators);

    this.factory.forModifierableNode().printText(writer, structure);
    WriterUtils.writePropertyName(writer, structure.name, ALLOW_PRIVATE_IDENTIFIER_OPTIONS);
    writer.conditionalWrite(structure.hasQuestionToken, "?");
    writer.conditionalWrite(structure.hasExclamationToken && !structure.hasQuestionToken, "!");
    if (structure.type != null)
      this.factory.forTypedNode(":").printText(writer, structure);
    if (structure.initializer != null)
      this.factory.forInitializerExpressionableNode().printText(writer, structure);
    writer.write(";");
  }
}
