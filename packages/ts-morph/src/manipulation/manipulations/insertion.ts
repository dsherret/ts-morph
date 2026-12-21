import { errors, StringUtils, SyntaxKind, ts } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { Node, SourceFile, SyntaxList } from "../../compiler";
import { ExtendedParser, isComment } from "../../compiler/ast/utils";
import { Structure } from "../../structures";
import { CharCodes } from "../../utils";
import {
  appendCommaToText,
  endsWithSingleLineComment,
  findCompilerChildIndex,
  getEndPosFromIndex,
  getEndPosFromNextChild,
  getFastChildIndentationText,
  getFastIndentationText,
  getInsertPosFromCompilerChildren,
  getInsertPosFromIndex,
  getNodesToReturn,
  getRangeWithoutCommentsFromArray,
  getWriterWithFastChildIndentation,
  hasPotentialTrailingComment,
  isOnlyTrivia,
  verifyAndGetIndex,
} from "../helpers";
import { NodeHandlerFactory } from "../nodeHandlers";
import { InsertionTextManipulator } from "../textManipulators";
import { doManipulation } from "./doManipulation";

const nodeHandlerFactory = new NodeHandlerFactory();

export interface InsertIntoParentTextRangeOptions {
  insertPos: number;
  newText: string;
  parent: Node;
  replacing?: {
    textLength: number;
    nodes?: Node[];
  };
  customMappings?: (newParentNode: ts.Node, newSourceFile: ts.SourceFile) => { currentNode: Node; newNode: ts.Node }[];
  recurseAncestors?: ReadonlySet<ts.Node>;
}

/**
 * Inserts a text range into a parent.
 */
export function insertIntoParentTextRange(opts: InsertIntoParentTextRangeOptions) {
  const { insertPos, newText, parent } = opts;

  doManipulation(
    parent._sourceFile,
    new InsertionTextManipulator({
      insertPos,
      newText,
      replacingLength: opts.replacing?.textLength,
    }),
    nodeHandlerFactory.getForParentRange({
      parent,
      start: insertPos,
      end: insertPos + newText.length,
      replacingLength: opts.replacing?.textLength,
      replacingNodes: opts.replacing?.nodes,
      customMappings: opts.customMappings,
      recurseAncestors: opts.recurseAncestors,
    }),
  );
}

export interface InsertIntoCaseBlockOptions {
  parent: Node;
  insertIndex: number;
  insertPos: number;
  newText: string;
  replacingLength: number;
}

/**
 * Inserts clause text into a CaseBlock's child SyntaxList at a positive index,
 * reconciling trailing CommentStatement boundary changes on the preceding clause.
 */
export function insertIntoCaseBlock(opts: InsertIntoCaseBlockOptions) {
  const { parent, insertIndex, insertPos, newText, replacingLength } = opts;

  doManipulation(
    parent._sourceFile,
    new InsertionTextManipulator({
      insertPos,
      newText,
      replacingLength,
    }),
    nodeHandlerFactory.getForCaseBlockClauseInsertion(parent, {
      insertIndex,
      insertPos,
    }),
  );
}

export interface InsertIntoTextRangeOptions {
  sourceFile: SourceFile;
  insertPos: number;
  newText: string;
}

/**
 * Inserts a text range into a source file.
 */
export function insertIntoTextRange(opts: InsertIntoTextRangeOptions) {
  const { insertPos, newText, sourceFile } = opts;

  doManipulation(
    sourceFile,
    new InsertionTextManipulator({
      insertPos,
      newText,
    }),
    nodeHandlerFactory.getForRange({
      sourceFile,
      start: insertPos,
      end: insertPos + newText.length,
    }),
  );
}

export interface InsertIntoCommaSeparatedNodesOptions {
  currentNodes: Node[];
  insertIndex: number;
  newText: string;
  parent: Node;
  useTrailingCommas: boolean;
  useNewLines?: boolean;
  surroundWithSpaces?: boolean;
}

