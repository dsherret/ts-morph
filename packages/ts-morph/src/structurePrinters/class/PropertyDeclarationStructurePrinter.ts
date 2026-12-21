import { StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { OptionalKind, PropertyDeclarationStructure } from "../../structures";
import { isAsciiIdentifier, WriterUtils } from "../../utils";
import { NewLineFormattingStructuresPrinter } from "../formatting";
import { getModifierPrefix, isSingleLineText } from "../helpers";
import { NodePrinter } from "../NodePrinter";

const ALLOW_PRIVATE_IDENTIFIER_OPTIONS = { allowPrivateIdentifier: true } as const;

export class PropertyDeclarationStructurePrinter extends NodePrinter<OptionalKind<PropertyDeclarationStructure>> {
  readonly #multipleWriter = new NewLineFormattingStructuresPrinter(this);
  #jsDocPrinter: ReturnType<StructurePrinterFactory["forJSDoc"]> | undefined;
  #decoratorPrinter: ReturnType<StructurePrinterFactory["forDecorator"]> | undefined;
  #modifierPrinter: ReturnType<StructurePrinterFactory["forModifierableNode"]> | undefined;
  #typedPrinter: ReturnType<StructurePrinterFactory["forTypedNode"]> | undefined;
  #initializerPrinter: ReturnType<StructurePrinterFactory["forInitializerExpressionableNode"]> | undefined;

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<PropertyDeclarationStructure>> | undefined) {
    if (structures == null || structures.length === 0)
      return;
    if (structures.length > 1 && !writer.isInComment()) {
      const batched = tryFormatSimplePropertyDeclarations(structures);
      if (batched != null) {
        writer.write(batched);
        return;
      }
    }
    this.#multipleWriter.printText(writer, structures);
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<PropertyDeclarationStructure>) {
    if (structure.docs != null && structure.docs.length > 0)
      (this.#jsDocPrinter ??= this.factory.forJSDoc()).printDocs(writer, structure.docs);
    if (structure.decorators != null && structure.decorators.length > 0)
      (this.#decoratorPrinter ??= this.factory.forDecorator()).printTexts(writer, structure.decorators);

    const simple = tryFormatSimplePropertyDeclaration(structure);
    if (simple != null) {
      writer.write(simple);
      return;
    }

    (this.#modifierPrinter ??= this.factory.forModifierableNode()).printText(writer, structure);
    WriterUtils.writePropertyName(writer, structure.name, ALLOW_PRIVATE_IDENTIFIER_OPTIONS);
    if (structure.hasQuestionToken)
      writer.write("?");
    else if (structure.hasExclamationToken)
      writer.write("!");
    if (structure.type != null)
      (this.#typedPrinter ??= this.factory.forTypedNode(":")).printText(writer, structure);
    if (structure.initializer != null)
      (this.#initializerPrinter ??= this.factory.forInitializerExpressionableNode()).printText(writer, structure);
    writer.write(";");
  }
}

function tryFormatSimplePropertyDeclarations(
  structures: ReadonlyArray<OptionalKind<PropertyDeclarationStructure>>,
): string | undefined {
  let result = "";
  for (let i = 0; i < structures.length; i++) {
    const structure = structures[i];
    if (
      structure.leadingTrivia != null
      || structure.trailingTrivia != null
      || (structure.docs != null && structure.docs.length > 0)
      || (structure.decorators != null && structure.decorators.length > 0)
    ) {
      return undefined;
    }
    const line = tryFormatSimplePropertyDeclaration(structure);
    if (line == null)
      return undefined;
    if (i > 0)
      result += "\n";
    result += line;
  }
  return result;
}

function tryFormatSimplePropertyDeclaration(structure: OptionalKind<PropertyDeclarationStructure>): string | undefined {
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
  else if (structure.hasExclamationToken)
    text += "!";
  if (type != null && !StringUtils.isNullOrWhitespace(type))
    text += `: ${type}`;
  if (initializer != null && !StringUtils.isNullOrWhitespace(initializer))
    text += text.charCodeAt(text.length - 1) === 32 ? `= ${initializer}` : ` = ${initializer}`;
  return text + ";";
}
