import { errors, StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { ImportDeclarationStructure, OptionalKind } from "../../structures";
import { NewLineFormattingStructuresPrinter } from "../formatting";
import { NodePrinter } from "../NodePrinter";

const NO_STRING_LITERAL_ALIAS_OPTIONS = { allowStringLiteralAlias: false } as const;

export class ImportDeclarationStructurePrinter extends NodePrinter<OptionalKind<ImportDeclarationStructure>> {
  readonly #multipleWriter = new NewLineFormattingStructuresPrinter(this);

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<ImportDeclarationStructure>> | undefined) {
    this.#multipleWriter.printText(writer, structures);
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<ImportDeclarationStructure>) {
    const hasNamedImport = structure.namedImports != null && (structure.namedImports instanceof Function || structure.namedImports.length > 0);
    // validation
    if (structure.isTypeOnly && structure.isDeferred)
      throw new errors.InvalidOperationError("An import declaration cannot be both type-only and deferred.");
    if (hasNamedImport && structure.namespaceImport != null)
      throw new errors.InvalidOperationError("An import declaration cannot have both a namespace import and a named import.");
    if (structure.isDeferred) {
      if (StringUtils.isNullOrWhitespace(structure.namespaceImport))
        throw new errors.InvalidOperationError("A deferred import declaration must have a namespace import.");
      if (structure.defaultImport != null)
        throw new errors.InvalidOperationError("A deferred import declaration cannot have a default import.");
    }

    if (structure.docs != null && structure.docs.length > 0)
      this.factory.forJSDoc().printDocs(writer, structure.docs);
    writer.write("import");

    // phase modifier
    if (structure.isTypeOnly)
      writer.write(" type");
    else if (structure.isDeferred)
      writer.write(" defer");
    // default import
    if (structure.defaultImport != null) {
      writer.write(` ${structure.defaultImport}`);
      writer.conditionalWrite(hasNamedImport || structure.namespaceImport != null, ",");
    }
    // namespace import
    if (structure.namespaceImport != null)
      writer.write(` * as ${structure.namespaceImport}`);
    // named imports
    if (hasNamedImport) {
      writer.space();
      this.factory.forNamedImportExportSpecifier(NO_STRING_LITERAL_ALIAS_OPTIONS).printTextsWithBraces(writer, structure.namedImports!);
    }
    // from keyword
    writer.conditionalWrite(structure.defaultImport != null || hasNamedImport || structure.namespaceImport != null, " from");
    writer.write(" ");
    writer.quote(structure.moduleSpecifier);
    // assert clause
    if (structure.attributes) {
      writer.space();
      this.factory.forImportAttribute().printAttributes(writer, structure.attributes);
    }
    writer.write(";");
  }
}
