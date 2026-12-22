import { CodeBlockWriter } from "../../../codeBlockWriter";
import { StructurePrinterFactory } from "../../../factories";
import { OptionalKind, PropertyAssignmentStructure } from "../../../structures";
import { isAsciiIdentifier, printTextFromStringOrWriter, WriterUtils } from "../../../utils";
import { isSingleLineText } from "../../helpers";
import { NodePrinter } from "../../NodePrinter";

export class PropertyAssignmentStructurePrinter extends NodePrinter<OptionalKind<PropertyAssignmentStructure>> {
  #jsDocPrinter: ReturnType<StructurePrinterFactory["forJSDoc"]> | undefined;

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<PropertyAssignmentStructure>) {
    if (structure.docs != null && structure.docs.length > 0)
      (this.#jsDocPrinter ??= this.factory.forJSDoc()).printDocs(writer, structure.docs);
    const { name, initializer } = structure;
    if (isAsciiIdentifier(name) && typeof initializer === "string" && isSingleLineText(initializer)) {
      writer.write(`${name}: ${initializer}`);
      return;
    }
    writer.hangingIndent(() => {
      WriterUtils.writePropertyName(writer, name);
      writer.write(": ");
      printTextFromStringOrWriter(writer, initializer);
    });
  }
}
