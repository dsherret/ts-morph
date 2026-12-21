import { ArrayUtils, errors, StringUtils, ts } from "@ts-morph/common";
import { getNodesToReturn, insertIntoParentTextRange, removeChildren, replaceTextPossiblyCreatingChildNodes, verifyAndGetIndex } from "../../../manipulation";
import { getPreviousMatchingPos } from "../../../manipulation/textSeek";
import { JSDocSpecificStructure, JSDocStructure, JSDocTagStructure, OptionalKind, StructureKind } from "../../../structures";
import { WriterFunction } from "../../../types";
import { CharCodes, getNotFoundErrorMessageForNameOrFindFunction, getTextFromStringOrWriter } from "../../../utils";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { Node } from "../common";
import { JSDocTag } from "./JSDocTag";
import { getTextWithoutStars } from "./utils/getTextWithoutStars";

export const JSDocBase = Node;
/**
 * JS doc node.
 */
export class JSDoc extends JSDocBase<ts.JSDoc> {
  /**
   * Gets if this JS doc spans multiple lines.
   */
  isMultiLine() {
    const text = this._sourceFile.getFullText();
    const nlPos = text.indexOf("\n", this.getStart());
    return nlPos !== -1 && nlPos < this.getEnd();
  }

  /**
   * Gets a tag by tag name or returns undefined if it doesn't exist.
   * @param tagName - Name of the tag (ex. `"param"` for `&#64;param`).
   */
  getTag(tagName: string): JSDocTag | undefined;
  /**
   * Gets a tag by a find function or returns undefined if it doesn't exist.
   * @param findFunction - Function to use to find the tag.
   */
  getTag(findFunction: (tag: JSDocTag) => boolean): JSDocTag | undefined;
  /** @internal */
  getTag(tagNameOrFindFunction: string | ((tag: JSDocTag) => boolean)): JSDocTag | undefined;
  getTag(tagNameOrFindFunction: string | ((tag: JSDocTag) => boolean)): JSDocTag | undefined {
    const tags = this.compilerNode.tags;
    if (tags == null || tags.length === 0)
      return undefined;

    if (typeof tagNameOrFindFunction === "string") {
      for (let i = 0; i < tags.length; i++) {
        if (tags[i].tagName.text === tagNameOrFindFunction)
          return this._getNodeFromCompilerNode(tags[i]);
      }
      return undefined;
    }

    for (let i = 0; i < tags.length; i++) {
      const tag = this._getNodeFromCompilerNode(tags[i]);
      if (tagNameOrFindFunction(tag))
        return tag;
    }
    return undefined;
  }

  /**
   * Gets a tag by tag name or throws if it doesn't exist.
   * @param tagName - Name of the tag (ex. `"param"` for `&#64;param`).
   * @param message - Optional error message.
   */
  getTagOrThrow(tagName: string, message?: string | (() => string)): JSDocTag;
  /**
   * Gets a tag by a find function or throws if it doesn't exist.
   * @param findFunction - Function to use to find the tag.
   * @param message - Optional error message.
   */
  getTagOrThrow(findFunction: (tag: JSDocTag) => boolean, message?: string | (() => string)): JSDocTag;
  getTagOrThrow(
    tagNameOrFindFunction: string | ((tag: JSDocTag) => boolean),
    message?: string | (() => string),
  ): JSDocTag {
    return errors.throwIfNullOrUndefined(
      this.getTag(tagNameOrFindFunction),
      message ?? (() => getNotFoundErrorMessageForNameOrFindFunction("JS doc tag", tagNameOrFindFunction)),
      this,
    );
  }

  /**
   * Gets the tags of the JSDoc.
   */
  getTags(): JSDocTag[] {
    return this.compilerNode.tags?.map(t => this._getNodeFromCompilerNode(t)) ?? [];
  }

  /**
   * Gets the JSDoc's text without the surrounding slashes and stars.
   */
  getInnerText() {
    return getTextWithoutStars(this._sourceFile.getFullText(), this.getStart(), this.getEnd());
  }

