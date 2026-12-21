import { errors, StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { BindingElementStructure, OptionalKind } from "../../structures";
import { WriterFunction } from "../../types";
import { WriterUtils } from "../../utils";
import { CommaNewLineSeparatedStructuresPrinter, CommaSeparatedStructuresPrinter } from "../formatting";
import { NodePrinter } from "../NodePrinter";

export type BindingElementStructureToTextItem = OptionalKind<BindingElementStructure> | string | WriterFunction;

export class BindingElementStructurePrinter extends NodePrinter<BindingElementStructureToTextItem> {
  readonly #singleLineWriter = new CommaSeparatedStructuresPrinter(this);
  readonly #multiLineWriter = new CommaNewLineSeparatedStructuresPrinter(this);

  printTexts(
    writer: CodeBlockWriter,
    structures: ReadonlyArray<BindingElementStructureToTextItem> | string | WriterFunction | undefined,
    options?: { useNewLines?: boolean },
  ) {
    const multipleWriter = options?.useNewLines ? this.#multiLineWriter : this.#singleLineWriter;
    multipleWriter.printText(writer, structures);
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: BindingElementStructureToTextItem) {
    if (typeof structure === "string" || structure instanceof Function) {
      this.printTextOrWriterFunc(writer, structure);
      return;
    }

    const hasPropertyName = !StringUtils.isNullOrWhitespace(structure.propertyName);
    const initializerText = structure.initializer == null ? undefined : this.getText(writer, structure.initializer);
    const hasInitializer = !StringUtils.isNullOrWhitespace(initializerText);

    if (structure.isRest) {
      if (hasPropertyName)
        throw new errors.InvalidOperationError("Cannot print a rest binding element with a property name.");
      if (hasInitializer)
        throw new errors.InvalidOperationError("Cannot print a rest binding element with an initializer.");
    }

    writer.conditionalWrite(structure.isRest, "...");
    if (hasPropertyName) {
      WriterUtils.writePropertyName(writer, structure.propertyName!);
      writer.write(": ");
    }
    writer.write(structure.name);
    if (hasInitializer) {
      writer.hangingIndent(() => {
        writer.spaceIfLastNot();
        writer.write(`= ${initializerText}`);
      });
    }
  }
}
