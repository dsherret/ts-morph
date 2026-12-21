import { StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { JSDocTagStructure, OptionalKind } from "../../structures";
import { WriterFunction } from "../../types";
import { printTextFromStringOrWriter } from "../../utils";
import { NodePrinter } from "../NodePrinter";

export class JSDocTagStructurePrinter extends NodePrinter<OptionalKind<JSDocTagStructure> | string | WriterFunction> {
  readonly #options: { printStarsOnNewLine: boolean };

  constructor(factory: StructurePrinterFactory, options: { printStarsOnNewLine: boolean }) {
    super(factory);
    this.#options = options;
  }

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<JSDocTagStructure> | string | WriterFunction> | undefined) {
    if (structures == null)
      return;

    for (let i = 0; i < structures.length; i++) {
      if (i > 0) {
        writer.newLine();
        writer.conditionalWrite(this.#options.printStarsOnNewLine, " * ");
      }

      this.printText(writer, structures[i]);
    }
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<JSDocTagStructure> | string | WriterFunction) {
    const text = this.#getText(writer, structure);
    if (!text.includes("\n")) {
      if (text.length > 0)
        writer.write(text);
      return;
    }

    const lines = text.split(/\r?\n/);

    for (let i = 0; i < lines.length; i++) {
      if (i > 0) {
        writer.newLine();
        if (this.#options.printStarsOnNewLine)
          writer.write(" *");
      }

      if (lines[i].length > 0) {
        if (this.#options.printStarsOnNewLine && i > 0)
          writer.space();

        writer.write(lines[i]);
      }
    }
  }

  #getText(writer: CodeBlockWriter, structure: OptionalKind<JSDocTagStructure> | string | WriterFunction): string {
    if (typeof structure === "string")
      return structure;
    if (typeof structure === "function") {
      const tempWriter = this.getNewWriter(writer);
      structure(tempWriter);
      return tempWriter.toString();
    }

    let currentText: string;
    if (!structure.text)
      currentText = "";
    else if (typeof structure.text === "string")
      currentText = structure.text;
    else {
      const tempWriter = this.getNewWriter(writer);
      printTextFromStringOrWriter(tempWriter, structure.text);
      currentText = tempWriter.toString();
    }

    if (currentText.length === 0)
      return `@${structure.tagName}`;
    return StringUtils.startsWithNewLine(currentText)
      ? `@${structure.tagName}${currentText}`
      : `@${structure.tagName} ${currentText}`;
  }
}
