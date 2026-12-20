import { StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { ExportSpecifierStructure, ImportSpecifierStructure, OptionalKind, StructureKind } from "../../structures";
import { WriterFunction } from "../../types";
import { WriterUtils } from "../../utils";
import { CommaSeparatedStructuresPrinter } from "../formatting";
import { NodePrinter } from "../NodePrinter";

export type NamedImportExportSpecifierStructureToTextItem =
  | WriterFunction
  | OptionalKind<ImportSpecifierStructure>
  | OptionalKind<ExportSpecifierStructure>
  | string;

export class NamedImportExportSpecifierStructurePrinter extends NodePrinter<NamedImportExportSpecifierStructureToTextItem> {
  readonly #multipleWriter = new CommaSeparatedStructuresPrinter(this);
  readonly #options: { allowStringLiteralAlias?: boolean };

  constructor(factory: StructurePrinterFactory, options?: { allowStringLiteralAlias?: boolean }) {
    super(factory);
    this.#options = options ?? {};
  }

  printTextsWithBraces(writer: CodeBlockWriter, structures: ReadonlyArray<NamedImportExportSpecifierStructureToTextItem> | WriterFunction) {
    const formatSettings = this.factory.getFormatCodeSettings();
    writer.write("{");
    const specifierWriter = this.getNewWriter(writer);
    this.printTexts(specifierWriter, structures);
    const specifierText = specifierWriter.toString();
    if (formatSettings.insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces && !StringUtils.startsWithNewLine(specifierText))
      writer.space();
    writer.write(specifierText);
    if (formatSettings.insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces && !StringUtils.endsWithNewLine(specifierText))
      writer.space();
    writer.write("}");
  }

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<NamedImportExportSpecifierStructureToTextItem> | WriterFunction) {
    if (structures instanceof Function)
      this.printText(writer, structures);
    else
      this.#multipleWriter.printText(writer, structures);
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: NamedImportExportSpecifierStructureToTextItem) {
    const specifierWriter = this.getNewWriterWithQueuedChildIndentation(writer);
    if (typeof structure === "string")
      specifierWriter.write(structure);
    else if (structure instanceof Function)
      structure(specifierWriter);
    else {
      if ("docs" in structure)
        this.factory.forJSDoc().printDocs(specifierWriter, structure.docs);
      if (structure.isTypeOnly)
        specifierWriter.write("type ");
      WriterUtils.writeModuleExportName(specifierWriter, structure.name);

      if (!StringUtils.isNullOrWhitespace(structure.alias)) {
        specifierWriter.write(" as ");
        const allowStringLiteralAlias = this.#options.allowStringLiteralAlias ?? structure.kind !== StructureKind.ImportSpecifier;
        if (allowStringLiteralAlias)
          WriterUtils.writeModuleExportName(specifierWriter, structure.alias!);
        else
          specifierWriter.write(structure.alias!);
      }
    }
    writer.write(specifierWriter.toString());
  }
}
