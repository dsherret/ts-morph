import { CodeBlockWriter } from "../../codeBlockWriter";
import { DecoratorStructure, OptionalKind } from "../../structures";
import { NodePrinter } from "../NodePrinter";

export class DecoratorStructurePrinter extends NodePrinter<OptionalKind<DecoratorStructure>> {
  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<DecoratorStructure>> | undefined) {
    this.#printMultiple(writer, structures, false);
  }

  printTextsInline(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<DecoratorStructure>> | undefined) {
    this.#printMultiple(writer, structures, true);
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<DecoratorStructure>) {
    writer.write(`@${structure.name}`);
    this.#printTypeArguments(writer, structure);
    this.#printArguments(writer, structure);
  }

  #printTypeArguments(writer: CodeBlockWriter, structure: OptionalKind<DecoratorStructure>) {
    if (structure.typeArguments == null || structure.typeArguments.length === 0)
      return;

    writer.write("<");
    for (let i = 0; i < structure.typeArguments.length; i++) {
      writer.conditionalWrite(i > 0, ", ");
      writer.write(this.getTextWithQueuedChildIndentation(writer, structure.typeArguments[i]));
    }
    writer.write(">");
  }

  #printArguments(writer: CodeBlockWriter, structure: OptionalKind<DecoratorStructure>) {
    const structureArgs = structure.arguments;
    if (structureArgs == null)
      return;

    writer.write("(");

    if (structureArgs instanceof Array) {
      for (let i = 0; i < structureArgs.length; i++) {
        writer.conditionalWrite(i > 0, ", ");
        writer.write(this.getTextWithQueuedChildIndentation(writer, structureArgs[i]));
      }
    } else {
      writer.write(this.getTextWithQueuedChildIndentation(writer, structureArgs));
    }

    writer.write(")");
  }

  #printMultiple(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<DecoratorStructure>> | undefined, isInline: boolean) {
    if (structures == null || structures.length === 0)
      return;
    for (let i = 0; i < structures.length; i++) {
      this.printText(writer, structures[i]);
      if (isInline)
        writer.space();
      else
        writer.newLine();
    }
  }
}
