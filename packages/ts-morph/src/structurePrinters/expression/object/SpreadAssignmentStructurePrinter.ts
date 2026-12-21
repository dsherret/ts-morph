import { CodeBlockWriter } from "../../../codeBlockWriter";
import { OptionalKind, SpreadAssignmentStructure } from "../../../structures";
import { printTextFromStringOrWriter } from "../../../utils";
import { NodePrinter } from "../../NodePrinter";

export class SpreadAssignmentStructurePrinter extends NodePrinter<OptionalKind<SpreadAssignmentStructure>> {
  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<SpreadAssignmentStructure>) {
    if (structure.docs != null && structure.docs.length > 0)
      this.factory.forJSDoc().printDocs(writer, structure.docs);
    writer.hangingIndent(() => {
      writer.write("...");
      printTextFromStringOrWriter(writer, structure.expression);
    });
  }
}
