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
  #functionPrinter: ReturnType<StructurePrinterFactory["forFunctionDeclaration"]> | undefined;
  #classPrinter: ReturnType<StructurePrinterFactory["forClassDeclaration"]> | undefined;
  #interfacePrinter: ReturnType<StructurePrinterFactory["forInterfaceDeclaration"]> | undefined;
  #typeAliasPrinter: ReturnType<StructurePrinterFactory["forTypeAliasDeclaration"]> | undefined;
  #variableStatementPrinter: ReturnType<StructurePrinterFactory["forVariableStatement"]> | undefined;
  #importPrinter: ReturnType<StructurePrinterFactory["forImportDeclaration"]> | undefined;
  #importEqualsPrinter: ReturnType<StructurePrinterFactory["forImportEqualsDeclaration"]> | undefined;
  #modulePrinter: ReturnType<StructurePrinterFactory["forModuleDeclaration"]> | undefined;
  #enumPrinter: ReturnType<StructurePrinterFactory["forEnumDeclaration"]> | undefined;
  #exportPrinter: ReturnType<StructurePrinterFactory["forExportDeclaration"]> | undefined;
  #exportAssignmentPrinter: ReturnType<StructurePrinterFactory["forExportAssignment"]> | undefined;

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
      for (let i = 0; i < statements.length; i++) {
        if (isLastNonWhitespaceCharCloseBrace(writer))
          writer.blankLineIfLastNot();
        else if (!writer.isAtStartOfFirstLineOfBlock())
          writer.newLineIfLastNot();

        this.printText(writer, statements[i]);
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
        (this.#functionPrinter ??= this.#factory.forFunctionDeclaration(this.#options)).printText(writer, statement);
        break;
      case StructureKind.Class:
        ensureBlankLine(writer);
        (this.#classPrinter ??= this.#factory.forClassDeclaration(this.#options)).printText(writer, statement);
        break;
      case StructureKind.Interface:
        ensureBlankLine(writer);
        (this.#interfacePrinter ??= this.#factory.forInterfaceDeclaration()).printText(writer, statement);
        break;
      case StructureKind.TypeAlias:
        (this.#typeAliasPrinter ??= this.#factory.forTypeAliasDeclaration()).printText(writer, statement);
        break;
      case StructureKind.VariableStatement:
        (this.#variableStatementPrinter ??= this.#factory.forVariableStatement()).printText(writer, statement);
        break;
      case StructureKind.ImportDeclaration:
        (this.#importPrinter ??= this.#factory.forImportDeclaration()).printText(writer, statement);
        break;
      case StructureKind.ImportEquals:
        (this.#importEqualsPrinter ??= this.#factory.forImportEqualsDeclaration()).printText(writer, statement);
        break;
      case StructureKind.Module:
        ensureBlankLine(writer);
        (this.#modulePrinter ??= this.#factory.forModuleDeclaration(this.#options)).printText(writer, statement);
        break;
      case StructureKind.Enum:
        ensureBlankLine(writer);
        (this.#enumPrinter ??= this.#factory.forEnumDeclaration()).printText(writer, statement);
        break;
      case StructureKind.ExportDeclaration:
        (this.#exportPrinter ??= this.#factory.forExportDeclaration()).printText(writer, statement);
        break;
      case StructureKind.ExportAssignment:
        (this.#exportAssignmentPrinter ??= this.#factory.forExportAssignment()).printText(writer, statement);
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
