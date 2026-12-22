import { errors } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { StatementStructures, StructureKind } from "../../structures";
import { WriterFunction } from "../../types";
import { isLastNonWhitespaceCharCloseBrace } from "../helpers";
import { Printer } from "../Printer";

export type StatementStructuresArrayItem = string | WriterFunction | StatementStructures;

export class StatementStructurePrinter extends Printer<StatementStructuresArrayItem> {
  readonly #options: { isAmbient: boolean };
  readonly #factory: StructurePrinterFactory;

  constructor(factory: StructurePrinterFactory, options: { isAmbient: boolean }) {
    super();
    this.#factory = factory;
    this.#options = options;
  }

  printTexts(writer: CodeBlockWriter, statements: ReadonlyArray<StatementStructuresArrayItem> | string | WriterFunction | undefined) {
    if (statements == null)
      return;

    if (typeof statements === "string" || statements instanceof Function)
      this.printText(writer, statements);
    else {
      for (const statement of statements) {
        if (isLastNonWhitespaceCharCloseBrace(writer))
          writer.blankLineIfLastNot();
        else if (!writer.isAtStartOfFirstLineOfBlock())
          writer.newLineIfLastNot();

        this.printText(writer, statement);
      }
    }
  }

  printText(writer: CodeBlockWriter, statement: StatementStructuresArrayItem) {
    if (typeof statement === "string" || statement instanceof Function || statement == null) {
      this.printTextOrWriterFunc(writer, statement);
      return;
    }

    switch (statement.kind) {
      case StructureKind.Function:
        if (!this.#options.isAmbient)
          ensureBlankLine(writer);
        this.#factory.forFunctionDeclaration(this.#options).printText(writer, statement);
        break;
      case StructureKind.Class:
        ensureBlankLine(writer);
        this.#factory.forClassDeclaration(this.#options).printText(writer, statement);
        break;
      case StructureKind.Interface:
        ensureBlankLine(writer);
        this.#factory.forInterfaceDeclaration().printText(writer, statement);
        break;
      case StructureKind.TypeAlias:
        this.#factory.forTypeAliasDeclaration().printText(writer, statement);
        break;
      case StructureKind.VariableStatement:
        this.#factory.forVariableStatement().printText(writer, statement);
        break;
      case StructureKind.ImportDeclaration:
        this.#factory.forImportDeclaration().printText(writer, statement);
        break;
      case StructureKind.ImportEquals:
        this.#factory.forImportEqualsDeclaration().printText(writer, statement);
        break;
      case StructureKind.Module:
        ensureBlankLine(writer);
        this.#factory.forModuleDeclaration(this.#options).printText(writer, statement);
        break;
      case StructureKind.Enum:
        ensureBlankLine(writer);
        this.#factory.forEnumDeclaration().printText(writer, statement);
        break;
      case StructureKind.ExportDeclaration:
        this.#factory.forExportDeclaration().printText(writer, statement);
        break;
      case StructureKind.ExportAssignment:
        this.#factory.forExportAssignment().printText(writer, statement);
        break;
      default:
        errors.throwNotImplementedForNeverValueError(statement);
    }
  }
}

function ensureBlankLine(writer: CodeBlockWriter) {
  if (!writer.isAtStartOfFirstLineOfBlock())
    writer.blankLineIfLastNot();
}
