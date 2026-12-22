import { errors, StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { ImportDeclarationStructure, OptionalKind } from "../../structures";
import { NewLineFormattingStructuresPrinter } from "../formatting";
import { NodePrinter } from "../NodePrinter";

const NO_STRING_LITERAL_ALIAS_OPTIONS = { allowStringLiteralAlias: false } as const;

export class ImportDeclarationStructurePrinter extends NodePrinter<OptionalKind<ImportDeclarationStructure>> {
  readonly #multipleWriter = new NewLineFormattingStructuresPrinter(this);
  #jsDocPrinter: ReturnType<StructurePrinterFactory["forJSDoc"]> | undefined;
  #namedSpecifierPrinter: ReturnType<StructurePrinterFactory["forNamedImportExportSpecifier"]> | undefined;
  #importAttributePrinter: ReturnType<StructurePrinterFactory["forImportAttribute"]> | undefined;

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
      (this.#jsDocPrinter ??= this.factory.forJSDoc()).printDocs(writer, structure.docs);

    let prefix = "import";
    if (structure.isTypeOnly)
      prefix += " type";
    else if (structure.isDeferred)
      prefix += " defer";
    if (structure.defaultImport != null) {
      prefix += ` ${structure.defaultImport}`;
      if (hasNamedImport || structure.namespaceImport != null)
        prefix += ",";
    }
    if (structure.namespaceImport != null)
      prefix += ` * as ${structure.namespaceImport}`;

    const hasBindings = structure.defaultImport != null || hasNamedImport || structure.namespaceImport != null;
    if (hasNamedImport) {
      const namedPrinter = this.#namedSpecifierPrinter ??= this.factory.forNamedImportExportSpecifier(NO_STRING_LITERAL_ALIAS_OPTIONS);
      const simpleNamed = namedPrinter._tryFormatSimpleTextsWithBraces(structure.namedImports!);
      if (simpleNamed != null)
        writer.write(`${prefix} ${simpleNamed} from `);
      else {
        writer.write(`${prefix} `);
        namedPrinter.printTextsWithBraces(writer, structure.namedImports!);
        writer.write(" from ");
      }
    } else {
      writer.write(hasBindings ? `${prefix} from ` : `${prefix} `);
    }

    writer.quote(structure.moduleSpecifier);
    // assert clause
    if (structure.attributes) {
      writer.space();
      (this.#importAttributePrinter ??= this.factory.forImportAttribute()).printAttributes(writer, structure.attributes);
    }
    writer.write(";");
  }
}
