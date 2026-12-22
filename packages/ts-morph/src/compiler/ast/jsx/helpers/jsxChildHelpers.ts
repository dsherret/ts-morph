import { errors, ts } from "@ts-morph/common";
import { CodeBlockWriter } from "../../../../codeBlockWriter";
import { insertIntoParentTextRange, verifyAndGetIndex } from "../../../../manipulation";
import { printJsxBody } from "../../../../structurePrinters/jsx/printJsxBody";
import { JsxChildStructure } from "../../../../structures";
import { WriterFunction } from "../../../../types";
import { CharCodes, printTextFromStringOrWriter } from "../../../../utils";
import { JsxChild } from "../../aliases";
import { Node } from "../../common";
import { hasNewLineInRange } from "../../general/helpers/whitespaceHelpers";
import { getWriterWithIndentationLevel, getWriterWithQueuedIndentationLevel } from "../../general/helpers/writerHelpers";
import type { JsxElement } from "../JsxElement";
import type { JsxFragment } from "../JsxFragment";
import type { JsxText } from "../JsxText";

const LINE_SEPARATOR = 0x2028;
const PARAGRAPH_SEPARATOR = 0x2029;

type PreparedJsxChildItem =
  | { kind: "text"; text: string }
  | { kind: "structure"; structure: Exclude<JsxChildStructure, string | WriterFunction> };

/**
 * @internal
 */
export function getJsxChildren(parent: JsxElement | JsxFragment, options?: { includeTriviaWhiteSpaces?: boolean }): JsxChild[] {
  const compilerChildren = parent.compilerNode.children;
  if (options?.includeTriviaWhiteSpaces === false) {
    const result: JsxChild[] = [];
    for (let i = 0; i < compilerChildren.length; i++) {
      const child = compilerChildren[i];
      if (!isTriviaWhitespaceJsxText(child))
        result.push(parent._getNodeFromCompilerNode(child));
    }
    return result;
  }
  return compilerChildren.map(c => parent._getNodeFromCompilerNode(c));
}

/**
 * @internal
 */
export function addJsxChild(
  parent: JsxElement | JsxFragment,
  child: JsxChildStructure,
  options?: { useNewLines?: boolean },
): JsxChild {
  return insertJsxChild(parent, countMeaningfulJsxChildren(parent), child, options);
}

/**
 * @internal
 */
export function addJsxChildren(
  parent: JsxElement | JsxFragment,
  children: ReadonlyArray<JsxChildStructure>,
  options?: { useNewLines?: boolean },
): JsxChild[] {
  return insertJsxChildren(parent, countMeaningfulJsxChildren(parent), children, options);
}

/**
 * @internal
 */
export function insertJsxChild(
  parent: JsxElement | JsxFragment,
  index: number,
  child: JsxChildStructure,
  options?: { useNewLines?: boolean },
): JsxChild {
  const inserted = insertJsxChildrenInternal(parent, index, [child], options, true);
  if (inserted.length === 0)
    throw new errors.InvalidOperationError("Expected the JSX child to produce at least one non-trivia JSX child.");
  return inserted[0];
}

/**
 * @internal
 */
export function insertJsxChildren(
  parent: JsxElement | JsxFragment,
  index: number,
  children: ReadonlyArray<JsxChildStructure>,
  options?: { useNewLines?: boolean },
): JsxChild[] {
  return insertJsxChildrenInternal(parent, index, children, options, false);
}

/**
 * @internal
 */
export function removeJsxChild(parent: JsxElement | JsxFragment, childOrIndex: JsxChild | number) {
  if (typeof childOrIndex === "number") {
    const count = countMeaningfulJsxChildren(parent);
    if (count === 0)
      throw new errors.InvalidOperationError("Cannot remove a JSX child when none exist.");
    const targetIndex = verifyAndGetRemovalIndex(childOrIndex, count);
    const compilerChildren = parent.compilerNode.children;
    let meaningfulIndex = 0;
    for (let i = 0; i < compilerChildren.length; i++) {
      const child = compilerChildren[i];
      if (isTriviaWhitespaceJsxText(child))
        continue;
      if (meaningfulIndex === targetIndex) {
        parent._getNodeFromCompilerNode(child).remove();
        return;
      }
      meaningfulIndex++;
    }
    return;
  }

  if (childOrIndex.wasForgotten())
    throw new errors.InvalidOperationError("Cannot remove a JSX child that was already forgotten.");
  if (!parent.compilerNode.children.includes(childOrIndex.compilerNode))
    throw new errors.InvalidOperationError("Cannot remove a JSX child that is not a direct child of this node.");

  childOrIndex.remove();
}