export function insertIntoCommaSeparatedNodes(opts: InsertIntoCommaSeparatedNodesOptions) {
  // todo: this function could use a bit of clean up
  const { currentNodes, insertIndex, parent } = opts;
  const compilerSourceFile = parent._sourceFile.compilerNode;
  const fullText = compilerSourceFile.text;
  const previousNode = currentNodes[insertIndex - 1] as Node | undefined;
  let previousNonCommentIndex = -1;
  for (let i = insertIndex - 1; i >= 0; i--) {
    if (!Node.isCommentNode(currentNodes[i])) {
      previousNonCommentIndex = i;
      break;
    }
  }
  const previousNonCommentNode = previousNonCommentIndex === -1 ? undefined : currentNodes[previousNonCommentIndex];
  const isNewTextOnlyTrivia = isOnlyTrivia(opts.newText);
  let parentChildren: readonly ts.Node[] | undefined;
  let previousNonCommentCompilerIndex: number | undefined;
  let hasCommaAfterPreviousComment = false;
  if (previousNode != null && previousNonCommentNode != null && previousNode !== previousNonCommentNode) {
    parentChildren = parent._getCompilerChildren();
    previousNonCommentCompilerIndex = findCompilerChildIndex(parentChildren, previousNonCommentNode.compilerNode);
    const comma = getCommaAfterCompilerIndex(parentChildren, previousNonCommentCompilerIndex);
    // a comma after the comment can't be kept in place, so that uncommon case is rewritten below
    if (comma == null || comma.getStart(compilerSourceFile) < previousNode.getEnd()) {
      insertAfterCommentNode(opts, previousNode, previousNonCommentNode, previousNonCommentIndex, comma != null, isNewTextOnlyTrivia);
      return;
    }
    hasCommaAfterPreviousComment = true;
  }

  const nextNode = currentNodes[insertIndex] as Node | undefined;
  const nextNonCommentNode = getNextNonCommentNode(currentNodes, insertIndex);
  const newLine = parent._context.manipulationSettings.getNewLineKindAsString();
  const separator = opts.useNewLines ? newLine : " ";
  // a trailing line comment would swallow following syntax, and an existing following comment node
  // must stay on its own line so CommentNodeParser still recognizes it
  const needsTrailingNewLine = !opts.useNewLines
    && (endsWithSingleLineComment(opts.newText) || (nextNode != null && Node.isCommentNode(nextNode)));
  const parentOwner = parent.getParent();
  const parentNextSibling = getCompilerNextSibling(parent, parentOwner);
  let cachedParentIndentationText: string | undefined;
  let cachedParentChildIndentationText: string | undefined;
  const isContained = parentNextSibling != null && (
    parentNextSibling.kind === SyntaxKind.CloseBraceToken || parentNextSibling.kind === SyntaxKind.CloseBracketToken
  );
  let { newText } = opts;
  let trailingCommentsEnd = previousNode?.getEnd() ?? 0;
  let endsWithLineComment = false;

  if (previousNode != null) {
    prependCommaAndSeparator();

    if (nextNonCommentNode != null || opts.useTrailingCommas)
      appendCommaAndSeparator();
    else if (opts.useNewLines || opts.surroundWithSpaces || needsTrailingNewLine)
      appendSeparator();
    else
      appendIndentation();

    const nextStart = nextNode == null ? (isContained ? parentNextSibling!.getStart(compilerSourceFile, true) : parent.getEnd()) : nextNode.getStart(true);
    const nextEndStart = Math.max(nextStart, trailingCommentsEnd);
    // keep any comments between the copied text and the next node, except
    // after a comment node where this range may hold the separating comma
    const keepsFollowingText = (previousNonCommentNode == null || previousNonCommentNode === previousNode)
      && hasNonWhitespaceInRange(fullText, trailingCommentsEnd, nextEndStart);
    if (keepsFollowingText && (!needsTrailingNewLine || startsWithNewLineInRange(fullText, trailingCommentsEnd, nextEndStart)))
      newText = newText.trimEnd();
    const insertPos = (previousNonCommentNode || previousNode).getEnd();
    const insertOpts: InsertIntoParentTextRangeOptions = {
      insertPos,
      newText,
      parent,
      replacing: { textLength: (keepsFollowingText ? trailingCommentsEnd : nextEndStart) - insertPos },
    };
    if (previousNonCommentNode == null || previousNonCommentIndex + 1 >= insertIndex)
      insertIntoParentTextRange(insertOpts);
    else
      insertKeepingCommentNodes(insertOpts, currentNodes.slice(previousNonCommentIndex + 1, insertIndex));
  } else if (nextNode != null) {
    if (opts.useNewLines || opts.surroundWithSpaces)
      prependSeparator();

    if (nextNonCommentNode != null || opts.useTrailingCommas)
      appendCommaAndSeparator();
    else
      appendSeparator();

    const insertPos = isContained ? parent.getPos() : parent.getStart(true);
    insertIntoParentTextRange({
      insertPos,
      newText,
      parent,
      replacing: { textLength: nextNode.getStart(true) - insertPos },
    });
  } else {
    if (opts.useNewLines || opts.surroundWithSpaces) {
      prependSeparator();

      if (opts.useTrailingCommas)
        appendCommaAndSeparator();
      else
        appendSeparator();
    } else if (needsTrailingNewLine)
      appendSeparator();
    else
      appendIndentation();

    if (parentNextSibling == null)
      throw new errors.InvalidOperationError("Could not find the next sibling.", parent);

    insertIntoParentTextRange({
      insertPos: parent.getPos(),
      newText,
      parent,
      replacing: { textLength: parentNextSibling.getStart(compilerSourceFile) - parent.getPos() },
    });
  }

  function prependCommaAndSeparator() {
    if (previousNonCommentNode == null) {
      if (previousNode!.getKind() === SyntaxKind.SingleLineCommentTrivia && !opts.useNewLines && !StringUtils.startsWithNewLine(newText))
        newText = getNewLineWithChildIndentation() + newText;
      else
        prependSeparator();
      return;
    }

    if (parentChildren == null)
      parentChildren = parent._getCompilerChildren();
    const prevIdx = previousNonCommentCompilerIndex ?? findCompilerChildIndex(parentChildren, previousNonCommentNode.compilerNode);
    const previousNodeNextSibling = prevIdx !== -1 && prevIdx + 1 < parentChildren.length ? parentChildren[prevIdx + 1] : undefined;
    let text = "";
    if (previousNodeNextSibling != null && previousNodeNextSibling.kind === SyntaxKind.CommaToken) {
      if (previousNonCommentNode === previousNode)
        appendCommaWithSurroundingComments(previousNodeNextSibling);
      else {
        appendNodeTrailingCommentRanges(previousNonCommentNode);
        text += ",";
        appendCommentNodeTexts();
      }
    } else {
      if (!isNewTextOnlyTrivia || hasCommaAfterPreviousComment)
        text += ",";
      if (previousNonCommentNode === previousNode)
        appendNodeTrailingCommentRanges(previousNonCommentNode);
      else
        appendCommentNodeTexts();
    }

    if (endsWithLineComment && !opts.useNewLines && !StringUtils.startsWithNewLine(newText))
      newText = getNewLineWithChildIndentation() + newText;
    else
      prependSeparator();
    newText = text + newText;

    function appendCommaWithSurroundingComments(comma: ts.Node) {
      const prevEnd = previousNonCommentNode!.getEnd();
      const commaStart = comma.getStart(compilerSourceFile);
      let commentsBeforeComma = "";
      let lastCommentBeforeComma: ts.CommentRange | undefined;
      if (prevEnd < commaStart) {
        commentsBeforeComma = fullText.substring(prevEnd, commaStart).trimEnd();
        const commaLeadingComments = ts.getLeadingCommentRanges(fullText, comma.pos);
        if (commaLeadingComments != null && commaLeadingComments.length > 0)
          lastCommentBeforeComma = commaLeadingComments[commaLeadingComments.length - 1];
        else if (hasPotentialTrailingComment(fullText, prevEnd)) {
          const prevTrailingComments = ts.getTrailingCommentRanges(fullText, prevEnd);
          if (prevTrailingComments != null && prevTrailingComments.length > 0)
            lastCommentBeforeComma = prevTrailingComments[prevTrailingComments.length - 1];
        }
      }

      const commentRangesAfterComma = hasPotentialTrailingComment(fullText, comma.end)
        ? ts.getTrailingCommentRanges(fullText, comma.end)
        : undefined;
      const lastCommentAfterComma = commentRangesAfterComma != null && commentRangesAfterComma.length > 0
        ? commentRangesAfterComma[commentRangesAfterComma.length - 1]
        : undefined;
      const commentsEnd = lastCommentAfterComma?.end ?? comma.end;
      const commentsAfterComma = commentsEnd > comma.end ? fullText.substring(comma.end, commentsEnd) : "";

      // a comma placed after a line comment would become part of the comment
      if (lastCommentBeforeComma?.kind === SyntaxKind.SingleLineCommentTrivia) {
        text += "," + commentsBeforeComma;
        if (commentsAfterComma.length > 0)
          text += getNewLineWithChildIndentation() + commentsAfterComma.trimStart();
      } else {
        text += commentsBeforeComma + "," + commentsAfterComma;
      }

      trailingCommentsEnd = commentsEnd;
      endsWithLineComment = (lastCommentAfterComma ?? lastCommentBeforeComma)?.kind === SyntaxKind.SingleLineCommentTrivia;
    }

    function getNewLineWithChildIndentation() {
      return newLine + getParentChildIndentationText();
    }

    function appendCommentNodeTexts() {
      const lastCommentRangeEnd = getLastCommentRangeEnd(previousNode!);
      if (lastCommentRangeEnd == null && previousNode!.getKind() === SyntaxKind.SingleLineCommentTrivia)
        endsWithLineComment = true;
      text += fullText.substring(previousNonCommentNode!.getEnd(), lastCommentRangeEnd ?? previousNode!.getEnd());
    }

    function appendNodeTrailingCommentRanges(node: Node) {
      const lastCommentRangeEnd = getLastCommentRangeEnd(node);
      if (lastCommentRangeEnd == null)
        return;
      text += fullText.substring(node.getEnd(), lastCommentRangeEnd);
    }

    function getLastCommentRangeEnd(node: Node) {
      const nodeEnd = node.getEnd();
      if (!hasPotentialTrailingComment(fullText, nodeEnd))
        return undefined;
      const commentRanges = ts.getTrailingCommentRanges(fullText, nodeEnd);
      const lastCommentRange = commentRanges != null && commentRanges.length > 0 ? commentRanges[commentRanges.length - 1] : undefined;
      if (lastCommentRange != null) {
        trailingCommentsEnd = lastCommentRange.end;
        endsWithLineComment = lastCommentRange.kind === SyntaxKind.SingleLineCommentTrivia;
      }
      return lastCommentRange?.end;
    }
  }

  function prependSeparator() {
    if (!StringUtils.startsWithNewLine(newText))
      newText = separator + newText;
  }

  function appendCommaAndSeparator() {
    if (!isNewTextOnlyTrivia)
      newText = appendCommaToText(newText);
    appendSeparator();
  }

  function appendSeparator() {
    if (!StringUtils.endsWithNewLine(newText))
      newText += needsTrailingNewLine ? newLine : separator;
    appendIndentation();
  }

  function appendIndentation() {
    if (opts.useNewLines || StringUtils.endsWithNewLine(newText)) {
      if (nextNode != null)
        newText += getParentChildIndentationText();
      else
        newText += getParentIndentationText();
    }
  }

  function getParentIndentationText() {
    return cachedParentIndentationText ?? (cachedParentIndentationText = getFastIndentationText(parentOwner ?? parent.getParentOrThrow()));
  }

  function getParentChildIndentationText() {
    return cachedParentChildIndentationText ?? (cachedParentChildIndentationText = getFastChildIndentationText(parentOwner ?? parent.getParentOrThrow()));
  }
}

