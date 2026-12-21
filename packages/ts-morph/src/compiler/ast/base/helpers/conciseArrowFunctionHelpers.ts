import { errors, SyntaxKind, ts } from "@ts-morph/common";
import { getNodesToReturn, getRangeWithoutCommentsFromArray, insertIntoParentTextRange, verifyAndGetIndex } from "../../../../manipulation";
import type { StatementStructures } from "../../../../structures";
import type { WriterFunction } from "../../../../types";
import { CharCodes, isNodeAmbientOrInAmbientContext } from "../../../../utils";
import { Node } from "../../common/Node";
import type { ArrowFunction } from "../../function";
import type { InsertChildrenOptions, Statement } from "../../statement";
import { ExtendedParser } from "../../utils";
import { getBodyText } from "./getBodyText";

interface ArrowFunctionBlockReplacementInfo {
  insertPos: number;
  replacingLength: number;
  leadingPrefix: string;
  blockIndentText: string;
  childIndentText: string;
  newLineKind: string;
}

/**
 * Checks if the node is an arrow function with a concise (non-block) expression body.
 * @internal
 */
export function isConciseArrowFunction(node: Node): node is ArrowFunction {
  return node.compilerNode.kind === SyntaxKind.ArrowFunction
    && (node.compilerNode as ts.ArrowFunction).body.kind !== SyntaxKind.Block;
}

/**
 * Converts a concise-body arrow function into a block body while inserting statements in a single manipulation.
 * @internal
 */
export function insertStatementsIntoConciseArrowFunction(
  arrowFunction: ArrowFunction,
  index: number,
  statements: string | WriterFunction | ReadonlyArray<string | WriterFunction | StatementStructures>,
): Statement[] {
  index = verifyAndGetIndex(index, 1);

  // writer.write("") flushes pending indentation, so skip empty string inputs before printing
  if (statements === "" || (Array.isArray(statements) && statements.every(s => s === "")))
    return [];

  const info = getArrowFunctionBlockReplacementInfo(arrowFunction);
  const writer = arrowFunction._getWriter();
  writer.setIndentationLevel(info.childIndentText);
  const statementsPrinter = arrowFunction._context.structurePrinterFactory.forStatement({
    isAmbient: isNodeAmbientOrInAmbientContext(arrowFunction),
  });
  statementsPrinter.printTexts(writer, statements);
  let insertText = writer.toString();

  if (insertText.length === 0 || insertText === info.childIndentText)
    return [];

  // match SyntaxList#insertChildText when inserting at the end of a block
  if (index === 1 && insertText.endsWith("\n"))
    insertText = insertText.replace(/\r?\n$/, "");

  const returnStatementText = getReturnStatementText(arrowFunction, info.childIndentText);
  const bodyLines = index === 0
    ? `${insertText}${info.newLineKind}${returnStatementText}`
    : `${returnStatementText}${info.newLineKind}${insertText}`;
  const newText = `${info.leadingPrefix}{${info.newLineKind}${bodyLines}${info.newLineKind}${info.blockIndentText}}`;

  replaceConciseArrowFunctionBody(arrowFunction, info, newText);

  const finalChildren = arrowFunction.getChildSyntaxListOrThrow().getChildren();
  return getNodesToReturn(1, finalChildren, index, true) as Statement[];
}

/**
 * Converts a concise-body arrow function into a block body while inserting structured children in a single manipulation.
 * @internal
 */
export function insertChildrenIntoConciseArrowFunction<TNode extends Node>(
  arrowFunction: ArrowFunction,
  opts: InsertChildrenOptions,
): TNode[] {
  if (opts.structures.length === 0)
    return [];

  const index = verifyAndGetIndex(opts.index, 1);
  const info = getArrowFunctionBlockReplacementInfo(arrowFunction);
  const writer = arrowFunction._getWriter();
  writer.setIndentationLevel(info.childIndentText);
  opts.write(writer, {
    previousMember: undefined,
    nextMember: undefined,
    isStartOfFile: true,
  });
  const insertedText = writer.toString().replace(/\r?\n$/, "");
  const returnStatementText = getReturnStatementText(arrowFunction, info.childIndentText);
  const blankLine = info.newLineKind + info.newLineKind;
  const bodyLines = index === 0
    ? `${insertedText}${blankLine}${returnStatementText}`
    : `${returnStatementText}${blankLine}${insertedText}`;
  const newText = `${info.leadingPrefix}{${info.newLineKind}${bodyLines}${info.newLineKind}${info.blockIndentText}}`;

  replaceConciseArrowFunctionBody(arrowFunction, info, newText);

  return getRangeWithoutCommentsFromArray<TNode>(
    arrowFunction.getStatementsWithComments(),
    index,
    opts.structures.length,
    opts.expectedKind,
  );
}

