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
import { IntersectionTypeNode } from "../IntersectionTypeNode";
import { TypeNode } from "../TypeNode";
import { UnionTypeNode } from "../UnionTypeNode";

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
    && isTrailingSeparatorStyle(typeNodes, separatorKind);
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
  const typeNodes = node.getTypeNodes();
  if (typeNodes.length <= 1)
    throw new errors.InvalidOperationError(`Cannot remove the only type node in ${kindDescription} type.`);

  let typeNodeToRemove: TypeNode;
  if (typeof typeNodeOrIndex === "number")
    typeNodeToRemove = typeNodes[verifyAndGetRemovalIndex(typeNodeOrIndex, typeNodes.length)];
  else {
    if (typeNodeOrIndex.wasForgotten() || !typeNodes.includes(typeNodeOrIndex))
      throw new errors.InvalidOperationError(`The specified type node is not part of this ${kindDescription === "a union" ? "union" : "intersection"} type.`);
    typeNodeToRemove = typeNodeOrIndex;
  }

  if (typeNodes.length === 2)
    return collapseToRemainingType(node, typeNodes, typeNodeToRemove, separatorKind);

  const syntaxList = node.getFirstChildByKindOrThrow(SyntaxKind.SyntaxList);
  const hasLeadingSeparator = syntaxList.getFirstChild()?.getKind() === separatorKind;
  const removeIndex = typeNodes.indexOf(typeNodeToRemove);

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
  typeNodes: TypeNode[],
  typeNodeToRemove: TypeNode,
  separatorKind: SyntaxKind.BarToken | SyntaxKind.AmpersandToken,
): TypeNode {
  const remaining = typeNodes[0] === typeNodeToRemove ? typeNodes[1] : typeNodes[0];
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
  if (start > 0 && isIdentifierChar(fullText[start - 1]) && newText.length > 0 && isIdentifierChar(newText[0]))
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

  return textsOrWriterFunction.map(item => {
    const writer = node._getWriter();
    writer.queueIndentationLevel(queuedIndent);
    printTextFromStringOrWriter(writer, item);
    const text = writer.toString();
    if (StringUtils.isNullOrWhitespace(text))
      throw new errors.InvalidOperationError("Cannot insert an empty or whitespace type node.");
    return parenthesizeIfNeeded(text, isIntersection);
  });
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
      if (lastSameLineComment?.getKind() === SyntaxKind.SingleLineCommentTrivia) {
        insertPos = prevNode.getEnd();
        replacingLength = lastSameLineComment.getEnd() - insertPos;
        const commentText = fullText.substring(insertPos, lastSameLineComment.getEnd());
        newText = ` ${separatorText}${commentText}${newLine}${lineIndent}${joined}`;
      } else {
        insertPos = lastSameLineComment?.getEnd() ?? prevNode.getEnd();
        newText = ` ${separatorText}${newLine}${lineIndent}${joined}`;
      }
      if (endsWithSingleLineComment(newText) && hasNonWhitespaceOnSameLineAfter(fullText, insertPos + replacingLength))
        newText += newLine + getLineIndentation(node.getParentOrThrow());
      return { insertPos, newText, replacingLength };
    }

    if (index === 0) {
      if (hasLeadingSeparator) {
        const leadingSep = syntaxList.getFirstChildOrThrow();
        return {
          insertPos: leadingSep.getStart(),
          newText: printedItems.map(item => `${separatorText} ${item}${newLine}${lineIndent}`).join(""),
        };
      }

      const nextNode = typeNodes[0];
      const body = printedItems[0] + printedItems.slice(1).map(item => `${newLine}${lineIndent}${separatorText} ${item}`).join("");
      return {
        insertPos: nextNode.getStart(),
        newText: `${body}${newLine}${lineIndent}${separatorText} `,
      };
    }

    const prevNode = typeNodes[index - 1];
    const insertPos = getEndAfterSameLineTrailingComments(prevNode);
    let newText = printedItems.map(item => `${newLine}${lineIndent}${separatorText} ${item}`).join("");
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
  const insertPos = lastTrailingComment?.getEnd() ?? prevNode.getEnd();

  let prefix = ` ${separatorText} `;
  if (lastTrailingComment?.getKind() === SyntaxKind.SingleLineCommentTrivia)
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

  for (let i = 1; i < typeNodes.length; i++) {
    if (typeNodes[i - 1].getEndLineNumber() >= typeNodes[i].getStartLineNumber())
      return false;
  }
  return true;
}

function isTrailingSeparatorStyle(
  typeNodes: TypeNode[],
  separatorKind: SyntaxKind.BarToken | SyntaxKind.AmpersandToken,
) {
  if (typeNodes.length < 2)
    return false;

  for (let i = 1; i < typeNodes.length; i++) {
    const sep = typeNodes[i].getPreviousSiblingIfKind(separatorKind);
    if (sep == null)
      return false;
    if (sep.getStartLineNumber() === typeNodes[i - 1].getEndLineNumber() && sep.getStartLineNumber() < typeNodes[i].getStartLineNumber())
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

  for (const child of syntaxList.getChildren()) {
    if (child.getKind() === separatorKind && child.isFirstNodeOnLine())
      return getLineIndentation(child);
  }

  return getLineIndentation(node) + node._context.manipulationSettings.getIndentationText();
}

function getLineIndentation(node: Node) {
  const fullText = node._sourceFile.getFullText();
  const lineStart = node.getStartLinePos();
  let pos = lineStart;
  while (pos < fullText.length) {
    const charCode = fullText.charCodeAt(pos);
    if (charCode !== CharCodes.SPACE && charCode !== CharCodes.TAB)
      break;
    pos++;
  }
  return fullText.substring(lineStart, pos);
}

function getLineStartPos(fullText: string, pos: number) {
  return getPreviousMatchingPos(fullText, pos, charCode => charCode === CharCodes.NEWLINE || charCode === CharCodes.CARRIAGE_RETURN);
}

function getLastSameLineTrailingComment(node: Node) {
  const endLine = node.getEndLineNumber();
  const trailingComments = node.getTrailingCommentRanges();
  let lastComment: typeof trailingComments[number] | undefined;
  for (const comment of trailingComments) {
    if (node._sourceFile.getLineAndColumnAtPos(comment.getPos()).line === endLine)
      lastComment = comment;
  }
  return lastComment;
}

function getEndAfterSameLineTrailingComments(node: Node) {
  return getLastSameLineTrailingComment(node)?.getEnd() ?? node.getEnd();
}

function hasNonWhitespaceOnSameLineAfter(fullText: string, pos: number) {
  for (let i = pos; i < fullText.length; i++) {
    const charCode = fullText.charCodeAt(i);
    if (charCode === CharCodes.NEWLINE || charCode === CharCodes.CARRIAGE_RETURN)
      return false;
    if (charCode !== CharCodes.SPACE && charCode !== CharCodes.TAB)
      return true;
  }
  return false;
}

function getFirstCommentBetween(fullText: string, start: number, end: number) {
  const trailing = ts.getTrailingCommentRanges(fullText, start)?.find(c => c.pos < end);
  if (trailing != null)
    return trailing;
  return ts.getLeadingCommentRanges(fullText, start)?.find(c => c.pos < end);
}

function isIdentifierChar(char: string) {
  return /[\p{ID_Continue}$]/u.test(char);
}

function mightNeedParentheses(text: string) {
  return text.includes("=>")
    || text.includes("?")
    || text.includes("|")
    || text.includes("&")
    || text.includes("infer")
    || text.includes("\\");
}