export interface InsertIntoBracesOrSourceFileOptionsWriteInfo {
  previousMember: Node | undefined;
  nextMember: Node | undefined;
  isStartOfFile: boolean;
}

export interface InsertIntoBracesOrSourceFileOptions {
  parent: Node;
  children: Node[];
  index: number;
  write: (writer: CodeBlockWriter, info: InsertIntoBracesOrSourceFileOptionsWriteInfo) => void;
}

/**
 * Used to insert non-comma separated nodes into braces or a source file.
 */
export function insertIntoBracesOrSourceFile(opts: InsertIntoBracesOrSourceFileOptions) {
  const { parent, index, children } = opts;
  const fullText = parent._sourceFile.compilerNode.text;
  const childSyntaxList = parent.getChildSyntaxListOrThrow();
  const insertPos = getInsertPosFromIndex(index, childSyntaxList, children, true);
  const endPos = getEndPosFromIndex(index, parent, children, fullText);
  const replacingLength = endPos - insertPos;
  const writer = getWriterWithFastChildIndentation(parent);
  opts.write(writer, {
    previousMember: getImplementationChild(children[index - 1]),
    nextMember: getImplementationChild(children[index]),
    isStartOfFile: insertPos === 0,
  });
  const newText = writer.toString();

  doManipulation(
    parent._sourceFile,
    new InsertionTextManipulator({ insertPos, replacingLength, newText }),
    nodeHandlerFactory.getForParentRange({
      parent: childSyntaxList,
      start: insertPos,
      end: insertPos + newText.length,
      replacingLength,
    }),
  );
}

