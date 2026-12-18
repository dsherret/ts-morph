import { CodeBlockWriter } from "../../../codeBlockWriter";
import { OptionalKind, PropertyAssignmentStructure } from "../../../structures";
import { printTextFromStringOrWriter } from "../../../utils";
import { NodePrinter } from "../../NodePrinter";

export class PropertyAssignmentStructurePrinter extends NodePrinter<OptionalKind<PropertyAssignmentStructure>> {
  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<PropertyAssignmentStructure>) {
    this.factory.forJSDoc().printDocs(writer, structure.docs);
    writer.hangingIndent(() => {
      writer.write(`${structure.name}: `);
      printTextFromStringOrWriter(writer, structure.initializer);
    });
  }
}