/**
 * @internal
 */
export function getJsxTextReplaceRange(node: JsxText, fullText: string): [number, number] {
  const pos = node.getPos();
  const end = node.getEnd();
  if (isOnlyJsxWhitespaceInRange(fullText, pos, end))
    return [pos, end];

  return [
    getJsxChildStartAfterLeadingNewLine(node, fullText),
    getJsxChildEndBeforeTrailingNewLine(node, fullText),
  ];
}

/**
 * @internal
 */
export function setJsxBodyText(parent: JsxElement | JsxFragment, textOrWriterFunction: string | WriterFunction) {
  const writer = parent._getWriterWithIndentation();
  writer.newLine();
  if (typeof textOrWriterFunction !== "string" || textOrWriterFunction.length > 0) {
    const childWriter = new CodeBlockWriter(writer.getOptions());
    childWriter.setIndentationLevel(writer.getIndentationLevel() + 1);
    printTextFromStringOrWriter(childWriter, textOrWriterFunction);
    const raw = childWriter.toString();
    if (raw.length > 0) {
      const body = trimSingleTrailingNewLine(raw);
      const bodyPos = writer.getLength();
      writer.newLine();
      // splice via unsafeInsert so JSX text like `/*` or unpaired backticks cannot alter writer state
      if (body.length > 0)
        writer.unsafeInsert(bodyPos, body);
    }
  }
  writer.write(""); // write closing tag indentation
  setJsxBodyTextRaw(parent, writer.toString());
}

/**
 * @internal
 */
export function setJsxBodyTextInline(parent: JsxElement | JsxFragment, textOrWriterFunction: string | WriterFunction) {
  if (typeof textOrWriterFunction === "string" && !textOrWriterFunction.includes("\n")) {
    setJsxBodyTextRaw(parent, textOrWriterFunction);
    return;
  }
  const indentLevel = parent.getIndentationLevel();
  const writer = getWriterWithQueuedIndentationLevel(parent, indentLevel + 1);
  printTextFromStringOrWriter(writer, textOrWriterFunction);
  if (writer.isLastNewLine()) {
    writer.setIndentationLevel(Math.max(0, indentLevel - 1));
    writer.write(""); // indentation
  }
  setJsxBodyTextRaw(parent, writer.toString());
}

/**
 * @internal
 */
export function setJsxBodyFromStructure(
  parent: JsxElement | JsxFragment,
  structure: { children?: ReadonlyArray<JsxChildStructure>; bodyText?: string | WriterFunction },
) {
  if (structure.children != null || structure.bodyText != null) {
    const writer = parent._getWriterWithIndentation();
    printJsxBody(writer, parent._context.structurePrinterFactory, structure);
    if (writer.getLength() > 0)
      writer.write(""); // write closing tag indentation
    setJsxBodyTextRaw(parent, writer.toString());
  } else if (
    Object.prototype.hasOwnProperty.call(structure, "children")
    || Object.prototype.hasOwnProperty.call(structure, "bodyText")
  ) {
    setJsxBodyTextInline(parent, "");
  }
}