export interface InsertIntoBracesOrSourceFileWithGetChildrenOptions {
  getIndexedChildren: () => Node[];
  write: (writer: CodeBlockWriter, info: InsertIntoBracesOrSourceFileOptionsWriteInfo) => void;
  // for child functions
  expectedKind: SyntaxKind;
  structures: ReadonlyArray<Structure>;
  parent: Node;
  index: number;
}

/**
 * Glues together insertIntoBracesOrSourceFile and getRangeFromArray.
 * @param opts - Options to do this operation.
 */
export function insertIntoBracesOrSourceFileWithGetChildren<TNode extends Node>(
  opts: InsertIntoBracesOrSourceFileWithGetChildrenOptions,
) {
  if (opts.structures.length === 0)
    return [];

  const startChildren = opts.getIndexedChildren();
  const parentSyntaxList = opts.parent.getChildSyntaxListOrThrow();
  const index = verifyAndGetIndex(opts.index, startChildren.length);
  const fullText = opts.parent._sourceFile.compilerNode.text;
  const previousJsDocCount = getPreviousJsDocCount(startChildren, index, fullText); // the inserting node will take ownership

  insertIntoBracesOrSourceFileFromSyntaxList(
    opts.parent,
    parentSyntaxList,
    startChildren,
    index,
    opts.write,
  );

  return getRangeWithoutCommentsFromArray<TNode>(opts.getIndexedChildren(), index - previousJsDocCount, opts.structures.length, opts.expectedKind);
}

