import { CodeBlockWriter } from "../../codeBlockWriter";
import { OptionalKind, PropertySignatureStructure } from "../../structures";
import { WriterUtils } from "../../utils";
import { NewLineFormattingStructuresPrinter } from "../formatting";
import { NodePrinter } from "../NodePrinter";

export class PropertySignatureStructurePrinter extends NodePrinter<OptionalKind<PropertySignatureStructure>> {
  readonly #multipleWriter = new NewLineFormattingStructuresPrinter(this);

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<PropertySignatureStructure>> | undefined) {
    this.#multipleWriter.printText(writer, structures);
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<PropertySignatureStructure>) {
    if (structure.docs != null && structure.docs.length > 0)
      this.factory.forJSDoc().printDocs(writer, structure.docs);
    this.factory.forModifierableNode().printText(writer, structure);
    WriterUtils.writePropertyName(writer, structure.name);
    writer.conditionalWrite(structure.hasQuestionToken, "?");
    if (structure.type != null)
      this.factory.forTypedNode(":").printText(writer, structure);
    // why would someone write an initializer? I guess let them do it...
    if (structure.initializer != null)
      this.factory.forInitializerExpressionableNode().printText(writer, structure);
    writer.write(";");
  }
}
