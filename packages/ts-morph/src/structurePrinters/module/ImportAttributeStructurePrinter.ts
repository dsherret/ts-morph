import { StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { ImportAttributeStructure, OptionalKind } from "../../structures";
import { WriterUtils } from "../../utils";
import { CommaNewLineSeparatedStructuresPrinter, CommaSeparatedStructuresPrinter } from "../formatting";
import { NodePrinter } from "../NodePrinter";

export class ImportAttributeStructurePrinter extends NodePrinter<OptionalKind<ImportAttributeStructure>> {
  readonly #multipleWriter = new CommaNewLineSeparatedStructuresPrinter(this);
  readonly #inlineMultipleWriter = new CommaSeparatedStructuresPrinter(this);

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<ImportAttributeStructure>> | undefined) {
    this.#multipleWriter.printText(writer, structures);
  }

  printAttributes(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<ImportAttributeStructure>> | undefined) {
    if (!structures)
      return;

    writer.write("with ");
    writer.inlineBlock(() => {
      this.printTexts(writer, structures);
    });
  }

  printImportTypeAttributes(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<ImportAttributeStructure>>) {
    const insertSpace = this.factory.getFormatCodeSettings().insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces;
    writer.write("{");
    if (insertSpace)
      writer.space();
    writer.write("with: ");
    this.printInlineElements(writer, structures);
    if (insertSpace)
      writer.space();
    writer.write("}");
  }

  printInlineElements(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<ImportAttributeStructure>>) {
    const insertSpace = this.factory.getFormatCodeSettings().insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces;
    writer.write("{");
    if (structures.length > 0) {
      const elementsWriter = this.getNewWriter(writer);
      this.#inlineMultipleWriter.printText(elementsWriter, structures);
      elementsWriter.closeComment();
      const elementsText = elementsWriter.toString();
      if (insertSpace && !StringUtils.startsWithNewLine(elementsText))
        writer.space();
      writer.write(elementsText);
      if (insertSpace && !writer.isLastNewLine())
        writer.spaceIfLastNot();
    }
    writer.write("}");
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<ImportAttributeStructure>) {
    WriterUtils.writeModuleExportName(writer, structure.name);
    writer.write(": ");
    writer.write(structure.value);
  }
}
