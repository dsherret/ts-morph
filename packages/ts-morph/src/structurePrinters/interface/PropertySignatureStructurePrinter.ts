import { StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { OptionalKind, PropertySignatureStructure } from "../../structures";
import { isAsciiIdentifier, WriterUtils } from "../../utils";
import { NewLineFormattingStructuresPrinter } from "../formatting";
import { getModifierPrefix, isSingleLineText } from "../helpers";
import { NodePrinter } from "../NodePrinter";

export class PropertySignatureStructurePrinter extends NodePrinter<OptionalKind<PropertySignatureStructure>> {
  readonly #multipleWriter = new NewLineFormattingStructuresPrinter(this);
  #jsDocPrinter: ReturnType<StructurePrinterFactory["forJSDoc"]> | undefined;
  #modifierPrinter: ReturnType<StructurePrinterFactory["forModifierableNode"]> | undefined;
  #typedPrinter: ReturnType<StructurePrinterFactory["forTypedNode"]> | undefined;
  #initializerPrinter: ReturnType<StructurePrinterFactory["forInitializerExpressionableNode"]> | undefined;

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<PropertySignatureStructure>> | undefined) {
    if (structures == null || structures.length === 0)
      return;
    if (structures.length > 1 && !writer.isInComment()) {
      const batched = tryFormatSimplePropertySignatures(structures);
      if (batched != null) {
        writer.write(batched);
        return;
      }
    }
    this.#multipleWriter.printText(writer, structures);
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<PropertySignatureStructure>) {
    if (structure.docs != null && structure.docs.length > 0)
      (this.#jsDocPrinter ??= this.factory.forJSDoc()).printDocs(writer, structure.docs);

    const simple = tryFormatSimplePropertySignature(structure);
    if (simple != null) {
      writer.write(simple);
      return;
    }

    (this.#modifierPrinter ??= this.factory.forModifierableNode()).printText(writer, structure);
    WriterUtils.writePropertyName(writer, structure.name);
    if (structure.hasQuestionToken)
      writer.write("?");
    if (structure.type != null)
      (this.#typedPrinter ??= this.factory.forTypedNode(":")).printText(writer, structure);
    // why would someone write an initializer? I guess let them do it...
    if (structure.initializer != null)
      (this.#initializerPrinter ??= this.factory.forInitializerExpressionableNode()).printText(writer, structure);
    writer.write(";");
  }
}

function tryFormatSimplePropertySignatures(
  structures: ReadonlyArray<OptionalKind<PropertySignatureStructure>>,
): string | undefined {
  let result = "";
  for (let i = 0; i < structures.length; i++) {
    const structure = structures[i];
    if (
      structure.leadingTrivia != null
      || structure.trailingTrivia != null
      || (structure.docs != null && structure.docs.length > 0)
    ) {
      return undefined;
    }
    const line = tryFormatSimplePropertySignature(structure);
    if (line == null)
      return undefined;
    if (i > 0)
      result += "\n";
    result += line;
  }
  return result;
}

function tryFormatSimplePropertySignature(structure: OptionalKind<PropertySignatureStructure>): string | undefined {
  const { name, type, initializer } = structure;
  if (
    !isAsciiIdentifier(name)
    || (type != null && (typeof type !== "string" || !isSingleLineText(type)))
    || (initializer != null && (typeof initializer !== "string" || !isSingleLineText(initializer)))
  ) {
    return undefined;
  }

  let text = getModifierPrefix(structure) + name;
  if (structure.hasQuestionToken)
    text += "?";
  if (type != null && !StringUtils.isNullOrWhitespace(type))
    text += `: ${type}`;
  if (initializer != null && !StringUtils.isNullOrWhitespace(initializer))
    text += text.charCodeAt(text.length - 1) === 32 ? `= ${initializer}` : ` = ${initializer}`;
  return text + ";";
}
