import { errors, StringUtils, SyntaxKind, ts } from "@ts-morph/common";
import { CodeBlockWriter } from "../../../../codeBlockWriter";
import {
  endsWithSingleLineComment,
  getNodesToReturn,
  hasPotentialTrailingComment,
  insertIntoParentTextRange,
  removeChildren,
  verifyAndGetIndex,
} from "../../../../manipulation";
import { IndentationText } from "../../../../options";
import { NewLineFormattingStructuresPrinter, SpaceFormattingStructuresPrinter } from "../../../../structurePrinters";
import { JsxAttributedNodeStructure, JsxAttributeStructure, JsxSpreadAttributeStructure, OptionalKind } from "../../../../structures";
import { Constructor } from "../../../../types";
import { CharCodes, getNotFoundErrorMessageForNameOrFindFunction } from "../../../../utils";
import { JsxAttributeLike } from "../../aliases";
import { callBaseGetStructure } from "../../callBaseGetStructure";
import { callBaseSet } from "../../callBaseSet";
import { Node } from "../../common";
import { hasLineBreakInRange } from "../../general/helpers/whitespaceHelpers";
import { compilerNodeTextEquals } from "../../name/helpers/compilerNodeNameHelpers";
import { JsxTagNamedNode } from "./JsxTagNamedNode";

const GREATER_THAN = ">".charCodeAt(0);
const SLASH = "/".charCodeAt(0);
const LINE_SEPARATOR = 0x2028;
const PARAGRAPH_SEPARATOR = 0x2029;

export type JsxAttributedNodeExtensionType = Node<ts.Node & { attributes: ts.JsxAttributes }> & JsxTagNamedNode;

export interface JsxAttributedNode {
  /**
   * Gets the JSX element's attributes.
   */
  getAttributes(): JsxAttributeLike[];
  /**
   * Gets an attribute by name or returns undefined when it can't be found.
   * @param name - Name to search for.
   */
  getAttribute(name: string): JsxAttributeLike | undefined;
  /**
   * Gets an attribute by a find function or returns undefined when it can't be found.
   * @param findFunction - Find function.
   */
  getAttribute(findFunction: (attribute: JsxAttributeLike) => boolean): JsxAttributeLike | undefined;
  /**
   * Gets an attribute by name or throws when it can't be found.
   * @param name - Name to search for.
   */
  getAttributeOrThrow(name: string): JsxAttributeLike;
  /**
   * Gets an attribute by a find function or throws when it can't be found.
   * @param findFunction - Find function.
   */
  getAttributeOrThrow(findFunction: (attribute: JsxAttributeLike) => boolean): JsxAttributeLike;
  /**
   * Adds an attribute into the element.
   * @param attribute - Attribute structure to add.
   * @param options - Options.
   */
  addAttribute(
    attribute: OptionalKind<JsxAttributeStructure> | JsxSpreadAttributeStructure,
    options?: { useNewLines?: boolean },
  ): JsxAttributeLike;
  /**
   * Adds attributes into the element.
   * @param attributes - Attribute structures to add.
   * @param options - Options.
   */
  addAttributes(
    attributes: ReadonlyArray<OptionalKind<JsxAttributeStructure> | JsxSpreadAttributeStructure>,
    options?: { useNewLines?: boolean },
  ): JsxAttributeLike[];
  /**
   * Inserts an attribute into the element.
   * @param index - Child index to insert at.
   * @param attribute - Attribute structure to insert.
   * @param options - Options.
   */
  insertAttribute(
    index: number,
    attribute: OptionalKind<JsxAttributeStructure> | JsxSpreadAttributeStructure,
    options?: { useNewLines?: boolean },
  ): JsxAttributeLike;
  /**
   * Inserts attributes into the element.
   * @param index - Child index to insert at.
   * @param attributes - Attribute structures to insert.
   * @param options - Options.
   */
  insertAttributes(
    index: number,
    attributes: ReadonlyArray<OptionalKind<JsxAttributeStructure> | JsxSpreadAttributeStructure>,
    options?: { useNewLines?: boolean },
  ): JsxAttributeLike[];
}