function insertJsxChildrenInternal(
  parent: JsxElement | JsxFragment,
  index: number,
  children: ReadonlyArray<JsxChildStructure>,
  options: { useNewLines?: boolean } | undefined,
  requireNonEmptyResult: boolean,
): JsxChild[] {
  if (children.length === 0)
    return [];

  const meaningfulChildren = getJsxChildren(parent, { includeTriviaWhiteSpaces: false });
  index = verifyAndGetIndex(index, meaningfulChildren.length);

  const preparedItems = prepareJsxChildItems(parent, children);
  const nonEmptyItems = preparedItems.filter(item => !isEmptyPreparedItem(item));
  if (nonEmptyItems.length === 0) {
    if (requireNonEmptyResult)
      throw new errors.InvalidOperationError("Expected the JSX child to produce at least one non-trivia JSX child.");
    return [];
  }

  const fullText = parent._sourceFile.getFullText();
  const opening = getOpeningNode(parent);
  const closing = getClosingNode(parent);
  const allHorizontalOnly = nonEmptyItems.every(isHorizontalOnlyPreparedItem);
  const useNewLines = options?.useNewLines ?? (
    meaningfulChildren.length === 0
      ? !allHorizontalOnly
      : hasNewLineInRange(fullText, opening.getEnd(), closing.getStart())
  );

  const prevChild = meaningfulChildren[index - 1] as JsxChild | undefined;
  const nextChild = meaningfulChildren[index] as JsxChild | undefined;

  // skip whitespace-only items in multi-line mode so they do not emit trailing spaces on blank lines
  const itemsToPrint = useNewLines
    ? nonEmptyItems.filter(item => !isWhitespaceOnlyPreparedItem(item))
    : nonEmptyItems;

  if (itemsToPrint.length === 0) {
    if (requireNonEmptyResult)
      throw new errors.InvalidOperationError("Expected the JSX child to produce at least one non-trivia JSX child.");
    return [];
  }

  if (!useNewLines && itemsToPrint.every(isWhitespaceOnlyPreparedItem)) {
    const producesMeaningfulText = !itemsToPrint.some(item => item.kind === "text" && hasAnyNewLine(item.text))
      && willHorizontalWhitespaceProduceMeaningfulText(opening, closing, meaningfulChildren, prevChild, nextChild, fullText);
    if (!producesMeaningfulText) {
      if (requireNonEmptyResult)
        throw new errors.InvalidOperationError("Expected the JSX child to produce at least one non-trivia JSX child.");
      return [];
    }
  }

  const syntaxList = parent.getChildSyntaxListOrThrow();
  const newLine = parent._context.manipulationSettings.getNewLineKindAsString();
  // measure indentation via CodeBlockWriter so fractional indentation levels (e.g. 2-space files under 4-space settings) match
  let indentLevel: number | undefined;
  const getIndentLevel = () => indentLevel ??= parent.getIndentationLevel();
  let childIndent: string | undefined;
  const getChildIndent = () => childIndent ??= getWriterIndentationText(getWriterWithIndentationLevel(parent, getIndentLevel() + 1));
  let parentIndent: string | undefined;
  const getParentIndent = () => parentIndent ??= getWriterIndentationText(getWriterWithIndentationLevel(parent, getIndentLevel()));
  const body = formatJsxChildItemsForInsert(parent, itemsToPrint, useNewLines, getIndentLevel, getChildIndent);

  let insertPos: number;
  let replacingLength = 0;
  let newText: string;
  let contentStart: number;
  let contentEnd: number;

  if (meaningfulChildren.length === 0) {
    insertPos = opening.getEnd();
    replacingLength = closing.getStart() - insertPos;
    if (useNewLines) {
      const ci = getChildIndent();
      const leadingIndentLen = body.startsWith(ci) ? ci.length : 0;
      newText = `${newLine}${body}${newLine}${getParentIndent()}`;
      contentStart = insertPos + newLine.length + leadingIndentLen;
      contentEnd = insertPos + newLine.length + body.length;
    } else {
      newText = body;
      contentStart = insertPos;
      contentEnd = insertPos + newText.length;
    }
  } else if (useNewLines) {
    const ci = getChildIndent();
    const leadingIndentLen = body.startsWith(ci) ? ci.length : 0;

    if (prevChild != null) {
      insertPos = getJsxChildEndBeforeTrailingNewLine(prevChild, fullText);
      const followingBound = nextChild != null ? getJsxChildStartAfterLeadingNewLine(nextChild, fullText) : closing.getStart();
      const spacesEnd = Node.isJsxText(prevChild) ? insertPos : skipHorizontalSpacesForward(fullText, insertPos, followingBound);
      replacingLength = spacesEnd - insertPos;

      if (hasNewLineAt(fullText, spacesEnd, followingBound))
        newText = `${newLine}${body}`;
      else {
        const trailingIndent = nextChild != null ? ci : getParentIndent();
        newText = `${newLine}${body}${newLine}${trailingIndent}`;
      }
    } else {
      insertPos = opening.getEnd();
      const nextStart = getJsxChildStartAfterLeadingNewLine(nextChild!, fullText);
      const spacesEnd = skipHorizontalSpacesForward(fullText, insertPos, nextStart);
      replacingLength = spacesEnd - insertPos;

      if (hasNewLineAt(fullText, spacesEnd, nextStart))
        newText = `${newLine}${body}`;
      else
        newText = `${newLine}${body}${newLine}${ci}`;
    }

    contentStart = insertPos + newLine.length + leadingIndentLen;
    contentEnd = insertPos + newLine.length + body.length;
  } else {
    insertPos = prevChild != null
      ? getJsxChildEndBeforeTrailingNewLine(prevChild, fullText)
      : getJsxChildStartAfterLeadingNewLine(nextChild!, fullText);
    newText = body;
    contentStart = insertPos;
    contentEnd = insertPos + newText.length;
  }

  insertIntoParentTextRange({
    insertPos,
    newText,
    parent: syntaxList,
    replacing: replacingLength > 0 ? { textLength: replacingLength } : undefined,
  });

  const trimLeading = !isWhitespaceOnlyPreparedItem(itemsToPrint[0]);
  const trimTrailing = !isWhitespaceOnlyPreparedItem(itemsToPrint[itemsToPrint.length - 1]);
  return getInsertedJsxChildren(parent, contentStart, contentEnd, trimLeading, trimTrailing);
}