  /** Gets the comment property. Use `#getCommentText()` to get the text of the JS doc comment if necessary. */
  getComment() {
    if (this.compilerNode.comment == null)
      return undefined;
    else if (typeof this.compilerNode.comment === "string")
      return this.compilerNode.comment;
    else
      return this.compilerNode.comment.map(n => this._getNodeFromCompilerNode(n));
  }

  /** Gets the text of the JS doc comment. */
  getCommentText() {
    if (typeof this.compilerNode.comment === "string")
      return this.compilerNode.comment;
    else
      return ts.getTextOfJSDocComment(this.compilerNode.comment);
  }

  /**
   * Gets the description from the JS doc comment.
   * @remarks This will contain a leading newline if the jsdoc is multi-line.
   */
  getDescription() {
    const sourceFileText = this._sourceFile.getFullText();
    const firstTag = this.compilerNode.tags?.[0];
    const endSearchStart = firstTag != null ? firstTag.getStart(this._sourceFile.compilerNode) : this.getEnd() - 2; // -2 for star slash
    const startOrSpacePos = this.getStart() + 3; // +3 for slash star star
    const start = sourceFileText.charCodeAt(startOrSpacePos) === CharCodes.SPACE ? startOrSpacePos + 1 : startOrSpacePos;

    const endOrNewLinePos = getPreviousMatchingPos(
      sourceFileText,
      endSearchStart,
      charCode => charCode === CharCodes.NEWLINE || !StringUtils.isWhitespaceCharCode(charCode) && charCode !== CharCodes.ASTERISK,
    );
    const endPos = getPreviousMatchingPos(
      sourceFileText,
      endOrNewLinePos,
      charCode => charCode !== CharCodes.NEWLINE && charCode !== CharCodes.CARRIAGE_RETURN,
    );

    return getTextWithoutStars(sourceFileText, start, Math.max(start, endPos));
  }

  /**
   * Sets the description.
   * @param textOrWriterFunction - Text or writer function to set.
   */
  setDescription(textOrWriterFunction: string | WriterFunction) {
    const firstTag = this.compilerNode.tags?.[0];
    // start at `/**` because TypeScript's leading JSDocText child for inline links starts at `this.getStart()`
    const startEditPos = this.getStart();
    const endEditPos = firstTag != null
      ? getPreviousMatchingPos(this._sourceFile.getFullText(), firstTag.getStart(this._sourceFile.compilerNode), c => c === CharCodes.ASTERISK) - 1
      : this.getEnd() - 2;

    replaceTextPossiblyCreatingChildNodes({
      parent: this,
      newText: "/**" + getFormattedDescriptionText(this, textOrWriterFunction),
      replacePos: startEditPos,
      replacingLength: endEditPos - startEditPos,
    });

    return this;
  }

  /**
   * Adds a JS doc tag.
   * @param structure - Tag structure to add.
   */
  addTag(structure: OptionalKind<JSDocTagStructure>) {
    return this.addTags([structure])[0];
  }

  /**
   * Adds JS doc tags.
   * @param structures - Tag structures to add.
   */
  addTags(structures: ReadonlyArray<OptionalKind<JSDocTagStructure>>) {
    return this.insertTags(this.compilerNode.tags?.length ?? 0, structures);
  }

  /**
   * Inserts a JS doc tag at the specified index.
   * @param index - Index to insert at.
   * @param structure - Tag structure to insert.
   */
  insertTag(index: number, structure: OptionalKind<JSDocTagStructure>) {
    return this.insertTags(index, [structure])[0];
  }