/**
 * Replaces a concise-body arrow function's expression body with a block containing the provided body text.
 * @internal
 */
export function setBodyTextForConciseArrowFunction(arrowFunction: ArrowFunction, textOrWriterFunction: string | WriterFunction) {
  const info = getArrowFunctionBlockReplacementInfo(arrowFunction);
  const writer = arrowFunction._getWriter();
  writer.setIndentationLevel(info.blockIndentText);
  const innerText = getBodyText(writer, textOrWriterFunction);
  const newText = `${info.leadingPrefix}{${innerText}}`;

  replaceConciseArrowFunctionBody(arrowFunction, info, newText);
}

function replaceConciseArrowFunctionBody(arrowFunction: ArrowFunction, info: ArrowFunctionBlockReplacementInfo, newText: string) {
  insertIntoParentTextRange({
    parent: arrowFunction,
    insertPos: info.insertPos,
    newText,
    replacing: {
      textLength: info.replacingLength,
    },
    customMappings: (newParent, newSourceFile) => {
      const newArrowFunction = newParent as ts.ArrowFunction;
      const bodyChildren = ts.isBlock(newArrowFunction.body)
        ? ExtendedParser.getCompilerChildren(newArrowFunction.body, newSourceFile)
        : undefined;
      const closeBrace = bodyChildren?.[bodyChildren.length - 1];
      const expectedEnd = info.insertPos + newText.length;
      // ensure inserted text did not close the block early, swallow the closing brace, or alter the body kind
      if (
        closeBrace?.kind !== SyntaxKind.CloseBraceToken
        || closeBrace.getStart(newSourceFile) !== expectedEnd - 1
        || closeBrace.end !== expectedEnd
      ) {
        throw new errors.InvalidOperationError("The inserted text changed the structure of the arrow function.");
      }
      return [];
    },
  });
}

function getArrowFunctionBlockReplacementInfo(arrowFunction: ArrowFunction): ArrowFunctionBlockReplacementInfo {
  const fullText = arrowFunction._sourceFile.getFullText();
  const equalsGreaterThan = arrowFunction.getEqualsGreaterThan();
  const body = arrowFunction.getBody();
  const eqEnd = equalsGreaterThan.getEnd();
  const bodyStart = body.getStart();
  const trivia = fullText.substring(eqEnd, bodyStart);
  const newLineKind = arrowFunction._context.manipulationSettings.getNewLineKindAsString();
  const indentUnit = arrowFunction._context.manipulationSettings.getIndentationText();

  let insertPos: number;
  let leadingPrefix: string;
  let blockIndentText: string;

  if (trivia.trim().length === 0) {
    insertPos = eqEnd;
    leadingPrefix = " ";
    blockIndentText = getLineIndentText(fullText, equalsGreaterThan.getStartLinePos());
  } else {
    const lastCommentEnd = eqEnd + trivia.trimEnd().length;
    const whitespaceAfterComment = fullText.substring(lastCommentEnd, bodyStart);
    if (whitespaceAfterComment.includes("\n") || whitespaceAfterComment.includes("\r")) {
      insertPos = body.getStartLinePos();
      blockIndentText = getLineIndentText(fullText, equalsGreaterThan.getStartLinePos());
      leadingPrefix = blockIndentText;
    } else {
      insertPos = bodyStart;
      leadingPrefix = whitespaceAfterComment.length === 0 ? " " : "";
      blockIndentText = getLineIndentText(fullText, body.getStartLinePos());
    }
  }

  return {
    insertPos,
    replacingLength: body.getEnd() - insertPos,
    leadingPrefix,
    blockIndentText,
    childIndentText: blockIndentText + indentUnit,
    newLineKind,
  };
}