function verifyAndGetRemovalIndex(index: number, length: number) {
  const newIndex = index < 0 ? length + index : index;
  if (newIndex < 0)
    throw new errors.InvalidOperationError(`Invalid index: The max negative index is ${length * -1}, but ${index} was specified.`);
  if (index >= length)
    throw new errors.InvalidOperationError(`Invalid index: The max index is ${length - 1}, but ${index} was specified.`);
  return newIndex;
}

function getOpeningNode(parent: JsxElement | JsxFragment) {
  return Node.isJsxElement(parent) ? parent.getOpeningElement() : parent.getOpeningFragment();
}

function getClosingNode(parent: JsxElement | JsxFragment) {
  return Node.isJsxElement(parent) ? parent.getClosingElement() : parent.getClosingFragment();
}

function setJsxBodyTextRaw(parent: JsxElement | JsxFragment, newText: string) {
  const opening = getOpeningNode(parent);
  const closing = getClosingNode(parent);

  insertIntoParentTextRange({
    insertPos: opening.getEnd(),
    newText,
    parent: parent.getChildSyntaxListOrThrow(),
    replacing: {
      textLength: closing.getStart() - opening.getEnd(),
    },
  });
}

function prepareJsxChildItems(parent: JsxElement | JsxFragment, children: ReadonlyArray<JsxChildStructure>): PreparedJsxChildItem[] {
  const result: PreparedJsxChildItem[] = [];
  for (const child of children) {
    if (typeof child === "string")
      result.push({ kind: "text", text: child });
    else if (typeof child === "function") {
      const writer = parent._getWriter();
      child(writer);
      result.push({ kind: "text", text: writer.toString() });
    } else {
      result.push({ kind: "structure", structure: child });
    }
  }
  return result;
}

function isEmptyPreparedItem(item: PreparedJsxChildItem) {
  return item.kind === "text" && item.text.length === 0;
}

function isWhitespaceOnlyPreparedItem(item: PreparedJsxChildItem) {
  return item.kind === "text" && isOnlyJsxWhitespace(item.text);
}

function isHorizontalOnlyPreparedItem(item: PreparedJsxChildItem) {
  return item.kind === "text" && isOnlyJsxWhitespace(item.text) && !hasAnyNewLine(item.text);
}

