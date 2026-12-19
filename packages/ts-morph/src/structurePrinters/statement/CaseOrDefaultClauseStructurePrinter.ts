import { errors } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { CaseOrDefaultClauseStructures, StructureKind } from "../../structures";
import { WriterFunction } from "../../types";
import { Printer } from "../Printer";

export type CaseOrDefaultClauseStructuresArrayItem = string | WriterFunction | CaseOrDefaultClauseStructures;

export class CaseOrDefaultClauseStructurePrinter extends Printer<CaseOrDefaultClauseStructuresArrayItem> {
  readonly #factory: StructurePrinterFactory;

  constructor(factory: StructurePrinterFactory) {
    super();
    this.#factory = factory;
  }

  printTexts(writer: CodeBlockWriter, clauses: ReadonlyArray<CaseOrDefaultClauseStructuresArrayItem> | string | WriterFunction | undefined) {
    if (clauses == null)
      return;

    if (typeof clauses === "string" || clauses instanceof Function)
      this.printText(writer, clauses);
    else {
      const startLength = writer.getLength();
      for (const clause of clauses) {
        if (clause == null || clause === "")
          continue;

        if (clause instanceof Function) {
          const tempWriter = this.getNewWriter(writer);
          clause(tempWriter);
          const text = tempWriter.toString();
          if (text.length === 0)
            continue;
          if (writer.getLength() > startLength)
            writer.newLineIfLastNot();
          writer.write(text);
          continue;
        }

        if (writer.getLength() > startLength)
          writer.newLineIfLastNot();
        this.printText(writer, clause);
      }
    }
  }

  printText(writer: CodeBlockWriter, clause: CaseOrDefaultClauseStructuresArrayItem) {
    if (typeof clause === "string") {
      if (clause.length > 0)
        writer.write(clause);
      return;
    }
    if (clause instanceof Function || clause == null) {
      this.printTextOrWriterFunc(writer, clause);
      return;
    }

    switch (clause.kind) {
      case StructureKind.CaseClause:
        this.#factory.forCaseClause().printText(writer, clause);
        break;
      case StructureKind.DefaultClause:
        this.#factory.forDefaultClause().printText(writer, clause);
        break;
      default:
        errors.throwNotImplementedForNeverValueError(clause);
    }
  }
}
