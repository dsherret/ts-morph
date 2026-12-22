import { errors } from "@ts-morph/common";
import { CodeBlockWriter } from "../../../codeBlockWriter";
import { StructurePrinterFactory } from "../../../factories";
import { ObjectLiteralExpressionPropertyStructures, StructureKind } from "../../../structures";
import { WriterFunction } from "../../../types";
import { CommaNewLineSeparatedStructuresPrinter, CommaSeparatedStructuresPrinter } from "../../formatting";
import { Printer } from "../../Printer";

export type ObjectLiteralExpressionStructuresArrayItem = string | WriterFunction | ObjectLiteralExpressionPropertyStructures;

export class ObjectLiteralExpressionPropertyStructurePrinter extends Printer<ObjectLiteralExpressionStructuresArrayItem> {
  readonly #factory: StructurePrinterFactory;
  readonly #singleLineWriter = new CommaSeparatedStructuresPrinter(this);
  readonly #multiLineWriter = new CommaNewLineSeparatedStructuresPrinter(this);
  readonly #options = { isAmbient: false, allowPrivateIdentifier: false }; // always false for object literal expressions

  constructor(factory: StructurePrinterFactory) {
    super();
    this.#factory = factory;
  }

  printTexts(
    writer: CodeBlockWriter,
    members: ReadonlyArray<ObjectLiteralExpressionStructuresArrayItem> | string | WriterFunction | undefined,
    options?: { useNewLines?: boolean },
  ) {
    const multipleWriter = (options?.useNewLines ?? true) ? this.#multiLineWriter : this.#singleLineWriter;
    multipleWriter.printText(writer, members);
  }

  printText(writer: CodeBlockWriter, member: ObjectLiteralExpressionStructuresArrayItem) {
    if (typeof member === "string" || member instanceof Function || member == null) {
      this.printTextOrWriterFunc(writer, member);
      return;
    }

    switch (member.kind) {
      case StructureKind.PropertyAssignment:
        this.#factory.forPropertyAssignment().printText(writer, member);
        break;
      case StructureKind.ShorthandPropertyAssignment:
        this.#factory.forShorthandPropertyAssignment().printText(writer, member);
        break;
      case StructureKind.SpreadAssignment:
        this.#factory.forSpreadAssignment().printText(writer, member);
        break;
      case StructureKind.Method:
        this.#factory.forMethodDeclaration(this.#options).printText(writer, member);
        break;
      case StructureKind.GetAccessor:
        this.#factory.forGetAccessorDeclaration(this.#options).printText(writer, member);
        break;
      case StructureKind.SetAccessor:
        this.#factory.forSetAccessorDeclaration(this.#options).printText(writer, member);
        break;
      default:
        errors.throwNotImplementedForNeverValueError(member);
    }
  }
}
