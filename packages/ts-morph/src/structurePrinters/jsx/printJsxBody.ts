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

  const hasGuaranteedNonEmpty = children.some(child => typeof child === "string" ? child.length > 0 : typeof child !== "function");

  if (!hasGuaranteedNonEmpty) {
    const probedTexts: string[] = [];
    for (const child of children) {
      if (typeof child === "string")
        continue;
      const probeWriter = new CodeBlockWriter(writer.getOptions());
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
    const parts = probedTexts.map(text => formatInIsolatedWriter(writer, childIndentLevel, w => w.write(text))!);
    insertBodyText(writer, parts.join(writer.getOptions().newLine));
    return;
  }

  // call newLine() first so any queued indentation level is applied before computing childIndentLevel
  writer.newLine();
  const childIndentLevel = writer.getIndentationLevel() + 1;
  const childPrinter = factory.forJsxChildDecider();
  const parts: string[] = [];
  for (const child of children) {
    if (typeof child === "string" && child.length === 0)
      continue;
    const text = formatInIsolatedWriter(writer, childIndentLevel, w => childPrinter.printText(w, child));
    if (text != null)
      parts.push(text);
  }

  if (parts.length > 0)
    insertBodyText(writer, parts.join(writer.getOptions().newLine));
}

function printJsxTextBody(writer: CodeBlockWriter, bodyText: string | WriterFunction) {
  if (typeof bodyText === "string") {
    if (bodyText.length === 0)
      return;

    writer.newLine();
    const childIndentLevel = writer.getIndentationLevel() + 1;
    const body = formatInIsolatedWriter(writer, childIndentLevel, w => w.write(bodyText))!;
    insertBodyText(writer, body);
    return;
  }

  const probeWriter = new CodeBlockWriter(writer.getOptions());
  printTextFromStringOrWriter(probeWriter, bodyText);
  const rawText = probeWriter.toString();
  if (rawText.length === 0)
    return;

  writer.newLine();
  const childIndentLevel = writer.getIndentationLevel() + 1;
  const body = formatInIsolatedWriter(writer, childIndentLevel, w => w.write(rawText))!;
  insertBodyText(writer, body);
}

function formatInIsolatedWriter(
  parentWriter: CodeBlockWriter,
  indentLevel: number,
  write: (writer: CodeBlockWriter) => void,
): string | undefined {
  const childWriter = new CodeBlockWriter(parentWriter.getOptions());
  childWriter.setIndentationLevel(indentLevel);
  write(childWriter);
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
