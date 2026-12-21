import { StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { IndexSignatureDeclarationStructure, OptionalKind } from "../../structures";
import { NewLineFormattingStructuresPrinter } from "../formatting";
import { NodePrinter } from "../NodePrinter";

export class IndexSignatureDeclarationStructurePrinter extends NodePrinter<OptionalKind<IndexSignatureDeclarationStructure>> {
  readonly #multipleWriter = new NewLineFormattingStructuresPrinter(this);

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<IndexSignatureDeclarationStructure>> | undefined) {
    this.#multipleWriter.printText(writer, structures);
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<IndexSignatureDeclarationStructure>) {
    if (structure.docs != null && structure.docs.length > 0)
      this.factory.forJSDoc().printDocs(writer, structure.docs);
    this.factory.forModifierableNode().printText(writer, structure);
    const keyTypeText = structure.keyType != null ? this.getText(writer, structure.keyType) : undefined;
    writer.hangingIndent(() => {
      writer.write(`[${structure.keyName || "key"}: ${StringUtils.isNullOrWhitespace(keyTypeText) ? "string" : keyTypeText}]`);
    });
    if (structure.returnType != null)
      this.factory.forReturnTypedNode().printText(writer, structure);
    writer.write(";");
  }
}
