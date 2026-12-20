import { CodeBlockWriter } from "../../codeBlockWriter";
import { JsxAttributeStructure, JsxElementStructure, JsxSpreadAttributeStructure, OptionalKind } from "../../structures";
import { NodePrinter } from "../NodePrinter";
import { printJsxBody } from "./printJsxBody";

export class JsxElementStructurePrinter extends NodePrinter<OptionalKind<JsxElementStructure>> {
  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<JsxElementStructure>) {
    writer.hangingIndent(() => {
      writer.write(`<${structure.name}`);
      if (structure.typeArguments != null && structure.typeArguments.length > 0)
        writer.write(`<${structure.typeArguments.join(", ")}>`);
      if (structure.attributes)
        this.#printAttributes(writer, structure.attributes);
      writer.write(">");
    });

    printJsxBody(writer, this.factory, structure);

    writer.write(`</${structure.name}>`);
  }

  #printAttributes(writer: CodeBlockWriter, attributes: ReadonlyArray<OptionalKind<JsxAttributeStructure> | JsxSpreadAttributeStructure>) {
    const attributePrinter = this.factory.forJsxAttributeDecider();
    for (const attrib of attributes) {
      writer.space();
      attributePrinter.printText(writer, attrib);
    }
  }
}
