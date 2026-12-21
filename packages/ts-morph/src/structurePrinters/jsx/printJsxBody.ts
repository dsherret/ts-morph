import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { JsxChildStructure } from "../../structures";
import { WriterFunction } from "../../types";
import { CharCodes, printTextFromStringOrWriter } from "../../utils";

const LINE_SEPARATOR = 0x2028;
const PARAGRAPH_SEPARATOR = 0x2029;

export function printJsxBody(
  writer: CodeBlockWriter,
  factory: StructurePrinterFactory,
  structure: { children?: ReadonlyArray<JsxChildStructure>; bodyText?: string | WriterFunction },
) {
  if (structure.children != null) {
    printJsxChildrenBody(writer, factory, structure.children);
    return;
  }

  if (structure.bodyText != null)
    printJsxTextBody(writer, structure.bodyText);
}

function printJsxChildrenBody(
  writer: CodeBlockWriter,
  factory: StructurePrinterFactory,
  children: ReadonlyArray<JsxChildStructure>,
) {
  if (children.length === 0)
    return;

  let hasGuaranteedNonEmpty = false;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (typeof child === "string" ? child.length > 0 : typeof child !== "function") {
      hasGuaranteedNonEmpty = true;
      break;
    }
  }

  const writerOptions = writer.getOptions();

  if (!hasGuaranteedNonEmpty) {
    const probedTexts: string[] = [];
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if (typeof child === "string")
        continue;
      const probeWriter = new CodeBlockWriter(writerOptions);
      printTextFromStringOrWriter(probeWriter, child as WriterFunction);
      const text = probeWriter.toString();
      if (text.length > 0)
        probedTexts.push(text);
    }

    if (probedTexts.length === 0)
      return;

    // call newLine() first so any queued indentation level is applied before computing childIndentLevel
    writer.newLine();
    const childIndentLevel = writer.getIndentationLevel() + 1;
    for (let i = 0; i < probedTexts.length; i++) {
      const text = probedTexts[i];
      probedTexts[i] = formatStringInIsolatedWriter(writerOptions, childIndentLevel, text)!;
    }
    insertBodyText(writer, probedTexts.join(writerOptions.newLine));
    return;
  }

  // call newLine() first so any queued indentation level is applied before computing childIndentLevel
  writer.newLine();
  const childIndentLevel = writer.getIndentationLevel() + 1;
  const childPrinter = factory.forJsxChildDecider();
  const parts: string[] = [];
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (typeof child === "string" && child.length === 0)
      continue;
    const childWriter = new CodeBlockWriter(writerOptions);
    childWriter.setIndentationLevel(childIndentLevel);
    childPrinter.printText(childWriter, child);
    const raw = childWriter.toString();
    if (raw.length > 0)
      parts.push(trimSingleTrailingNewLine(raw));
  }

  if (parts.length > 0)
    insertBodyText(writer, parts.join(writerOptions.newLine));
}

function printJsxTextBody(writer: CodeBlockWriter, bodyText: string | WriterFunction) {
  if (typeof bodyText === "string") {
    if (bodyText.length === 0)
      return;

    writer.newLine();
    const childIndentLevel = writer.getIndentationLevel() + 1;
    const body = formatStringInIsolatedWriter(writer.getOptions(), childIndentLevel, bodyText)!;
    insertBodyText(writer, body);
    return;
  }

  const writerOptions = writer.getOptions();
  const probeWriter = new CodeBlockWriter(writerOptions);
  printTextFromStringOrWriter(probeWriter, bodyText);
  const rawText = probeWriter.toString();
  if (rawText.length === 0)
    return;

  writer.newLine();
  const childIndentLevel = writer.getIndentationLevel() + 1;
  const body = formatStringInIsolatedWriter(writerOptions, childIndentLevel, rawText)!;
  insertBodyText(writer, body);
}

function formatStringInIsolatedWriter(
  writerOptions: ReturnType<CodeBlockWriter["getOptions"]>,
  indentLevel: number,
  text: string,
): string | undefined {
  const childWriter = new CodeBlockWriter(writerOptions);
  childWriter.setIndentationLevel(indentLevel);
  childWriter.write(text);
  const raw = childWriter.toString();
  if (raw.length === 0)
    return undefined;
  return trimSingleTrailingNewLine(raw);
}

function insertBodyText(writer: CodeBlockWriter, body: string) {
  const bodyPos = writer.getLength();
  writer.newLine();
  // splice via unsafeInsert so JSX text like `/*` or unpaired backticks cannot alter writer state
  if (body.length > 0)
    writer.unsafeInsert(bodyPos, body);
}

function trimSingleTrailingNewLine(text: string): string {
  if (text.endsWith("\r\n"))
    return text.slice(0, -2);
  if (text.length > 0) {
    const last = text.charCodeAt(text.length - 1);
    if (last === CharCodes.NEWLINE || last === CharCodes.CARRIAGE_RETURN || last === LINE_SEPARATOR || last === PARAGRAPH_SEPARATOR)
      return text.slice(0, -1);
  }
  return text;
}