function formatJsxChildItemsForInsert(
  parent: JsxElement | JsxFragment,
  items: ReadonlyArray<PreparedJsxChildItem>,
  useNewLines: boolean,
  getIndentLevel: () => number,
  getChildIndent: () => string,
): string {
  let childPrinter: ReturnType<typeof parent._context.structurePrinterFactory.forJsxChildDecider> | undefined;
  const formatted: string[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const startsOnNewLine = useNewLines || (formatted.length > 0 && endsWithNewLine(formatted[formatted.length - 1]));
    // isolate each item in its own writer so JSX text like `/*` or unpaired backticks cannot leak state across siblings
    if (item.kind === "structure") {
      childPrinter ??= parent._context.structurePrinterFactory.forJsxChildDecider();
      // use setIndentationLevel so hangingIndent on multi-line opening tags uses childIndentationLevel
      const writer = getWriterWithIndentationLevel(parent, getIndentLevel() + 1);
      childPrinter.printText(writer, item.structure);
      let text = writer.toString();
      if (!startsOnNewLine) {
        const childIndent = getChildIndent();
        if (childIndent.length > 0 && text.startsWith(childIndent))
          text = text.slice(childIndent.length);
      }
      formatted.push(useNewLines ? trimSingleTrailingNewLine(text) : text);
    } else if (!startsOnNewLine && !item.text.includes("\n"))
      formatted.push(item.text);
    else {
      const childIndentLevel = getIndentLevel() + 1;
      const writer = startsOnNewLine
        ? getWriterWithIndentationLevel(parent, childIndentLevel)
        : getWriterWithQueuedIndentationLevel(parent, childIndentLevel);
      writer.write(item.text);
      const text = writer.toString();
      formatted.push(useNewLines ? trimSingleTrailingNewLine(text) : text);
    }
  }
  return formatted.join(useNewLines ? parent._context.manipulationSettings.getNewLineKindAsString() : "");
}

function endsWithNewLine(text: string) {
  return text.length > 0 && isNewLineCharCode(text.charCodeAt(text.length - 1));
}

function getWriterIndentationText(writer: CodeBlockWriter) {
  writer.write("");
  return writer.toString();
}

function willHorizontalWhitespaceProduceMeaningfulText(
  opening: Node,
  closing: Node,
  meaningfulChildren: ReadonlyArray<JsxChild>,
  prevChild: JsxChild | undefined,
  nextChild: JsxChild | undefined,
  fullText: string,
) {
  if (meaningfulChildren.length === 0)
    return true;
  if (prevChild != null && Node.isJsxText(prevChild))
    return true;
  if (prevChild == null && nextChild != null && Node.isJsxText(nextChild))
    return getJsxChildStartAfterLeadingNewLine(nextChild, fullText) === nextChild.getPos();

  const leftBound = prevChild != null ? prevChild.getEnd() : opening.getEnd();
  const rightBound = nextChild != null ? getJsxChildStartAfterLeadingNewLine(nextChild, fullText) : closing.getStart();
  return !hasAnyNewLineInRange(fullText, leftBound, rightBound);
}

function getInsertedJsxChildren(
  parent: JsxElement | JsxFragment,
  contentStart: number,
  contentEnd: number,
  trimLeading: boolean,
  trimTrailing: boolean,
): JsxChild[] {
  if (contentStart >= contentEnd)
    return [];

  const fullText = parent._sourceFile.getFullText();
  const sourceFile = parent._sourceFile.compilerNode;
  const [matchStart, matchEnd] = trimContentRange(fullText, contentStart, contentEnd, trimLeading, trimTrailing);

  const result: JsxChild[] = [];
  const compilerChildren = parent.compilerNode.children;
  for (let i = 0; i < compilerChildren.length; i++) {
    const child = compilerChildren[i];
    if (isTriviaWhitespaceJsxText(child))
      continue;
    const childStart = getCompilerJsxChildStartAfterLeadingNewLine(child, fullText, sourceFile);
    const childEnd = getCompilerJsxChildEndBeforeTrailingNewLine(child, fullText);
    if (childStart < matchEnd && childEnd > matchStart)
      result.push(parent._getNodeFromCompilerNode(child));
  }
  return result;
}

function trimContentRange(
  fullText: string,
  start: number,
  end: number,
  trimLeading: boolean,
  trimTrailing: boolean,
): [number, number] {
  let trimmedStart = start;
  if (trimLeading) {
    while (trimmedStart < end && isJsxWhitespace(fullText.charCodeAt(trimmedStart)))
      trimmedStart++;
  }

  let trimmedEnd = end;
  if (trimTrailing) {
    while (trimmedEnd > trimmedStart && isJsxWhitespace(fullText.charCodeAt(trimmedEnd - 1)))
      trimmedEnd--;
  }

  if (trimmedStart >= trimmedEnd)
    return [start, end];

  return [trimmedStart, trimmedEnd];
}

function getJsxChildEndBeforeTrailingNewLine(node: JsxChild, fullText: string): number {
  return getCompilerJsxChildEndBeforeTrailingNewLine(node.compilerNode, fullText);
}

