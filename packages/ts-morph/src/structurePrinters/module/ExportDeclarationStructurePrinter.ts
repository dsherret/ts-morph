import { errors, StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { ExportDeclarationStructure, OptionalKind } from "../../structures";
import { WriterUtils } from "../../utils";
import { NewLineFormattingStructuresPrinter } from "../formatting";
import { NodePrinter } from "../NodePrinter";

export class ExportDeclarationStructurePrinter extends NodePrinter<OptionalKind<ExportDeclarationStructure>> {
  readonly #multipleWriter = new NewLineFormattingStructuresPrinter(this);
  #jsDocPrinter: ReturnType<StructurePrinterFactory["forJSDoc"]> | undefined;
  #namedSpecifierPrinter: ReturnType<StructurePrinterFactory["forNamedImportExportSpecifier"]> | undefined;
  #importAttributePrinter: ReturnType<StructurePrinterFactory["forImportAttribute"]> | undefined;

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<ExportDeclarationStructure>> | undefined) {
    this.#multipleWriter.printText(writer, structures);
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<ExportDeclarationStructure>) {
    const hasModuleSpecifier = structure.moduleSpecifier != null && structure.moduleSpecifier.length > 0;
    const hasNamedExport = structure.namedExports != null && structure.namedExports.length > 0;

    if (hasNamedExport && structure.namespaceExport != null)
      throw new errors.InvalidOperationError("An export declaration cannot have both a namespace export and a named export.");

    if (structure.docs != null && structure.docs.length > 0)
      (this.#jsDocPrinter ??= this.factory.forJSDoc()).printDocs(writer, structure.docs);

    const prefix = structure.isTypeOnly ? "export type" : "export";
    if (hasNamedExport) {
      const namedPrinter = this.#namedSpecifierPrinter ??= this.factory.forNamedImportExportSpecifier();
      const simpleNamed = namedPrinter._tryFormatSimpleTextsWithBraces(structure.namedExports!);
      if (simpleNamed != null)
        writer.write(hasModuleSpecifier ? `${prefix} ${simpleNamed} from ` : `${prefix} ${simpleNamed}`);
      else {
        writer.write(`${prefix} `);
        namedPrinter.printTextsWithBraces(writer, structure.namedExports!);
        if (hasModuleSpecifier)
          writer.write(" from ");
      }
    } else if (structure.namespaceExport != null) {
      writer.write(`${prefix} *`);
      if (!StringUtils.isNullOrWhitespace(structure.namespaceExport)) {
        writer.write(" as ");
        WriterUtils.writeModuleExportName(writer, structure.namespaceExport);
      }
      if (hasModuleSpecifier)
        writer.write(" from ");
    } else if (!hasModuleSpecifier) {
      const insertSpace = this.factory.getFormatCodeSettings().insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces;
      writer.write(insertSpace ? `${prefix} { }` : `${prefix} {}`);
    } else {
      writer.write(`${prefix} * from `);
    }

    if (hasModuleSpecifier)
      writer.quote(structure.moduleSpecifier!);
    // assert clause
    if (structure.attributes) {
      writer.space();
      (this.#importAttributePrinter ??= this.factory.forImportAttribute()).printAttributes(writer, structure.attributes);
    }
    writer.write(";");
  }
}
