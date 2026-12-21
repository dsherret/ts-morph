import { ArrayUtils, errors, StringUtils, SyntaxKind, ts } from "@ts-morph/common";
import {
  endsWithSingleLineComment,
  getNodesToReturn,
  getPreviousMatchingPos,
  insertIntoParentTextRange,
  removeChildren,
  replaceNodePreservingChild,
  verifyAndGetIndex,
  verifyAndGetRemovalIndex,
} from "../../../../manipulation";
import { WriterFunction } from "../../../../types";
import { CharCodes, printTextFromStringOrWriter } from "../../../../utils";
import { Node } from "../../common";
import { hasLineBreakInRange, hasNewLineInRange } from "../../general/helpers/whitespaceHelpers";
import { IntersectionTypeNode } from "../IntersectionTypeNode";
import { TypeNode } from "../TypeNode";
import { UnionTypeNode } from "../UnionTypeNode";
import { getLineIndentation, hasNonWhitespaceOnSameLineAfter, isLineBreakCharCode, needsTokenSeparation } from "./typeNodeHelpers";

export function insertIntoUnionOrIntersectionType(
  node: UnionTypeNode | IntersectionTypeNode,
  index: number,
  textsOrWriterFunction: ReadonlyArray<string | WriterFunction> | WriterFunction,
  options: { useNewLines?: boolean },
  separatorKind: SyntaxKind.BarToken | SyntaxKind.AmpersandToken,
  separatorText: "|" | "&",
): TypeNode[] {
  if (!(textsOrWriterFunction instanceof Function) && ArrayUtils.isNullOrEmpty(textsOrWriterFunction))
    return [];

  const typeNodes = node.getTypeNodes();
  index = verifyAndGetIndex(index, typeNodes.length);

  const syntaxList = node.getFirstChildByKindOrThrow(SyntaxKind.SyntaxList);
  const isIntersection = separatorKind === SyntaxKind.AmpersandToken;
  const useNewLines = getUseNewLines(syntaxList, typeNodes, separatorKind, options);
  const hasLeadingSeparator = syntaxList.getFirstChild()?.getKind() === separatorKind;
  const isTrailingSeparator = useNewLines && !hasLeadingSeparator
    && isTrailingSeparatorStyle(syntaxList, typeNodes, separatorKind);
  const newLine = node._context.manipulationSettings.getNewLineKindAsString();
  const lineIndent = getMultiLineIndent(node, syntaxList, typeNodes, separatorKind, isTrailingSeparator);

  const printedItems = printTypeItems(node, textsOrWriterFunction, isIntersection, useNewLines ? lineIndent : getLineIndentation(node));
  if (printedItems.length === 0)
    return [];

  const { insertPos, newText, replacingLength } = getInsertionEdit({
    node,
    syntaxList,
    typeNodes,
    index,
    printedItems,
    separatorKind,
    separatorText,
    hasLeadingSeparator,
    useNewLines,
    isTrailingSeparator,
    newLine,
    lineIndent,
  });

  insertIntoParentTextRange({
    parent: syntaxList,
    insertPos,
    newText,
    replacing: replacingLength ? { textLength: replacingLength } : undefined,
  });

  return getNodesToReturn(typeNodes, node.getTypeNodes(), index, false);
}