export interface InsertIntoBracesOrSourceFileWithGetChildrenWithCommentsOptions {
  getIndexedChildren: () => Node[];
  write: (writer: CodeBlockWriter, info: InsertIntoBracesOrSourceFileOptionsWriteInfo) => void;
  parent: Node;
  index: number;
}

export function insertIntoBracesOrSourceFileWithGetChildrenWithComments(opts: InsertIntoBracesOrSourceFileWithGetChildrenWithCommentsOptions) {
  const startChildren = opts.getIndexedChildren();
  const parentSyntaxList = opts.parent.getChildSyntaxListOrThrow();
  const index = verifyAndGetIndex(opts.index, startChildren.length);

  insertIntoBracesOrSourceFileFromSyntaxList(
    opts.parent,
    parentSyntaxList,
    startChildren,
    index,
    opts.write,
  );

  return getNodesToReturn(startChildren, opts.getIndexedChildren(), index, true);
}

function insertIntoBracesOrSourceFileFromSyntaxList(
  parent: Node,
  childSyntaxList: SyntaxList,
  startChildren: Node[],
  index: number,
  write: (writer: CodeBlockWriter, info: InsertIntoBracesOrSourceFileOptionsWriteInfo) => void,
) {
  const sourceFile = parent._sourceFile;
  const fullText = sourceFile.compilerNode.text;
  const compilerChildren = childSyntaxList._getCompilerChildren();
  let childIndex: number;
  if (index === 0)
    childIndex = 0;
  else {
    // get the previous member in order to get the implementation signature + 1
    const prevNode = startChildren[index - 1];
    const compilerIdx = findCompilerChildIndex(compilerChildren, prevNode.compilerNode);
    childIndex = compilerIdx !== -1 ? compilerIdx + 1 : prevNode.getChildIndex() + 1;
  }

  const insertPos = getInsertPosFromCompilerChildren(childIndex, childSyntaxList, compilerChildren, true);
  const previousChild = childIndex > 0 ? childSyntaxList._getNodeFromCompilerNode(compilerChildren[childIndex - 1]) : undefined;
  const nextChild = childIndex < compilerChildren.length ? childSyntaxList._getNodeFromCompilerNode(compilerChildren[childIndex]) : undefined;
  const endPos = getEndPosFromNextChild(parent, nextChild, fullText);
  const replacingLength = endPos - insertPos;

  const writer = getWriterWithFastChildIndentation(parent);
  write(writer, {
    previousMember: getImplementationChild(previousChild),
    nextMember: getImplementationChild(nextChild),
    isStartOfFile: insertPos === 0,
  });
  const newText = writer.toString();

  doManipulation(
    sourceFile,
    new InsertionTextManipulator({ insertPos, replacingLength, newText }),
    nodeHandlerFactory.getForParentRange({
      parent: childSyntaxList,
      start: insertPos,
      end: insertPos + newText.length,
      replacingLength,
    }),
  );
}

