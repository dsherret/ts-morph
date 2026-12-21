import { CodeBlockWriter } from "../../../codeBlockWriter";
import { OptionalKind, PropertyAssignmentStructure } from "../../../structures";
import { printTextFromStringOrWriter, WriterUtils } from "../../../utils";
import { NodePrinter } from "../../NodePrinter";

export class PropertyAssignmentStructurePrinter extends NodePrinter<OptionalKind<PropertyAssignmentStructure>> {
  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<PropertyAssignmentStructure>) {
    if (structure.docs != null && structure.docs.length > 0)
      this.factory.forJSDoc().printDocs(writer, structure.docs);
    writer.hangingIndent(() => {
      WriterUtils.writePropertyName(writer, structure.name);
      writer.write(": ");
      printTextFromStringOrWriter(writer, structure.initializer);
    });
  }
}