export function removeFromUnionOrIntersectionType(
  node: UnionTypeNode | IntersectionTypeNode,
  typeNodeOrIndex: TypeNode | number,
  separatorKind: SyntaxKind.BarToken | SyntaxKind.AmpersandToken,
  kindDescription: "a union" | "an intersection",
): TypeNode {
  const compilerTypes = node.compilerNode.types;
  if (compilerTypes.length <= 1)
    throw new errors.InvalidOperationError(`Cannot remove the only type node in ${kindDescription} type.`);

  let removeIndex: number;
  let typeNodeToRemove: TypeNode;
  if (typeof typeNodeOrIndex === "number") {
    removeIndex = verifyAndGetRemovalIndex(typeNodeOrIndex, compilerTypes.length);
    typeNodeToRemove = node._getNodeFromCompilerNode(compilerTypes[removeIndex]);
  } else {
    removeIndex = typeNodeOrIndex.wasForgotten() ? -1 : compilerTypes.indexOf(typeNodeOrIndex.compilerNode);
    if (removeIndex === -1)
      throw new errors.InvalidOperationError(`The specified type node is not part of this ${kindDescription === "a union" ? "union" : "intersection"} type.`);
    typeNodeToRemove = typeNodeOrIndex;
  }

  if (compilerTypes.length === 2) {
    const remaining = node._getNodeFromCompilerNode(compilerTypes[removeIndex === 0 ? 1 : 0]);
    return collapseToRemainingType(node, remaining, separatorKind);
  }

  const syntaxList = node.getFirstChildByKindOrThrow(SyntaxKind.SyntaxList);
  const hasLeadingSeparator = syntaxList.getFirstChild()?.getKind() === separatorKind;

  if (removeIndex === 0) {
    const children = hasLeadingSeparator
      ? [typeNodeToRemove.getPreviousSiblingIfKindOrThrow(separatorKind), typeNodeToRemove]
      : [typeNodeToRemove, typeNodeToRemove.getNextSiblingIfKindOrThrow(separatorKind)];
    removeChildren({
      children,
      removeFollowingSpaces: true,
      removeFollowingNewLines: true,
    });
  } else {
    const prevSep = typeNodeToRemove.getPreviousSiblingIfKindOrThrow(separatorKind);
    const fullText = node._sourceFile.getFullText();
    const removalStartBeforeWs = getPreviousMatchingPos(
      fullText,
      prevSep.getNonWhitespaceStart(),
      charCode =>
        charCode !== CharCodes.SPACE
        && charCode !== CharCodes.TAB
        && charCode !== CharCodes.NEWLINE
        && charCode !== CharCodes.CARRIAGE_RETURN,
    );
    const precedingLineStart = getLineStartPos(fullText, removalStartBeforeWs);
    const precedingLineEndsWithLineComment = endsWithSingleLineComment(fullText.substring(precedingLineStart, removalStartBeforeWs));
    // keep a newline when a preceding `//` comment would otherwise swallow trailing tokens such as `;` or `)`
    const needsPreservedNewLine = precedingLineEndsWithLineComment
      && hasNonWhitespaceOnSameLineAfter(fullText, typeNodeToRemove.getEnd());

    removeChildren({
      children: [prevSep, typeNodeToRemove],
      removePrecedingSpaces: true,
      removePrecedingNewLines: true,
      replaceTrivia: needsPreservedNewLine
        ? node._context.manipulationSettings.getNewLineKindAsString() + getLineIndentation(node.getParentOrThrow())
        : "",
    });
  }

  return node;
}

function collapseToRemainingType(
  node: UnionTypeNode | IntersectionTypeNode,
  remaining: TypeNode,
  separatorKind: SyntaxKind.BarToken | SyntaxKind.AmpersandToken,
): TypeNode {
  const fullText = node._sourceFile.getFullText();
  const start = node.getStart();
  const end = node.getEnd();

  const prevSeparator = remaining.getPreviousSiblingIfKind(separatorKind);
  let remainingStart = remaining.getStart();
  if (prevSeparator != null) {
    const commentAfterSep = getFirstCommentBetween(fullText, prevSeparator.getEnd(), remainingStart);
    if (commentAfterSep != null)
      remainingStart = commentAfterSep.pos;
  }

  let newText = fullText.substring(remainingStart, remaining.getEnd());
  // prevent token merging when a leading `|`/`&` directly followed a keyword or identifier (ex. `extends| A | B`)
  if (needsTokenSeparation(fullText, start, newText, 0))
    newText = " " + newText;

  return replaceNodePreservingChild({
    node,
    childToPreserve: remaining,
    start,
    end,
    newText,
  }) as TypeNode;
}

function printTypeItems(
  node: UnionTypeNode | IntersectionTypeNode,
  textsOrWriterFunction: ReadonlyArray<string | WriterFunction> | WriterFunction,
  isIntersection: boolean,
  queuedIndent: string,
): string[] {
  if (textsOrWriterFunction instanceof Function) {
    const writer = node._getWriter();
    writer.queueIndentationLevel(queuedIndent);
    printTextFromStringOrWriter(writer, textsOrWriterFunction);
    const text = writer.toString();
    return StringUtils.isNullOrWhitespace(text) ? [] : [text];
  }

  const result = new Array<string>(textsOrWriterFunction.length);
  for (let i = 0; i < textsOrWriterFunction.length; i++) {
    const item = textsOrWriterFunction[i];
    let text: string;
    if (typeof item === "string" && !item.includes("\n"))
      text = item;
    else {
      const writer = node._getWriter();
      writer.queueIndentationLevel(queuedIndent);
      printTextFromStringOrWriter(writer, item);
      text = writer.toString();
    }
    if (StringUtils.isNullOrWhitespace(text))
      throw new errors.InvalidOperationError("Cannot insert an empty or whitespace type node.");
    result[i] = parenthesizeIfNeeded(text, isIntersection);
  }
  return result;
}