function getImplementationChild(child: Node | undefined) {
  // ensure it passes the implementation
  if (child == null)
    return child;
  else if (Node.isOverloadable(child))
    return child.getImplementation() || child;
  else
    return child;
}

function getPreviousJsDocCount(startChildren: Node[], index: number, fullText: string) {
  let commentCount = 0;
  let count = 0;
  for (let i = index - 1; i >= 0; i--) {
    const node = startChildren[i];
    if (Node.isCommentNode(node)) {
      commentCount++;

      if (fullText.startsWith("/**", node.getStart()))
        count = commentCount;
    } else {
      break;
    }
  }

  return count;
}

function insertAfterCommentNode(
  opts: InsertIntoCommaSeparatedNodesOptions,
  commentNode: Node,
  previousNonCommentNode: Node,
  previousNonCommentIndex: number,
  hasComma: boolean,
  isNewTextOnlyTrivia: boolean,
) {
  const { currentNodes, insertIndex, parent } = opts;
  const compilerSourceFile = parent._sourceFile.compilerNode;
  const fullText = compilerSourceFile.text;
  const nextNode = currentNodes[insertIndex] as Node | undefined;
  const hasNextNonCommentNode = getNextNonCommentNode(currentNodes, insertIndex) != null;
  const newLine = parent._context.manipulationSettings.getNewLineKindAsString();
  const commentsEnd = getTrailingCommentsEnd(commentNode, fullText);
  const parentOwner = parent.getParent();
  const parentNextSibling = getCompilerNextSibling(parent, parentOwner);
  const followingStart = nextNode?.getStart(true) ?? parentNextSibling?.getStart(compilerSourceFile, true) ?? parent.getEnd();
  const replaceEnd = Math.max(commentsEnd, followingStart);
  const keepsFollowingText = hasNonWhitespaceInRange(fullText, commentsEnd, replaceEnd);
  let cachedChildIndent: string | undefined;
  const getChildIndent = () => cachedChildIndent ?? (cachedChildIndent = getFastChildIndentationText(parentOwner ?? parent.getParentOrThrow()));

  let newText = opts.newText;
  if (!StringUtils.startsWithNewLine(newText))
    newText = (opts.useNewLines ? newLine : newLine + getChildIndent()) + newText;
  if (!isNewTextOnlyTrivia && (hasNextNonCommentNode || opts.useTrailingCommas))
    newText = appendCommaToText(newText);
  if (keepsFollowingText)
    newText = newText.trimEnd();
  else {
    if (!StringUtils.endsWithNewLine(newText))
      newText += newLine;
    newText += nextNode != null ? getChildIndent() : getFastIndentationText(parentOwner ?? parent.getParentOrThrow());
  }

  // add the comma in the same manipulation so a failed insert leaves the text unchanged
  // (the new text could otherwise parse as a continuation of the previous node, ex. `1\n[k]`)
  const needsComma = !hasComma && !isNewTextOnlyTrivia;
  const insertPos = needsComma ? previousNonCommentNode.getEnd() : commentsEnd;
  if (needsComma)
    newText = "," + fullText.substring(insertPos, commentsEnd) + newText;

  const insertOpts: InsertIntoParentTextRangeOptions = {
    insertPos,
    newText,
    parent,
    replacing: { textLength: (keepsFollowingText ? commentsEnd : replaceEnd) - insertPos },
  };
  if (needsComma && previousNonCommentIndex + 1 < insertIndex)
    insertKeepingCommentNodes(insertOpts, currentNodes.slice(previousNonCommentIndex + 1, insertIndex));
  else
    insertIntoParentTextRange(insertOpts);
}