export function JsxAttributedNode<T extends Constructor<JsxAttributedNodeExtensionType>>(Base: T): Constructor<JsxAttributedNode> & T {
  return class extends Base implements JsxAttributedNode {
    getAttributes() {
      return this.compilerNode.attributes.properties.map(p => this._getNodeFromCompilerNode(p));
    }

    getAttributeOrThrow(nameOrFindFunction: string | ((attribute: JsxAttributeLike) => boolean)) {
      return errors.throwIfNullOrUndefined(
        this.getAttribute(nameOrFindFunction),
        () => getNotFoundErrorMessageForNameOrFindFunction("attribute", nameOrFindFunction),
      );
    }

    getAttribute(nameOrFindFunction: string | ((attribute: JsxAttributeLike) => boolean)) {
      const properties = this.compilerNode.attributes.properties;
      if (typeof nameOrFindFunction === "string") {
        const sourceFile = this._sourceFile.compilerNode;
        for (let i = 0; i < properties.length; i++) {
          const prop = properties[i];
          if (prop.kind === SyntaxKind.JsxAttribute && compilerNodeTextEquals(prop.name, nameOrFindFunction, sourceFile))
            return this._getNodeFromCompilerNode(prop);
        }
        return undefined;
      }

      for (let i = 0; i < properties.length; i++) {
        const node = this._getNodeFromCompilerNode(properties[i]);
        if (nameOrFindFunction(node))
          return node;
      }
      return undefined;
    }

    addAttribute(structure: OptionalKind<JsxAttributeStructure> | JsxSpreadAttributeStructure, options?: { useNewLines?: boolean }) {
      return this.addAttributes([structure], options)[0];
    }

    addAttributes(structures: ReadonlyArray<OptionalKind<JsxAttributeStructure> | JsxSpreadAttributeStructure>, options?: { useNewLines?: boolean }) {
      return this.insertAttributes(this.compilerNode.attributes.properties.length, structures, options);
    }

    insertAttribute(index: number, structure: OptionalKind<JsxAttributeStructure> | JsxSpreadAttributeStructure, options?: { useNewLines?: boolean }) {
      return this.insertAttributes(index, [structure], options)[0];
    }

    insertAttributes(
      index: number,
      structures: ReadonlyArray<OptionalKind<JsxAttributeStructure> | JsxSpreadAttributeStructure>,
      options: { useNewLines?: boolean } = {},
    ) {
      if (structures.length === 0)
        return [];

      const properties = this.compilerNode.attributes.properties;
      const originalChildrenCount = properties.length;
      index = verifyAndGetIndex(index, originalChildrenCount);

      const attributesNode = this.getNodeProperty("attributes");
      const attributesSyntaxList = attributesNode.getFirstChildByKindOrThrow(SyntaxKind.SyntaxList);
      const sourceFile = this._sourceFile.compilerNode;
      const fullText = sourceFile.text;
      const attrAreaStart = attributesSyntaxList.getPos();
      const closeTokenStart = getCloseTokenStart(this, attributesNode, fullText);
      const useNewLines = getUseNewLines(properties, attrAreaStart, closeTokenStart, fullText, sourceFile, options);

      const nextAttr = index < originalChildrenCount ? properties[index] : undefined;
      const followingBound = nextAttr != null ? nextAttr.getStart(sourceFile) : closeTokenStart;

      if (!useNewLines) {
        const insertPos = index === 0 ? attrAreaStart : properties[index - 1].end;
        const writer = needsQueuedIndentationForJsxAttributes(structures)
          ? this._getWriterWithQueuedChildIndentation()
          : this._getWriter();
        const structuresPrinter = new SpaceFormattingStructuresPrinter(this._context.structurePrinterFactory.forJsxAttributeDecider());
        structuresPrinter.printText(writer, structures);

        let newText = " " + writer.toString();
        let replacingLength = 0;
        if (endsWithSingleLineComment(newText) && !hasLineBreakInRange(fullText, insertPos, followingBound)) {
          const spacesEnd = skipHorizontalSpacesForward(fullText, insertPos, followingBound);
          replacingLength = spacesEnd - insertPos;
          const newLine = this._context.manipulationSettings.getNewLineKindAsString();
          const trailingIndent = nextAttr != null
            ? getMultiLineAttributeIndent(this, properties, index, attrAreaStart, fullText, sourceFile)
            : getLineIndentationText(fullText, this.getStartLinePos());
          newText += newLine + trailingIndent;
        }

        insertIntoParentTextRange({
          insertPos,
          newText,
          parent: attributesSyntaxList,
          replacing: replacingLength > 0 ? { textLength: replacingLength } : undefined,
        });

        return getNodesToReturn(originalChildrenCount, this.getAttributes(), index, false);
      }

      const baseInsertPos = index === 0 ? attrAreaStart : properties[index - 1].end;
      const insertPos = getEndAfterSameLineTrailingComments(fullText, baseInsertPos);
      const attrIndent = getMultiLineAttributeIndent(this, properties, index, attrAreaStart, fullText, sourceFile);
      const writer = createWriterWithIndent(this, attrIndent);
      const structuresPrinter = new NewLineFormattingStructuresPrinter(this._context.structurePrinterFactory.forJsxAttributeDecider());
      structuresPrinter.printText(writer, structures);

      const newLine = this._context.manipulationSettings.getNewLineKindAsString();
      let newText = writer.toString();
      if (!StringUtils.startsWithNewLine(newText))
        newText = newLine + newText;

      const spacesEnd = skipHorizontalSpacesForward(fullText, insertPos, followingBound);
      let replacingLength = 0;

      if (hasLineBreakAt(fullText, spacesEnd, followingBound))
        replacingLength = spacesEnd - insertPos;
      else if (nextAttr != null) {
        if (!hasLineBreakInRange(fullText, spacesEnd, followingBound)) {
          replacingLength = spacesEnd - insertPos;
          if (!StringUtils.endsWithNewLine(newText))
            newText += newLine;
          newText += attrIndent;
        }
      } else if (!hasLineBreakInRange(fullText, spacesEnd, closeTokenStart)) {
        // preserve bracket-same-line style when the tag was already multi-line with `>`/`/>` on the last attribute's line
        const tagAlreadyMultiLine = hasLineBreakInRange(fullText, attrAreaStart, closeTokenStart);
        if (!tagAlreadyMultiLine || endsWithSingleLineComment(newText)) {
          replacingLength = spacesEnd - insertPos;
          if (!StringUtils.endsWithNewLine(newText))
            newText += newLine;
          newText += getLineIndentationText(fullText, this.getStartLinePos());
        }
      }

      insertIntoParentTextRange({
        insertPos,
        newText,
        parent: attributesSyntaxList,
        replacing: replacingLength > 0 ? { textLength: replacingLength } : undefined,
      });

      return getNodesToReturn(originalChildrenCount, this.getAttributes(), index, false);
    }

    set(structure: Partial<JsxAttributedNodeStructure>) {
      callBaseSet(Base.prototype, this, structure);

      if (structure.attributes != null) {
        const existingAttributes = this.getAttributes();
        if (existingAttributes.length === 1)
          existingAttributes[0].remove();
        else if (existingAttributes.length > 1) {
          const firstStart = existingAttributes[0].getStart();
          const lastEnd = existingAttributes[existingAttributes.length - 1].getEnd();
          const slashIdx = this._sourceFile.compilerNode.text.indexOf("/", firstStart);
          if (slashIdx !== -1 && slashIdx < lastEnd) {
            for (const attr of existingAttributes)
              attr.remove();
          } else {
            removeChildren({
              children: existingAttributes,
              removePrecedingNewLines: true,
              removePrecedingSpaces: true,
            });
          }
        }
        this.addAttributes(structure.attributes);
      }

      return this;
    }

    getStructure(): JsxAttributedNodeStructure {
      return callBaseGetStructure<JsxAttributedNodeStructure>(Base.prototype, this, {
        attributes: this.getAttributes().map(a => a.getStructure()),
      });
    }
  };
}

