import { StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { ImportAttributeStructure, OptionalKind } from "../../structures";
import { WriterUtils } from "../../utils";
import { CommaNewLineSeparatedStructuresPrinter, CommaSeparatedStructuresPrinter } from "../formatting";
import { NodePrinter } from "../NodePrinter";

export class ImportAttributeStructurePrinter extends NodePrinter<OptionalKind<ImportAttributeStructure>> {
  readonly #singleLineWriter = new CommaSeparatedStructuresPrinter(this);
  readonly #multiLineWriter = new CommaNewLineSeparatedStructuresPrinter(this);

  printTexts(
    writer: CodeBlockWriter,
    structures: ReadonlyArray<OptionalKind<ImportAttributeStructure>> | undefined,
    options?: { useNewLines?: boolean },
  ) {
    const multipleWriter = (options?.useNewLines ?? true) ? this.#multiLineWriter : this.#singleLineWriter;
    multipleWriter.printText(writer, structures);
  }

  printAttributes(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<ImportAttributeStructure>> | undefined) {
    if (!structures)
      return;

    writer.write("with ");
    this.printElementsBlock(writer, structures);
  }

  printElementsBlock(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<ImportAttributeStructure>>) {
    if (structures.length === 0) {
      writer.write("{}");
      return;
    }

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
    this.#printInlineElements(writer, structures, insertSpace);
    if (insertSpace)
      writer.space();
    writer.write("}");
  }

  printInlineElements(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<ImportAttributeStructure>>) {
    this.#printInlineElements(writer, structures, undefined);
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<ImportAttributeStructure>) {
    WriterUtils.writeModuleExportName(writer, structure.name);
    writer.write(": ");
    writer.write(structure.value);
  }

  #printInlineElements(
    writer: CodeBlockWriter,
    structures: ReadonlyArray<OptionalKind<ImportAttributeStructure>>,
    insertSpace: boolean | undefined,
  ) {
    writer.write("{");
    if (structures.length > 0) {
      const useSpace = insertSpace ?? this.factory.getFormatCodeSettings().insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces;
      if (areAllSimpleImportAttributes(structures)) {
        if (useSpace)
          writer.space();
        for (let i = 0; i < structures.length; i++) {
          if (i > 0)
            writer.write(", ");
          this.printTextInternal(writer, structures[i]);
        }
        if (useSpace)
          writer.space();
      } else {
        const elementsWriter = this.getNewWriter(writer);
        this.#singleLineWriter.printText(elementsWriter, structures);
        elementsWriter.closeComment();
        const elementsText = elementsWriter.toString();
        if (useSpace && !StringUtils.startsWithNewLine(elementsText))
          writer.space();
        writer.write(elementsText);
        if (useSpace && !writer.isLastNewLine())
          writer.spaceIfLastNot();
      }
    }
    writer.write("}");
  }
}

function areAllSimpleImportAttributes(structures: ReadonlyArray<OptionalKind<ImportAttributeStructure>>): boolean {
  for (let i = 0; i < structures.length; i++) {
    const attr = structures[i];
    if (attr.leadingTrivia != null || attr.trailingTrivia != null)
      return false;
    if (attr.name.includes("\n") || attr.name.includes("\r"))
      return false;
    const value = attr.value;
    if (value.length === 0)
      return false;
    const lastChar = value.charCodeAt(value.length - 1);
    if (
      value.includes("\n")
      || value.includes("\r")
      || value.includes("/")
      || lastChar === 44
      || lastChar <= 32
      || lastChar > 126
    ) {
      return false;
    }
  }
  return true;
}
