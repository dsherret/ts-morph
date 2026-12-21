import { StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { JSDocStructure, JSDocTagStructure, OptionalKind } from "../../structures";
import { WriterFunction } from "../../types";
import { printTextFromStringOrWriter } from "../../utils";
import { NodePrinter } from "../NodePrinter";

const NO_STARS_ON_NEW_LINE_OPTIONS = { printStarsOnNewLine: false } as const;

export class JSDocStructurePrinter extends NodePrinter<OptionalKind<JSDocStructure> | string | WriterFunction> {
  #tagPrinter: ReturnType<import("../../factories").StructurePrinterFactory["forJSDocTag"]> | undefined;

  printDocs(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<JSDocStructure> | string | WriterFunction> | undefined) {
    if (structures == null)
      return;

    for (let i = 0; i < structures.length; i++) {
      this.printText(writer, structures[i]);
      writer.newLine();
    }
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<JSDocStructure> | string | WriterFunction) {
    const text = this.#getText(writer, structure);

    if (!text.includes("\n")) {
      if (text.length === 0)
        writer.write("/** */");
      else if (text.charCodeAt(text.length - 1) === 32)
        writer.write(`/** ${text}*/`);
      else
        writer.write(`/** ${text} */`);
      return;
    }

    let output = "/**";
    let lineStart = 0;
    const textLen = text.length;
    let isFirstLine = true;
    while (true) {
      const nlIndex = text.indexOf("\n", lineStart);
      const rawEnd = nlIndex === -1 ? textLen : nlIndex;
      const lineEnd = rawEnd > lineStart && text.charCodeAt(rawEnd - 1) === 13 ? rawEnd - 1 : rawEnd;

      if (!isFirstLine || lineEnd > lineStart) {
        if (lineEnd > lineStart)
          output += `\n * ${text.slice(lineStart, lineEnd)}`;
        else
          output += "\n *";
      }
      isFirstLine = false;

      if (nlIndex === -1)
        break;
      lineStart = nlIndex + 1;
    }

    writer.write(`${output}\n */`);
  }

  #getText(writer: CodeBlockWriter, structure: OptionalKind<JSDocStructure> | string | WriterFunction): string {
    if (typeof structure === "string")
      return structure;
    if (typeof structure === "function") {
      const tempWriter = this.getNewWriter(writer);
      structure(tempWriter);
      return tempWriter.toString();
    }

    const tags = structure.tags;
    const hasTags = tags != null && tags.length > 0;
    if (!hasTags) {
      if (!structure.description)
        return "";
      if (typeof structure.description === "string")
        return structure.description;
    } else if ((structure.description == null || typeof structure.description === "string") && areAllSimpleJSDocTags(tags)) {
      let text = structure.description || "";
      for (let i = 0; i < tags.length; i++) {
        if (text.length > 0 || i > 0)
          text += "\n";
        const tag = tags[i];
        if (typeof tag === "string")
          text += tag;
        else {
          text += `@${tag.tagName}`;
          if (tag.text) {
            if (!StringUtils.startsWithNewLine(tag.text as string))
              text += " ";
            text += tag.text;
          }
        }
      }
      return text;
    }

    const tempWriter = this.getNewWriter(writer);
    if (structure.description)
      printTextFromStringOrWriter(tempWriter, structure.description);
    if (hasTags) {
      if (tempWriter.getLength() > 0)
        tempWriter.newLine();
      (this.#tagPrinter ??= this.factory.forJSDocTag(NO_STARS_ON_NEW_LINE_OPTIONS)).printTexts(tempWriter, tags);
    }
    return tempWriter.toString();
  }
}

function areAllSimpleJSDocTags(
  tags: ReadonlyArray<OptionalKind<JSDocTagStructure> | string | WriterFunction>,
): boolean {
  for (let i = 0; i < tags.length; i++) {
    const tag = tags[i];
    if (typeof tag === "string")
      continue;
    if (typeof tag !== "object" || tag == null)
      return false;
    if (tag.leadingTrivia != null || tag.trailingTrivia != null)
      return false;
    if (tag.text != null && typeof tag.text !== "string")
      return false;
  }
  return true;
}