function getCloseTokenStart(node: JsxAttributedNodeExtensionType, attributesNode: Node, fullText: string): number {
  const nodeEnd = node.compilerNode.end;
  if (node.compilerNode.kind === SyntaxKind.JsxOpeningElement) {
    if (nodeEnd > 0 && fullText.charCodeAt(nodeEnd - 1) === GREATER_THAN)
      return nodeEnd - 1;
  } else if (node.compilerNode.kind === SyntaxKind.JsxSelfClosingElement) {
    if (nodeEnd > 1 && fullText.charCodeAt(nodeEnd - 1) === GREATER_THAN && fullText.charCodeAt(nodeEnd - 2) === SLASH)
      return nodeEnd - 2;
  }
  return attributesNode.getNextSibling()?.getStart() ?? nodeEnd;
}

function getUseNewLines(
  properties: ts.NodeArray<ts.JsxAttributeLike>,
  attrAreaStart: number,
  closeTokenStart: number,
  fullText: string,
  sourceFile: ts.SourceFile,
  options: { useNewLines?: boolean },
): boolean {
  if (options.useNewLines != null)
    return options.useNewLines;

  if (properties.length === 0)
    return hasLineBreakInRange(fullText, attrAreaStart, closeTokenStart);

  if (properties.length === 1) {
    const firstAttr = properties[0];
    return hasLineBreakInRange(fullText, attrAreaStart, firstAttr.getStart(sourceFile))
      || hasLineBreakInRange(fullText, firstAttr.end, closeTokenStart);
  }

  let previousEnd = properties[0].end;
  for (let i = 1; i < properties.length; i++) {
    const currentStart = properties[i].getStart(sourceFile);
    if (!hasLineBreakInRange(fullText, previousEnd, currentStart))
      return false;
    previousEnd = properties[i].end;
  }
  return true;
}