function insertKeepingCommentNodes(insertOpts: InsertIntoParentTextRangeOptions, commentNodes: Node[]) {
  if (commentNodes.length === 0) {
    insertIntoParentTextRange(insertOpts);
    return;
  }

  const { insertPos, parent } = insertOpts;
  const compilerFactory = parent._context.compilerFactory;
  const commentTexts = new Array<string>(commentNodes.length);
  for (let i = 0; i < commentNodes.length; i++)
    commentTexts[i] = commentNodes[i].getText();
  const descendants: Node[] = [];
  const originalCompilerNodes: ts.Node[] = [];
  collectWrappedDescendants(parent, compilerFactory, parent._sourceFile.compilerNode, descendants, originalCompilerNodes);

  try {
    insertIntoParentTextRange({
      ...insertOpts,
      customMappings: (newParentNode, newSourceFile) => {
        const newChildren = ExtendedParser.getCompilerChildren(newParentNode, newSourceFile);
        const mappings: { currentNode: Node; newNode: ts.Node }[] = [];
        let commentIndex = 0;
        for (let i = 0; i < newChildren.length && commentIndex < commentNodes.length; i++) {
          const newChild = newChildren[i];
          if (newChild.pos < insertPos || (newChild.kind !== SyntaxKind.SingleLineCommentTrivia && newChild.kind !== SyntaxKind.MultiLineCommentTrivia))
            continue;
          const currentNode = commentNodes[commentIndex];
          if (newChild.kind === currentNode.getKind() && newChild.getText(newSourceFile) === commentTexts[commentIndex])
            mappings.push({ currentNode, newNode: newChild });
          commentIndex++;
        }
        return mappings;
      },
    });
  } catch (err) {
    // the source file keeps its old tree on failure, so point the moved nodes back at it
    for (let i = 0; i < descendants.length; i++) {
      const node = descendants[i];
      if (!node.wasForgotten() && node.compilerNode !== originalCompilerNodes[i])
        compilerFactory.replaceCompilerNode(node, originalCompilerNodes[i]);
    }
    throw err;
  }
}