  /**
   * Inserts JS doc tags at the specified index.
   * @param index - Index to insert at.
   * @param structures - Tag structures to insert.
   */
  insertTags(index: number, structures: ReadonlyArray<OptionalKind<JSDocTagStructure>>) {
    if (ArrayUtils.isNullOrEmpty(structures))
      return [];

    const tags = this.getTags();
    index = verifyAndGetIndex(index, tags.length);

    if (tags.length === 0 && !this.isMultiLine()) {
      const structurePrinter = this._context.structurePrinterFactory.forJSDoc();
      this.replaceWithText(writer => {
        structurePrinter.printText(writer, {
          description: this.getDescription(),
          tags: structures as OptionalKind<JSDocTagStructure>[],
        });
      });
    } else {
      const writer = this._getWriterWithQueuedIndentation();
      const structurePrinter = this._context.structurePrinterFactory.forJSDocTag({ printStarsOnNewLine: true });

      writer.newLine().write(" * ");
      structurePrinter.printTexts(writer, structures);
      writer.newLine().write(" *");
      writer.conditionalWrite(index < tags.length, " ");

      const replaceStart = getReplaceStart.call(this);
      const replaceEnd = getReplaceEnd.call(this);

      insertIntoParentTextRange({
        parent: this,
        insertPos: replaceStart,
        replacing: { textLength: replaceEnd - replaceStart },
        newText: writer.toString(),
      });
    }

    return getNodesToReturn(tags, this.getTags(), index, false);

    function getReplaceStart(this: JSDoc) {
      const searchStart = index < tags.length ? tags[index].getStart() : this.getEnd() - 2; // -2 for star slash
      const maxMin = this.getStart() + 3; // +3 for star star slash
      return Math.max(
        maxMin,
        getPreviousMatchingPos(
          this.getSourceFile().getFullText(),
          searchStart,
          charCode => !StringUtils.isWhitespaceCharCode(charCode) && charCode !== CharCodes.ASTERISK,
        ),
      );
    }

    function getReplaceEnd(this: JSDoc) {
      if (index < tags.length)
        return tags[index].getStart();
      return this.getEnd() - 1; // -1 is for slash
    }
  }

  /**
   * Removes this JSDoc.
   */
  remove() {
    removeChildren({
      children: [this],
      removeFollowingSpaces: true,
      removeFollowingNewLines: true,
    });
  }

  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   */
  set(structure: Partial<JSDocStructure>) {
    callBaseSet(JSDocBase.prototype, this, structure);

    if (structure.tags != null) {
      return this.replaceWithText(writer => {
        this._context.structurePrinterFactory.forJSDoc().printText(writer, {
          description: structure.description ?? this.getDescription(),
          tags: structure.tags,
        });
      });
    } else if (structure.description != null) {
      this.setDescription(structure.description);
    }

    return this;
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): JSDocStructure {
    return callBaseGetStructure<JSDocSpecificStructure>(JSDocBase.prototype, this, {
      kind: StructureKind.JSDoc,
      description: this.getDescription(),
      tags: this.getTags().map(t => t.getStructure()),
    });
  }
}

function getFormattedDescriptionText(jsDoc: JSDoc, textOrWriterFunction: string | WriterFunction) {
  const text = getTextFromStringOrWriter(jsDoc._getWriter(), textOrWriterFunction);
  const firstNl = text.indexOf("\n");
  if (firstNl === -1 && (jsDoc.compilerNode.tags?.length ?? 0) === 0)
    return " " + text + " ";

  const indentationText = jsDoc.getIndentationText();
  const newLineKind = jsDoc._context.manipulationSettings.getNewLineKindAsString();
  const emptyLinePrefix = `${indentationText} *`;
  const contentLinePrefix = `${indentationText} * `;

  let linesText = "";
  let lineStart = 0;
  let lineIndex = 0;
  let hasOutputLine = false;
  while (true) {
    const nlPos = text.indexOf("\n", lineStart);
    const rawEnd = nlPos === -1 ? text.length : nlPos;
    const lineEnd = nlPos !== -1 && rawEnd > lineStart && text.charCodeAt(rawEnd - 1) === CharCodes.CARRIAGE_RETURN ? rawEnd - 1 : rawEnd;

    if (lineIndex > 0 || lineEnd > lineStart) {
      if (hasOutputLine)
        linesText += newLineKind;
      hasOutputLine = true;
      linesText += lineEnd === lineStart ? emptyLinePrefix : contentLinePrefix + text.substring(lineStart, lineEnd);
    }

    if (nlPos === -1)
      break;
    lineStart = nlPos + 1;
    lineIndex++;
  }

  return newLineKind + linesText + newLineKind + indentationText + " ";
}