function getEndAfterSameLineTrailingComments(fullText: string, pos: number): number {
  if (!hasPotentialTrailingComment(fullText, pos))
    return pos;
  const commentRanges = ts.getTrailingCommentRanges(fullText, pos);
  if (commentRanges == null || commentRanges.length === 0)
    return pos;
  return commentRanges[commentRanges.length - 1].end;
}

function getMultiLineAttributeIndent(
  node: JsxAttributedNodeExtensionType,
  properties: ts.NodeArray<ts.JsxAttributeLike>,
  index: number,
  attrAreaStart: number,
  fullText: string,
  sourceFile: ts.SourceFile,
): string {
  if (index > 0) {
    const prevIndent = tryGetOwnLineAttributeIndent(properties, index - 1, attrAreaStart, fullText, sourceFile);
    if (prevIndent != null)
      return prevIndent;
  }
  if (index < properties.length) {
    const nextIndent = tryGetOwnLineAttributeIndent(properties, index, attrAreaStart, fullText, sourceFile);
    if (nextIndent != null)
      return nextIndent;
  }
  for (let i = 0; i < properties.length; i++) {
    if (i === index - 1 || i === index)
      continue;
    const indent = tryGetOwnLineAttributeIndent(properties, i, attrAreaStart, fullText, sourceFile);
    if (indent != null)
      return indent;
  }
  return getLineIndentationText(fullText, node.getStartLinePos()) + node._context.manipulationSettings.getIndentationText();
}

