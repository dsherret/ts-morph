import { StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { ExportSpecifierStructure, ImportSpecifierStructure, OptionalKind, StructureKind } from "../../structures";
import { WriterFunction } from "../../types";
import { isAsciiIdentifier, WriterUtils } from "../../utils";
import { CommaSeparatedStructuresPrinter } from "../formatting";
import { NodePrinter } from "../NodePrinter";

export type NamedImportExportSpecifierStructureToTextItem =
  | WriterFunction
  | OptionalKind<ImportSpecifierStructure>
  | OptionalKind<ExportSpecifierStructure>
  | string;

const EMPTY_OPTIONS = {} as const;

export class NamedImportExportSpecifierStructurePrinter extends NodePrinter<NamedImportExportSpecifierStructureToTextItem> {
  readonly #multipleWriter = new CommaSeparatedStructuresPrinter(this);
  readonly #options: { allowStringLiteralAlias?: boolean };

  constructor(factory: StructurePrinterFactory, options?: { allowStringLiteralAlias?: boolean }) {
    super(factory);
    this.#options = options ?? EMPTY_OPTIONS;
  }

  printTextsWithBraces(writer: CodeBlockWriter, structures: ReadonlyArray<NamedImportExportSpecifierStructureToTextItem> | WriterFunction) {
    const simpleText = this._tryFormatSimpleTextsWithBraces(structures);
    if (simpleText != null) {
      writer.write(simpleText);
      return;
    }

    const insertSpace = this.factory.getFormatCodeSettings().insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces;
    if (Array.isArray(structures) && structures.length > 0 && this.#areAllSimpleSpecifiers(structures)) {
      writer.write(insertSpace ? "{ " : "{");
      for (let i = 0; i < structures.length; i++) {
        if (i > 0)
          writer.write(", ");
        const structure = structures[i];
        if (typeof structure === "string")
          writer.write(structure);
        else
          this.#writeSpecifier(writer, structure as OptionalKind<ImportSpecifierStructure> | OptionalKind<ExportSpecifierStructure>);
      }
      writer.write(insertSpace ? " }" : "}");
      return;
    }

    writer.write("{");
    const specifierWriter = this.getNewWriter(writer);
    this.printTexts(specifierWriter, structures);
    const specifierText = specifierWriter.toString();
    if (insertSpace && !StringUtils.startsWithNewLine(specifierText))
      writer.space();
    writer.write(specifierText);
    if (insertSpace && !StringUtils.endsWithNewLine(specifierText))
      writer.space();
    writer.write("}");
  }

  /** @internal */
  _tryFormatSimpleTextsWithBraces(
    structures: ReadonlyArray<NamedImportExportSpecifierStructureToTextItem> | WriterFunction,
  ): string | undefined {
    if (!Array.isArray(structures) || structures.length === 0)
      return undefined;
    const insertSpace = this.factory.getFormatCodeSettings().insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces;
    let result = insertSpace ? "{ " : "{";
    for (let i = 0; i < structures.length; i++) {
      if (i > 0)
        result += ", ";
      const item = structures[i];
      if (typeof item === "string") {
        if (!isAsciiIdentifier(item))
          return undefined;
        result += item;
        continue;
      }
      if (item instanceof Function || item == null)
        return undefined;
      if (item.leadingTrivia != null || item.trailingTrivia != null)
        return undefined;
      if ("docs" in item && item.docs != null && item.docs.length > 0)
        return undefined;
      if (!isAsciiIdentifier(item.name))
        return undefined;
      if (item.isTypeOnly)
        result += "type ";
      result += item.name;
      if (!StringUtils.isNullOrWhitespace(item.alias)) {
        if (!isAsciiIdentifier(item.alias!))
          return undefined;
        result += ` as ${item.alias}`;
      }
    }
    result += insertSpace ? " }" : "}";
    return result;
  }

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<NamedImportExportSpecifierStructureToTextItem> | WriterFunction) {
    if (structures instanceof Function)
      this.printText(writer, structures);
    else
      this.#multipleWriter.printText(writer, structures);
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: NamedImportExportSpecifierStructureToTextItem) {
    if (typeof structure === "string") {
      if (!structure.includes("\n")) {
        writer.write(structure);
        return;
      }
      const specifierWriter = this.getNewWriterWithQueuedChildIndentation(writer);
      specifierWriter.write(structure);
      writer.write(specifierWriter.toString());
      return;
    }

    if (structure instanceof Function) {
      const specifierWriter = this.getNewWriterWithQueuedChildIndentation(writer);
      structure(specifierWriter);
      writer.write(specifierWriter.toString());
      return;
    }

    const docs = "docs" in structure ? structure.docs : undefined;
    const hasDocs = docs != null && docs.length > 0;
    if (!hasDocs && !structure.name.includes("\n") && (structure.alias == null || !structure.alias.includes("\n"))) {
      this.#writeSpecifier(writer, structure);
      return;
    }

    const specifierWriter = this.getNewWriterWithQueuedChildIndentation(writer);
    if (hasDocs)
      this.factory.forJSDoc().printDocs(specifierWriter, docs);
    this.#writeSpecifier(specifierWriter, structure);
    writer.write(specifierWriter.toString());
  }

  #areAllSimpleSpecifiers(structures: ReadonlyArray<NamedImportExportSpecifierStructureToTextItem>): boolean {
    for (let i = 0; i < structures.length; i++) {
      const item = structures[i];
      if (typeof item === "string") {
        if (!isAsciiIdentifier(item))
          return false;
        continue;
      }
      if (item instanceof Function || item == null)
        return false;
      if (item.leadingTrivia != null || item.trailingTrivia != null)
        return false;
      if ("docs" in item && item.docs != null && item.docs.length > 0)
        return false;
      if (item.name.includes("\n") || item.name.includes("\r"))
        return false;
      if (!StringUtils.isNullOrWhitespace(item.alias)) {
        const allowStringLiteralAlias = this.#options.allowStringLiteralAlias ?? item.kind !== StructureKind.ImportSpecifier;
        if (allowStringLiteralAlias) {
          if (item.alias!.includes("\n") || item.alias!.includes("\r"))
            return false;
        } else if (!isAsciiIdentifier(item.alias!)) {
          return false;
        }
      }
    }
    return true;
  }

  #writeSpecifier(
    writer: CodeBlockWriter,
    structure: OptionalKind<ImportSpecifierStructure> | OptionalKind<ExportSpecifierStructure>,
  ) {
    if (structure.isTypeOnly)
      writer.write("type ");
    WriterUtils.writeModuleExportName(writer, structure.name);

    if (!StringUtils.isNullOrWhitespace(structure.alias)) {
      writer.write(" as ");
      const allowStringLiteralAlias = this.#options.allowStringLiteralAlias ?? structure.kind !== StructureKind.ImportSpecifier;
      if (allowStringLiteralAlias)
        WriterUtils.writeModuleExportName(writer, structure.alias!);
      else
        writer.write(structure.alias!);
    }
  }
}