function collectWrappedDescendants(
  node: Node,
  compilerFactory: Node["_context"]["compilerFactory"],
  sourceFile: ts.SourceFile,
  outNodes: Node[],
  outCompilerNodes: ts.Node[],
) {
  if (!node._hasWrappedChildren())
    return;
  collectWrappedFromChildren(ExtendedParser.getCompilerChildrenFast(node.compilerNode, sourceFile), compilerFactory, sourceFile, outNodes, outCompilerNodes);
}

function collectWrappedFromChildren(
  children: readonly ts.Node[],
  compilerFactory: Node["_context"]["compilerFactory"],
  sourceFile: ts.SourceFile,
  outNodes: Node[],
  outCompilerNodes: ts.Node[],
) {
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    const wrapped = compilerFactory.getExistingNodeFromCompilerNode(child);
    if (wrapped != null) {
      outNodes.push(wrapped);
      outCompilerNodes.push(child);
      if (wrapped._hasWrappedChildren())
        collectWrappedFromChildren(ExtendedParser.getCompilerChildrenFast(child, sourceFile), compilerFactory, sourceFile, outNodes, outCompilerNodes);
    } else if (child.kind === SyntaxKind.SyntaxList) {
      collectWrappedFromChildren(ExtendedParser.getCompilerChildren(child, sourceFile), compilerFactory, sourceFile, outNodes, outCompilerNodes);
    }
  }
}

function getNextNonCommentNode(currentNodes: Node[], insertIndex: number) {
  for (let i = insertIndex; i < currentNodes.length; i++) {
    if (!Node.isCommentNode(currentNodes[i]))
      return currentNodes[i];
  }
  return undefined;
}

function getCompilerNextSibling(node: Node, parentNode?: Node): ts.Node | undefined {
  const compilerNode = node.compilerNode;
  const parent = compilerNode.kind === SyntaxKind.SyntaxList
    ? (parentNode ?? node.getParent())
    : (node.getParentSyntaxList() || parentNode || node.getParent());
  if (parent == null)
    return undefined;
  const children = parent._getCompilerChildren();
  const index = findCompilerChildIndex(children, compilerNode);
  return index !== -1 && index + 1 < children.length ? children[index + 1] : undefined;
}

function getCommaAfterCompilerIndex(children: readonly ts.Node[], index: number): ts.Node | undefined {
  if (index === -1)
    return undefined;
  for (let i = index + 1; i < children.length; i++) {
    const sibling = children[i];
    if (!isComment(sibling))
      return sibling.kind === SyntaxKind.CommaToken ? sibling : undefined;
  }
  return undefined;
}

function getTrailingCommentsEnd(node: Node, fullText: string) {
  const end = node.getEnd();
  if (!hasPotentialTrailingComment(fullText, end))
    return end;
  const commentRanges = ts.getTrailingCommentRanges(fullText, end);
  return commentRanges != null && commentRanges.length > 0 ? commentRanges[commentRanges.length - 1].end : end;
}

function hasNonWhitespaceInRange(text: string, start: number, end: number) {
  for (let i = start; i < end; i++) {
    if (!StringUtils.isWhitespaceCharCode(text.charCodeAt(i)))
      return true;
  }
  return false;
}

function startsWithNewLineInRange(text: string, start: number, end: number) {
  if (start >= end)
    return false;
  const first = text.charCodeAt(start);
  return first === CharCodes.NEWLINE || (first === CharCodes.CARRIAGE_RETURN && start + 1 < end && text.charCodeAt(start + 1) === CharCodes.NEWLINE);
}
