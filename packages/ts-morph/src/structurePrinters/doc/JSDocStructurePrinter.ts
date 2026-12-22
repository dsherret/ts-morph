import { StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { JSDocStructure, JSDocTagStructure, OptionalKind } from "../../structures";
import { WriterFunction } from "../../types";
import { printTextFromStringOrWriter } from "../../utils";
import { NodePrinter } from "../NodePrinter";

const NO_STARS_ON_NEW_LINE_OPTIONS = { printStarsOnNewLine: false } as const;

export class JSDocStructurePrinter extends NodePrinter<OptionalKind<JSDocStructure> | string | WriterFunction> {
  printDocs(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<JSDocStructure> | string | WriterFunction> | undefined) {
    if (structures == null)
      return;

    for (const structure of structures) {
      this.printText(writer, structure);
      writer.newLine();
    }
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<JSDocStructure> | string | WriterFunction) {
    const text = this.#getText(writer, structure);

    if (!text.includes("\n")) {
      writer.write("/** ");
      if (text.length > 0)
        writer.write(text);
      writer.spaceIfLastNot();
      writer.write("*/");
      return;
    }

    const lines = text.split(/\r?\n/);
    const startIndex = lines[0].length === 0 ? 1 : 0;

    writer.write("/**");
    writer.newLine();

    for (let i = startIndex; i < lines.length; i++) {
      writer.write(" *");

      if (lines[i].length > 0)
        writer.write(` ${lines[i]}`);

      writer.newLine();
    }

    writer.spaceIfLastNot();
    writer.write("*/");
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
      this.factory.forJSDocTag(NO_STARS_ON_NEW_LINE_OPTIONS).printTexts(tempWriter, tags);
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
