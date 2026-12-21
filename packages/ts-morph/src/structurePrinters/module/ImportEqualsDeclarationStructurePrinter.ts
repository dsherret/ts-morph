import { errors } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { ImportEqualsDeclarationStructure, OptionalKind } from "../../structures";
import { NewLineFormattingStructuresPrinter } from "../formatting";
import { NodePrinter } from "../NodePrinter";

export class ImportEqualsDeclarationStructurePrinter extends NodePrinter<OptionalKind<ImportEqualsDeclarationStructure>> {
  readonly #multipleWriter = new NewLineFormattingStructuresPrinter(this);

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<ImportEqualsDeclarationStructure>> | undefined) {
    this.#multipleWriter.printText(writer, structures);
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<ImportEqualsDeclarationStructure>) {
    if (structure.isDefaultExport)
      throw new errors.InvalidOperationError("An import equals declaration cannot have a default export modifier.");

    if (structure.docs != null && structure.docs.length > 0)
      this.factory.forJSDoc().printDocs(writer, structure.docs);
    writer.conditionalWrite(structure.isExported, "export ");
    writer.write("import ");
    writer.conditionalWrite(structure.isTypeOnly, "type ");
    writer.write(`${structure.name} = `);
    writer.write(this.getTextWithQueuedChildIndentation(writer, structure.moduleReference));
    writer.write(";");
  }
}