function getReturnStatementText(arrowFunction: ArrowFunction, childIndentText: string) {
  const sourceFile = arrowFunction._sourceFile;
  const fullText = sourceFile.getFullText();
  const body = arrowFunction.getBody();
  const bodyStart = body.getStart();
  const bodyText = body.getText();
  const firstNewLineIndex = bodyText.indexOf("\n");

  if (firstNewLineIndex === -1)
    return `${childIndentText}return ${bodyText};`;

  const indentUnit = arrowFunction._context.manipulationSettings.getIndentationText();
  const indentSizeInSpaces = arrowFunction._context.manipulationSettings._getIndentSizeInSpaces();
  const bodyLineIndentText = getLineIndentText(fullText, body.getStartLinePos());
  const targetIndentWidth = getIndentWidth(childIndentText, indentSizeInSpaces);
  const bodyLineIndentWidth = getIndentWidth(bodyLineIndentText, indentSizeInSpaces);
  const indentDelta = Math.round((targetIndentWidth - bodyLineIndentWidth) / indentSizeInSpaces);

  const firstLine = bodyText.substring(0, firstNewLineIndex + 1);
  const remainder = bodyText.substring(firstNewLineIndex + 1);
  const remainderStartPos = bodyStart + firstNewLineIndex + 1;
  const adjustedRemainder = shiftLinesIndentation(remainder, indentDelta, {
    indentText: indentUnit,
    indentSizeInSpaces,
    // check the preceding newline so lines starting with a closing string/template delimiter stay unindented
    isInStringAtPos: pos => sourceFile.isInStringAtPos(remainderStartPos + pos - 1),
  });

  return `${childIndentText}return ${firstLine}${adjustedRemainder};`;
}

function shiftLinesIndentation(
  text: string,
  times: number,
  options: { indentText: string; indentSizeInSpaces: number; isInStringAtPos: (pos: number) => boolean },
) {
  if (times === 0)
    return text;

  const { indentText, indentSizeInSpaces, isInStringAtPos } = options;
  const addedIndent = times > 0 ? indentText.repeat(times) : undefined;
  const removeIndentSpaces = Math.abs(times * indentSizeInSpaces);
  let result = "";

  for (let i = 0; i < text.length; i++) {
    const lineStart = i;
    while (i < text.length && text.charCodeAt(i) !== CharCodes.NEWLINE)
      i++;
    const lineEnd = i === text.length ? i : i + 1;
    const line = text.substring(lineStart, lineEnd);

    if (isInStringAtPos(lineStart) || isEmptyLine(line))
      result += line;
    else if (times > 0)
      result += addedIndent + line;
    else {
      let start = lineStart;
      let removedSpaces = 0;
      while (start < lineEnd && removedSpaces < removeIndentSpaces) {
        const charCode = text.charCodeAt(start);
        if (charCode === CharCodes.SPACE)
          removedSpaces++;
        else if (charCode === CharCodes.TAB)
          removedSpaces += indentSizeInSpaces;
        else
          break;
        start++;
      }
      result += text.substring(start, lineEnd);
    }
  }

  return result;
}

function isEmptyLine(line: string) {
  return line === "\n" || line === "\r\n";
}

function getLineIndentText(fullText: string, lineStartPos: number) {
  let pos = lineStartPos;
  while (pos < fullText.length) {
    const charCode = fullText.charCodeAt(pos);
    if (charCode !== CharCodes.SPACE && charCode !== CharCodes.TAB)
      break;
    pos++;
  }
  return fullText.substring(lineStartPos, pos);
}

function getIndentWidth(text: string, indentSizeInSpaces: number) {
  let width = 0;
  for (let i = 0; i < text.length; i++) {
    const charCode = text.charCodeAt(i);
    if (charCode === CharCodes.SPACE)
      width++;
    else if (charCode === CharCodes.TAB)
      width += indentSizeInSpaces;
  }
  return width;
}