function parenthesizeIfNeeded(text: string, isIntersection: boolean) {
  if (!mightNeedParentheses(text))
    return text;

  const prefix = "type _ = ";
  const sourceFile = ts.createSourceFile("", `${prefix}${text}\n;`, ts.ScriptTarget.Latest, false);
  const statement = sourceFile.statements[0];
  if (statement == null || !ts.isTypeAliasDeclaration(statement))
    return text;

  const typeNode = statement.type;
  const start = typeNode.getStart(sourceFile) - prefix.length;
  const end = typeNode.end - prefix.length;
  const firstChar = start >= 0 && start < text.length ? text[start] : "";
  const hasLeadingSep = (ts.isUnionTypeNode(typeNode) && firstChar === "|")
    || (ts.isIntersectionTypeNode(typeNode) && firstChar === "&");
  const needsParens = ts.isFunctionTypeNode(typeNode)
    || ts.isConstructorTypeNode(typeNode)
    || ts.isConditionalTypeNode(typeNode)
    || (ts.isInferTypeNode(typeNode) && typeNode.typeParameter.constraint != null)
    || (isIntersection && ts.isUnionTypeNode(typeNode))
    || hasLeadingSep;
  if (!needsParens)
    return text;

  if (start < 0 || end > text.length || start >= end)
    return `(${text})`;

  return `${text.slice(0, start)}(${text.slice(start, end)})${text.slice(end)}`;
}