function tryGetOwnLineAttributeIndent(
  properties: ts.NodeArray<ts.JsxAttributeLike>,
  attrIndex: number,
  attrAreaStart: number,
  fullText: string,
  sourceFile: ts.SourceFile,
): string | undefined {
  const attrStart = properties[attrIndex].getStart(sourceFile);
  const lineStart = getLineStartPos(fullText, attrStart);
  const prevEnd = attrIndex === 0 ? attrAreaStart : properties[attrIndex - 1].end;
  if (lineStart <= prevEnd)
    return undefined;
  return getLineIndentationText(fullText, lineStart);
}

function createWriterWithIndent(node: JsxAttributedNodeExtensionType, indentText: string): CodeBlockWriter {
  const writer = node._getWriter();
  if (indentText.length === 0)
    return writer;

  const settingsIndent = node._context.manipulationSettings.getIndentationText();
  if (isOnlyChar(indentText, CharCodes.TAB)) {
    const tabWriter = settingsIndent === IndentationText.Tab
      ? writer
      : new CodeBlockWriter({ ...writer.getOptions(), useTabs: true });
    tabWriter.setIndentationLevel(indentText.length);
    return tabWriter;
  }

  if (isOnlyChar(indentText, CharCodes.SPACE)) {
    const spaceWriter = settingsIndent !== IndentationText.Tab
      ? writer
      : new CodeBlockWriter({ ...writer.getOptions(), indentNumberOfSpaces: 4, useTabs: false });
    spaceWriter.setIndentationLevel(indentText);
    return spaceWriter;
  }

  writer.setIndentationLevel(indentText);
  return writer;
}

function needsQueuedIndentationForJsxAttributes(
  structures: ReadonlyArray<OptionalKind<JsxAttributeStructure> | JsxSpreadAttributeStructure>,
): boolean {
  for (let i = 0; i < structures.length; i++) {
    const s = structures[i];
    if (s.leadingTrivia != null || s.trailingTrivia != null)
      return true;
    if ("expression" in s) {
      if (typeof s.expression !== "string" || s.expression.includes("\n") || s.expression.includes("//"))
        return true;
    } else {
      if (typeof s.name === "string") {
        if (s.name.includes("\n") || s.name.includes("//"))
          return true;
      } else if (s.name.namespace.includes("\n") || s.name.name.includes("\n")) {
        return true;
      }
      if (s.initializer != null && (typeof s.initializer !== "string" || s.initializer.includes("\n") || s.initializer.includes("//")))
        return true;
    }
  }
  return false;
}

function skipHorizontalSpacesForward(fullText: string, pos: number, maxPos: number): number {
  while (pos < maxPos) {
    const ch = fullText.charCodeAt(pos);
    if (ch !== CharCodes.SPACE && ch !== CharCodes.TAB)
      break;
    pos++;
  }
  return pos;
}

function hasLineBreakAt(fullText: string, pos: number, maxPos: number): boolean {
  return pos < maxPos && isLineBreakCharCode(fullText.charCodeAt(pos));
}

function getLineStartPos(fullText: string, pos: number): number {
  let i = pos;
  while (i > 0 && !isLineBreakCharCode(fullText.charCodeAt(i - 1)))
    i--;
  return i;
}

function getLineIndentationText(fullText: string, lineStartPos: number): string {
  let pos = lineStartPos;
  while (pos < fullText.length) {
    const ch = fullText.charCodeAt(pos);
    if (ch !== CharCodes.SPACE && ch !== CharCodes.TAB)
      break;
    pos++;
  }
  return fullText.substring(lineStartPos, pos);
}

function isOnlyChar(text: string, charCode: number): boolean {
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) !== charCode)
      return false;
  }
  return true;
}

function isLineBreakCharCode(charCode: number): boolean {
  return charCode === CharCodes.NEWLINE
    || charCode === CharCodes.CARRIAGE_RETURN
    || charCode === LINE_SEPARATOR
    || charCode === PARAGRAPH_SEPARATOR;
}
