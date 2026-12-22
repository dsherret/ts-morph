import { StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { OptionalKind, VariableDeclarationStructure } from "../../structures";
import { CommaSeparatedStructuresPrinter } from "../formatting";
import { isSingleLineText } from "../helpers";
import { NodePrinter } from "../NodePrinter";

export class VariableDeclarationStructurePrinter extends NodePrinter<OptionalKind<VariableDeclarationStructure>> {
  readonly #multipleWriter = new CommaSeparatedStructuresPrinter(this);
  #jsDocPrinter: ReturnType<StructurePrinterFactory["forJSDoc"]> | undefined;
  #typedPrinter: ReturnType<StructurePrinterFactory["forTypedNode"]> | undefined;
  #initializerPrinter: ReturnType<StructurePrinterFactory["forInitializerExpressionableNode"]> | undefined;

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<VariableDeclarationStructure>>) {
    this.#multipleWriter.printText(writer, structures);
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<VariableDeclarationStructure>) {
    if (structure.docs != null && structure.docs.length > 0)
      (this.#jsDocPrinter ??= this.factory.forJSDoc()).printDocs(writer, structure.docs);

    const { name, type, initializer } = structure;
    if (
      isSingleLineText(name)
      && (type == null || (typeof type === "string" && isSingleLineText(type)))
      && (initializer == null || (typeof initializer === "string" && isSingleLineText(initializer)))
    ) {
      let text = name;
      if (structure.hasExclamationToken)
        text += "!";
      if (type != null && !StringUtils.isNullOrWhitespace(type))
        text += `: ${type}`;
      if (initializer != null && !StringUtils.isNullOrWhitespace(initializer))
        text += text.charCodeAt(text.length - 1) === 32 ? `= ${initializer}` : ` = ${initializer}`;
      writer.write(text);
      return;
    }

    writer.write(name);
    if (structure.hasExclamationToken)
      writer.write("!");
    if (type != null)
      (this.#typedPrinter ??= this.factory.forTypedNode(":")).printText(writer, structure);
    if (initializer != null)
      (this.#initializerPrinter ??= this.factory.forInitializerExpressionableNode()).printText(writer, structure);
  }
}