function getInsertionEdit(opts: {
  node: UnionTypeNode | IntersectionTypeNode;
  syntaxList: Node;
  typeNodes: TypeNode[];
  index: number;
  printedItems: string[];
  separatorKind: SyntaxKind.BarToken | SyntaxKind.AmpersandToken;
  separatorText: "|" | "&";
  hasLeadingSeparator: boolean;
  useNewLines: boolean;
  isTrailingSeparator: boolean;
  newLine: string;
  lineIndent: string;
}): { insertPos: number; newText: string; replacingLength?: number } {
  const {
    node,
    syntaxList,
    typeNodes,
    index,
    printedItems,
    separatorKind,
    separatorText,
    hasLeadingSeparator,
    useNewLines,
    isTrailingSeparator,
    newLine,
    lineIndent,
  } = opts;
  const fullText = node._sourceFile.getFullText();

  if (useNewLines) {
    if (isTrailingSeparator) {
      const joined = joinTrailingSeparatorItems(printedItems, separatorText, newLine, lineIndent);
      if (index === 0) {
        const trailingSep = endsWithSingleLineComment(joined) ? `${newLine}${lineIndent}${separatorText} ` : ` ${separatorText}${newLine}${lineIndent}`;
        return {
          insertPos: typeNodes[0].getStart(),
          newText: `${joined}${trailingSep}`,
        };
      }

      const prevNode = typeNodes[index - 1];
      if (index < typeNodes.length) {
        const prevSep = prevNode.getNextSiblingIfKindOrThrow(separatorKind);
        const insertPos = getEndAfterSameLineTrailingComments(prevSep);
        const trailingSep = endsWithSingleLineComment(joined) ? `${newLine}${lineIndent}${separatorText}` : ` ${separatorText}`;
        return {
          insertPos,
          newText: `${newLine}${lineIndent}${joined}${trailingSep}`,
        };
      }

      const lastSameLineComment = getLastSameLineTrailingComment(prevNode);
      let insertPos: number;
      let replacingLength = 0;
      let newText: string;
      if (lastSameLineComment?.kind === SyntaxKind.SingleLineCommentTrivia) {
        insertPos = prevNode.getEnd();
        replacingLength = lastSameLineComment.end - insertPos;
        const commentText = fullText.substring(insertPos, lastSameLineComment.end);
        newText = ` ${separatorText}${commentText}${newLine}${lineIndent}${joined}`;
      } else {
        insertPos = lastSameLineComment?.end ?? prevNode.getEnd();
        newText = ` ${separatorText}${newLine}${lineIndent}${joined}`;
      }
      if (endsWithSingleLineComment(newText) && hasNonWhitespaceOnSameLineAfter(fullText, insertPos + replacingLength))
        newText += newLine + getLineIndentation(node.getParentOrThrow());
      return { insertPos, newText, replacingLength };
    }

    if (index === 0) {
      if (hasLeadingSeparator) {
        const leadingSep = syntaxList.getFirstChildOrThrow();
        let newText = "";
        for (let i = 0; i < printedItems.length; i++)
          newText += `${separatorText} ${printedItems[i]}${newLine}${lineIndent}`;
        return {
          insertPos: leadingSep.getStart(),
          newText,
        };
      }

      const nextNode = typeNodes[0];
      let body = printedItems[0];
      for (let i = 1; i < printedItems.length; i++)
        body += `${newLine}${lineIndent}${separatorText} ${printedItems[i]}`;
      return {
        insertPos: nextNode.getStart(),
        newText: `${body}${newLine}${lineIndent}${separatorText} `,
      };
    }

    const prevNode = typeNodes[index - 1];
    const insertPos = getEndAfterSameLineTrailingComments(prevNode);
    let newText = "";
    for (let i = 0; i < printedItems.length; i++)
      newText += `${newLine}${lineIndent}${separatorText} ${printedItems[i]}`;
    if (endsWithSingleLineComment(newText) && hasNonWhitespaceOnSameLineAfter(fullText, insertPos))
      newText += newLine + getLineIndentation(node.getParentOrThrow());
    return { insertPos, newText };
  }

  const joined = joinSingleLineItems(printedItems, separatorText, newLine, lineIndent);
  if (index === 0) {
    const nextNode = typeNodes[0];
    if (hasLeadingSeparator) {
      const leadingSep = syntaxList.getFirstChildOrThrow();
      const hasCommentBeforeFirst = getFirstCommentBetween(fullText, leadingSep.getEnd(), nextNode.getStart()) != null;
      if (hasCommentBeforeFirst) {
        const suffix = endsWithSingleLineComment(joined) ? `${newLine}${lineIndent}${separatorText}` : ` ${separatorText}`;
        return {
          insertPos: leadingSep.getEnd(),
          newText: ` ${joined}${suffix}`,
        };
      }
    }

    const suffix = endsWithSingleLineComment(joined) ? `${newLine}${lineIndent}${separatorText} ` : ` ${separatorText} `;
    return {
      insertPos: nextNode.getStart(),
      newText: `${joined}${suffix}`,
    };
  }

  const prevNode = typeNodes[index - 1];
  const lastTrailingComment = getLastSameLineTrailingComment(prevNode);
  const insertPos = lastTrailingComment?.end ?? prevNode.getEnd();

  let prefix = ` ${separatorText} `;
  if (lastTrailingComment?.kind === SyntaxKind.SingleLineCommentTrivia)
    prefix = `${newLine}${lineIndent}${separatorText} `;

  let newText = `${prefix}${joined}`;
  if (endsWithSingleLineComment(newText) && hasNonWhitespaceOnSameLineAfter(fullText, insertPos))
    newText += newLine + getLineIndentation(node.getParentOrThrow());

  return { insertPos, newText };
}

function joinTrailingSeparatorItems(items: string[], separatorText: "|" | "&", newLine: string, lineIndent: string) {
  let result = items[0];
  for (let i = 1; i < items.length; i++) {
    if (endsWithSingleLineComment(result))
      result += `${newLine}${lineIndent}${separatorText} ${items[i]}`;
    else
      result += ` ${separatorText}${newLine}${lineIndent}${items[i]}`;
  }
  return result;
}

function joinSingleLineItems(items: string[], separatorText: "|" | "&", newLine: string, lineIndent: string) {
  let result = items[0];
  for (let i = 1; i < items.length; i++) {
    if (endsWithSingleLineComment(result))
      result += `${newLine}${lineIndent}${separatorText} ${items[i]}`;
    else
      result += ` ${separatorText} ${items[i]}`;
  }
  return result;
}

function getUseNewLines(
  syntaxList: Node,
  typeNodes: TypeNode[],
  separatorKind: SyntaxKind.BarToken | SyntaxKind.AmpersandToken,
  options: { useNewLines?: boolean },
) {
  if (options.useNewLines != null)
    return options.useNewLines;

  if (typeNodes.length <= 1) {
    const firstChild = syntaxList.getFirstChild();
    return firstChild != null && firstChild.getKind() === separatorKind && firstChild.isFirstNodeOnLine();
  }

  const fullText = syntaxList._sourceFile.getFullText();
  for (let i = 1; i < typeNodes.length; i++) {
    if (!hasNewLineInRange(fullText, typeNodes[i - 1].getEnd(), typeNodes[i].getStart()))
      return false;
  }
  return true;
}

