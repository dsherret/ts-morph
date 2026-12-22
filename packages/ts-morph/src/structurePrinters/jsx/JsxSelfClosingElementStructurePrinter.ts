import { CodeBlockWriter } from "../../codeBlockWriter";
import { JsxAttributeStructure, JsxSelfClosingElementStructure, JsxSpreadAttributeStructure, OptionalKind } from "../../structures";
import { NodePrinter } from "../NodePrinter";

export class JsxSelfClosingElementStructurePrinter extends NodePrinter<OptionalKind<JsxSelfClosingElementStructure>> {
  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<JsxSelfClosingElementStructure>) {
    writer.hangingIndent(() => {
      writer.write(`<${structure.name}`);
      if (structure.typeArguments != null && structure.typeArguments.length > 0)
        writer.write(`<${structure.typeArguments.join(", ")}>`);
      if (structure.attributes)
        this.#printAttributes(writer, structure.attributes);

      writer.write(" />");
    });
  }

  #printAttributes(writer: CodeBlockWriter, attributes: ReadonlyArray<OptionalKind<JsxAttributeStructure> | JsxSpreadAttributeStructure>) {
    const attributePrinter = this.factory.forJsxAttributeDecider();
    for (const attrib of attributes) {
      writer.space();
      attributePrinter.printText(writer, attrib);
    }
  }
}
