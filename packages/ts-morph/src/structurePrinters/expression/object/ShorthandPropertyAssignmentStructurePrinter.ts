import { CodeBlockWriter } from "../../../codeBlockWriter";
import { OptionalKind, ShorthandPropertyAssignmentStructure } from "../../../structures";
import { NodePrinter } from "../../NodePrinter";

export class ShorthandPropertyAssignmentStructurePrinter extends NodePrinter<OptionalKind<ShorthandPropertyAssignmentStructure>> {
  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<ShorthandPropertyAssignmentStructure>) {
    if (structure.docs != null && structure.docs.length > 0)
      this.factory.forJSDoc().printDocs(writer, structure.docs);
    writer.write(structure.name);
  }
}