function isTrailingSeparatorStyle(
  syntaxList: Node,
  typeNodes: TypeNode[],
  separatorKind: SyntaxKind.BarToken | SyntaxKind.AmpersandToken,
) {
  if (typeNodes.length < 2)
    return false;

  const compilerSourceFile = syntaxList._sourceFile.compilerNode;
  const fullText = compilerSourceFile.text;
  const children = syntaxList._getCompilerChildren();
  let childIdx = 0;

  for (let i = 1; i < typeNodes.length; i++) {
    const targetCompilerNode = typeNodes[i].compilerNode;
    while (childIdx < children.length && children[childIdx] !== targetCompilerNode)
      childIdx++;
    if (childIdx <= 0 || childIdx >= children.length)
      return false;
    const sep = children[childIdx - 1];
    if (sep.kind !== separatorKind)
      return false;
    const sepStart = sep.getStart(compilerSourceFile);
    if (!hasNewLineInRange(fullText, typeNodes[i - 1].getEnd(), sepStart) && hasNewLineInRange(fullText, sepStart, typeNodes[i].getStart()))
      return true;
  }
  return false;
}

function getMultiLineIndent(
  node: UnionTypeNode | IntersectionTypeNode,
  syntaxList: Node,
  typeNodes: TypeNode[],
  separatorKind: SyntaxKind.BarToken | SyntaxKind.AmpersandToken,
  isTrailingSeparator: boolean,
) {
  if (isTrailingSeparator && typeNodes.length >= 2)
    return getLineIndentation(typeNodes[1]);

  const compilerSourceFile = syntaxList._sourceFile.compilerNode;
  const fullText = compilerSourceFile.text;
  const children = syntaxList._getCompilerChildren();
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (child.kind !== separatorKind)
      continue;
    const start = child.getStart(compilerSourceFile);
    const lineStart = getLineStartBeforeHorizontalSpaces(fullText, start);
    if (lineStart !== -1)
      return fullText.substring(lineStart, start);
  }

  return getLineIndentation(node) + node._context.manipulationSettings.getIndentationText();
}

// returns the start of the line when only horizontal whitespace precedes pos (matching Node#isFirstNodeOnLine), or -1 otherwise
function getLineStartBeforeHorizontalSpaces(fullText: string, pos: number): number {
  let i = pos - 1;
  while (i >= 0) {
    const charCode = fullText.charCodeAt(i);
    if (charCode === CharCodes.SPACE || charCode === CharCodes.TAB) {
      i--;
      continue;
    }
    if (charCode === CharCodes.NEWLINE || charCode === CharCodes.CARRIAGE_RETURN)
      return i + 1;
    return -1;
  }
  return 0;
}

function getLineStartPos(fullText: string, pos: number) {
  return getPreviousMatchingPos(fullText, pos, isLineBreakCharCode);
}

function getLastSameLineTrailingComment(node: Node): ts.CommentRange | undefined {
  const fullText = node._sourceFile.getFullText();
  const nodeEnd = node.getEnd();
  const trailingComments = ts.getTrailingCommentRanges(fullText, nodeEnd);
  if (trailingComments == null)
    return undefined;
  let lastComment: ts.CommentRange | undefined;
  for (let i = 0; i < trailingComments.length; i++) {
    const comment = trailingComments[i];
    if (hasLineBreakInRange(fullText, nodeEnd, comment.pos))
      break;
    lastComment = comment;
  }
  return lastComment;
}

function getEndAfterSameLineTrailingComments(node: Node) {
  return getLastSameLineTrailingComment(node)?.end ?? node.getEnd();
}

function getFirstCommentBetween(fullText: string, start: number, end: number) {
  const trailing = ts.getTrailingCommentRanges(fullText, start)?.find(c => c.pos < end);
  if (trailing != null)
    return trailing;
  return ts.getLeadingCommentRanges(fullText, start)?.find(c => c.pos < end);
}

function mightNeedParentheses(text: string) {
  return text.includes("=>")
    || text.includes("?")
    || text.includes("|")
    || text.includes("&")
    || text.includes("infer")
    || text.includes("\\");
}
