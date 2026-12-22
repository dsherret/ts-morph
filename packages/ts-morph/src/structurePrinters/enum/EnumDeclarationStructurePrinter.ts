import { CodeBlockWriter } from "../../codeBlockWriter";
import { EnumDeclarationStructure, OptionalKind } from "../../structures";
import { BlankLineFormattingStructuresPrinter } from "../formatting";
import { NodePrinter } from "../NodePrinter";

export class EnumDeclarationStructurePrinter extends NodePrinter<OptionalKind<EnumDeclarationStructure>> {
  readonly #multipleWriter = new BlankLineFormattingStructuresPrinter(this);

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<EnumDeclarationStructure>> | undefined) {
    this.#multipleWriter.printText(writer, structures);
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<EnumDeclarationStructure>) {
    if (structure.docs != null && structure.docs.length > 0)
      this.factory.forJSDoc().printDocs(writer, structure.docs);
    this.factory.forModifierableNode().printText(writer, structure);
    writer.conditionalWrite(structure.isConst, "const ");
    if (structure.members == null || structure.members.length === 0)
      writer.write(`enum ${structure.name} `).inlineBlock();
    else {
      writer.write(`enum ${structure.name} `).inlineBlock(() => {
        this.factory.forEnumMember().printTexts(writer, structure.members);
      });
    }
  }
}