function getCompilerJsxChildEndBeforeTrailingNewLine(node: ts.JsxChild, fullText: string): number {
  const end = node.end;
  if (!ts.isJsxText(node))
    return end;

  const pos = node.pos;
  let lastNonWsEnd = pos;
  for (let i = end - 1; i >= pos; i--) {
    if (!isJsxWhitespace(fullText.charCodeAt(i))) {
      lastNonWsEnd = i + 1;
      break;
    }
  }

  // stop before trailing newline trivia while keeping trailing horizontal spaces (e.g. `hello `)
  for (let i = lastNonWsEnd; i < end; i++) {
    if (isNewLineCharCode(fullText.charCodeAt(i)))
      return i;
  }

  return end;
}

function getJsxChildStartAfterLeadingNewLine(node: JsxChild, fullText: string): number {
  return getCompilerJsxChildStartAfterLeadingNewLine(node.compilerNode, fullText, node._sourceFile.compilerNode);
}

function getCompilerJsxChildStartAfterLeadingNewLine(node: ts.JsxChild, fullText: string, sourceFile: ts.SourceFile): number {
  if (!ts.isJsxText(node))
    return node.getStart(sourceFile);

  const pos = node.pos;
  const end = node.end;
  let firstNonWs = end;
  for (let i = pos; i < end; i++) {
    if (!isJsxWhitespace(fullText.charCodeAt(i))) {
      firstNonWs = i;
      break;
    }
  }

  for (let i = pos; i < firstNonWs; i++) {
    if (isNewLineCharCode(fullText.charCodeAt(i)))
      return firstNonWs;
  }

  return pos;
}

function isTriviaWhitespaceJsxText(node: ts.JsxChild): boolean {
  if (!ts.isJsxText(node))
    return false;
  // this is necessary for typescript < 3.4
  const oldNode = node as { containsOnlyWhiteSpaces?: boolean };
  if (typeof oldNode.containsOnlyWhiteSpaces === "boolean")
    return oldNode.containsOnlyWhiteSpaces;
  return node.containsOnlyTriviaWhiteSpaces;
}

function countMeaningfulJsxChildren(parent: JsxElement | JsxFragment): number {
  const compilerChildren = parent.compilerNode.children;
  let count = 0;
  for (let i = 0; i < compilerChildren.length; i++) {
    if (!isTriviaWhitespaceJsxText(compilerChildren[i]))
      count++;
  }
  return count;
}

function trimSingleTrailingNewLine(text: string): string {
  if (text.endsWith("\r\n"))
    return text.slice(0, -2);
  if (text.length > 0 && isNewLineCharCode(text.charCodeAt(text.length - 1)))
    return text.slice(0, -1);
  return text;
}

function skipHorizontalSpacesForward(fullText: string, pos: number, maxPos: number) {
  while (pos < maxPos && isHorizontalSpace(fullText.charCodeAt(pos)))
    pos++;
  return pos;
}

function hasNewLineAt(fullText: string, pos: number, maxPos: number) {
  return pos < maxPos && isNewLineCharCode(fullText.charCodeAt(pos));
}

function hasAnyNewLine(text: string) {
  return hasAnyNewLineInRange(text, 0, text.length);
}

function hasAnyNewLineInRange(text: string, start: number, end: number) {
  for (let i = start; i < end; i++) {
    if (isNewLineCharCode(text.charCodeAt(i)))
      return true;
  }
  return false;
}

function isOnlyJsxWhitespace(text: string) {
  return isOnlyJsxWhitespaceInRange(text, 0, text.length);
}

function isOnlyJsxWhitespaceInRange(text: string, start: number, end: number) {
  for (let i = start; i < end; i++) {
    if (!isJsxWhitespace(text.charCodeAt(i)))
      return false;
  }
  return true;
}

function isNewLineCharCode(charCode: number) {
  return charCode === CharCodes.NEWLINE
    || charCode === CharCodes.CARRIAGE_RETURN
    || charCode === LINE_SEPARATOR
    || charCode === PARAGRAPH_SEPARATOR;
}

function isHorizontalSpace(charCode: number) {
  return charCode === CharCodes.SPACE || charCode === CharCodes.TAB;
}

function isJsxWhitespace(charCode: number) {
  return isHorizontalSpace(charCode) || isNewLineCharCode(charCode);
}
