import { errors, SyntaxKind, ts } from "@ts-morph/common";
import { Node, OverloadableNode } from "../../compiler";
import { CharCodes } from "../../utils";
import {
  FormattingKind,
  getClassMemberFormatting,
  getClausedNodeChildFormatting,
  getInterfaceMemberFormatting,
  getStatementedNodeChildFormatting,
} from "../formatting";
import { findCompilerChildIndex } from "../helpers";
import { NodeHandlerFactory } from "../nodeHandlers";
import { RemoveChildrenTextManipulator, RemoveChildrenWithFormattingTextManipulator, UnwrapTextManipulator } from "../textManipulators";
import { getPreviousMatchingPos } from "../textSeek";
import { doManipulation } from "./doManipulation";
import { insertIntoParentTextRange } from "./insertion";

const nodeHandlerFactory = new NodeHandlerFactory();

export interface RemoveChildrenOptions {
  children: Node[];
  removePrecedingSpaces?: boolean;
  removeFollowingSpaces?: boolean;
  removePrecedingNewLines?: boolean;
  removeFollowingNewLines?: boolean;
  replaceTrivia?: string;
  customRemovalPos?: number;
  customRemovalEnd?: number;
}

export function removeChildren(opts: RemoveChildrenOptions) {
  const { children } = opts;
  if (children.length === 0)
    return;

  const firstChild = children[0];
  const parent = firstChild.getParentSyntaxList() || firstChild.getParentOrThrow();
  const parentChildren = parent._getCompilerChildren();
  const childIndex = getChildIndexInChildren(parentChildren, firstChild);
  removeChildrenAtIndex(opts, parent, childIndex, parentChildren.length);
}

function removeChildrenAtIndex(opts: RemoveChildrenOptions, parent: Node, childIndex: number, parentChildCount: number) {
  doManipulation(
    parent._sourceFile,
    new RemoveChildrenTextManipulator(opts),
    nodeHandlerFactory.getForChildIndex({
      parent,
      childIndex,
      childCount: -1 * opts.children.length,
      parentChildCount,
    }),
  );
}

export interface RemoveChildrenWithFormattingOptions<TNode extends Node> {
  children: Node[];
  getSiblingFormatting: (parent: TNode, sibling: Node) => FormattingKind;
  preserveBlankLines?: boolean;
}

export function removeChildrenWithFormattingFromCollapsibleSyntaxList<TNode extends Node>(opts: RemoveChildrenWithFormattingOptions<TNode>) {
  const { children } = opts;
  if (children.length === 0)
    return;

  const syntaxList = children[0].getParentSyntaxListOrThrow();
  if (syntaxList.getChildCount() === children.length) {
    removeChildrenWithFormatting({
      children: [syntaxList],
      getSiblingFormatting: returnFormattingNone,
    });
  } else {
    removeChildrenWithFormatting(opts);
  }
}

export function removeChildrenWithFormatting<TNode extends Node>(opts: RemoveChildrenWithFormattingOptions<TNode>) {
  const { children, getSiblingFormatting, preserveBlankLines } = opts;
  if (children.length === 0)
    return;

  const firstChild = children[0];
  const parent = firstChild.getParentSyntaxList() || firstChild.getParentOrThrow();
  const parentChildren = parent._getCompilerChildren();
  const childIndex = getChildIndexInChildren(parentChildren, firstChild);
  doManipulation(
    firstChild._sourceFile,
    new RemoveChildrenWithFormattingTextManipulator<TNode>({
      children,
      getSiblingFormatting,
      preserveBlankLines,
      parentList: parent,
      parentChildren,
      firstIndex: childIndex,
    }),
    nodeHandlerFactory.getForChildIndex({
      parent,
      childIndex,
      childCount: -1 * children.length,
      parentChildCount: parentChildren.length,
    }),
  );
}

export function removeClassMember(classMember: Node) {
  if (Node.isOverloadable(classMember)) {
    if (classMember.isImplementation()) {
      const membersToRemove: Node[] = classMember.getOverloads();
      membersToRemove.push(classMember);
      removeClassMembers(membersToRemove);
    } else {
      const parent = classMember.getParentOrThrow();
      if (Node.isAmbientable(parent) && parent.isAmbient())
        removeClassMembers([classMember]);
      else
        removeChildren({ children: [classMember], removeFollowingSpaces: true, removeFollowingNewLines: true });
    }
  } else {
    removeClassMembers([classMember]);
  }
}

export function removeClassMembers(classMembers: Node[]) {
  removeChildrenWithFormatting({
    getSiblingFormatting: getClassMemberFormatting,
    children: classMembers,
  });
}

export function removeInterfaceMember(interfaceMember: Node) {
  removeInterfaceMembers([interfaceMember]);
}

export function removeInterfaceMembers(interfaceMembers: Node[]) {
  removeChildrenWithFormatting({
    getSiblingFormatting: getInterfaceMemberFormatting,
    children: interfaceMembers,
  });
}

export function removeCommaSeparatedChild(child: Node) {
  const syntaxList = child.getParentSyntaxListOrThrow();
  const compilerChildren = syntaxList._getCompilerChildren();
  const childIndex = findCompilerChildIndex(compilerChildren, child.compilerNode);
  if (childIndex === -1)
    throw new errors.NotImplementedError("For some reason the child's parent did not contain the child.");

  const childrenToRemove: Node[] = [child];
  const isRemovingFirstChild = childIndex === 0;
  let firstRemovedIndex = childIndex;
  let lastRemovedIndex = childIndex;

  if (childIndex + 1 < compilerChildren.length && compilerChildren[childIndex + 1].kind === SyntaxKind.CommaToken) {
    childrenToRemove.push(syntaxList._getNodeFromCompilerNode(compilerChildren[childIndex + 1]));
    lastRemovedIndex = childIndex + 1;
  }

  if (lastRemovedIndex === compilerChildren.length - 1 && childIndex > 0 && compilerChildren[childIndex - 1].kind === SyntaxKind.CommaToken) {
    // keep the comma when it belongs to a preceding omitted element (e.g. `[, a]` -> `[,]`)
    if (childIndex < 2 || !isOmittedCompilerElement(compilerChildren[childIndex - 2])) {
      childrenToRemove.unshift(syntaxList._getNodeFromCompilerNode(compilerChildren[childIndex - 1]));
      firstRemovedIndex = childIndex - 1;
    }
  }

  let customRemovalPos: number | undefined;
  const isRemovingAllChildren = compilerChildren.length === childrenToRemove.length;
  let removePrecedingSpaces = !isRemovingFirstChild || (isRemovingAllChildren && childrenToRemove[0].isFirstNodeOnLine());
  // an omitted element sits at zero width before its comma's leading whitespace, so anchor on the comma
  if (isOmittedElement(childrenToRemove[0]) && childrenToRemove.length > 1) {
    const comma = childrenToRemove[1];
    if (isRemovingFirstChild) {
      if (isRemovingAllChildren) {
        if (comma.isFirstNodeOnLine()) {
          customRemovalPos = comma.getStartLinePos();
          removePrecedingSpaces = false;
        }
      } else {
        customRemovalPos = comma.getNonWhitespaceStart();
      }
    } else {
      customRemovalPos = getPreviousMatchingPos(
        child._sourceFile.compilerNode.text,
        comma.getNonWhitespaceStart(),
        isNotSpaceTabOrNewLine,
      );
    }
  }

  removeChildrenAtIndex(
    {
      children: childrenToRemove,
      customRemovalPos,
      removePrecedingSpaces,
      removeFollowingSpaces: isRemovingFirstChild,
      removePrecedingNewLines: !isRemovingFirstChild,
      removeFollowingNewLines: isRemovingFirstChild,
    },
    syntaxList,
    firstRemovedIndex,
    compilerChildren.length,
  );
}

function isOmittedCompilerElement(node: ts.Node) {
  if (node.kind === SyntaxKind.OmittedExpression)
    return true;
  // tsgo represents omitted array binding elements as empty BindingElements with no name
  return node.kind === SyntaxKind.BindingElement && (node as ts.BindingElement).name == null;
}

function isOmittedElement(node: Node | undefined) {
  return node != null && isOmittedCompilerElement(node.compilerNode);
}

export function removeOverloadableStatementedNodeChild(node: Node & OverloadableNode) {
  if (node.isOverload())
    removeChildren({ children: [node], removeFollowingSpaces: true, removeFollowingNewLines: true });
  else {
    const nodesToRemove: Node[] = node.getOverloads();
    nodesToRemove.push(node);
    removeStatementedNodeChildren(nodesToRemove);
  }
}

export function removeStatementedNodeChild(node: Node) {
  removeStatementedNodeChildren([node]);
}

export function removeStatementedNodeChildren(nodes: Node[]) {
  removeChildrenWithFormatting({
    getSiblingFormatting: getStatementedNodeChildFormatting,
    children: nodes,
    preserveBlankLines: true,
  });
}

export function removeClausedNodeChild(node: Node) {
  removeClausedNodeChildren([node]);
}

export function removeClausedNodeChildren(nodes: Node[]) {
  removeChildrenWithFormatting({
    getSiblingFormatting: getClausedNodeChildFormatting,
    children: nodes,
  });
}

export function unwrapNode(node: Node) {
  doManipulation(
    node._sourceFile,
    new UnwrapTextManipulator(node),
    nodeHandlerFactory.getForUnwrappingNode(node),
  );
}

export function removeJsxElement(node: Node) {
  const parent = node.getParentOrThrow();

  if (Node.isJsxElement(parent) || Node.isJsxFragment(parent)) {
    removeJsxChild(node);
    return;
  }

  if (isCommaSeparatedExpressionParent(parent, node)) {
    removeCommaSeparatedChild(node);
    return;
  }

  if (Node.isExpressionStatement(parent)) {
    if (parent.getParentSyntaxList() != null || Node.isIfStatement(parent.getParent())) {
      parent.remove();
      return;
    }
    throw new errors.InvalidOperationError(
      `Cannot remove a '${node.getKindName()}' in an expression statement whose parent is a '${parent.getParentOrThrow().getKindName()}'.`,
      node,
    );
  }

  throw new errors.InvalidOperationError(`Cannot remove a '${node.getKindName()}' whose parent is a '${parent.getKindName()}'.`, node);
}

export function removeJsxExpression(node: Node) {
  const parent = node.getParentOrThrow();

  if (Node.isJsxElement(parent) || Node.isJsxFragment(parent)) {
    removeJsxChild(node);
    return;
  }

  if (Node.isJsxAttribute(parent)) {
    parent.removeInitializer();
    return;
  }

  throw new errors.InvalidOperationError(`Cannot remove a '${node.getKindName()}' whose parent is a '${parent.getKindName()}'.`, node);
}

export function removeJsxText(node: Node) {
  const parent = node.getParentOrThrow();

  if (Node.isJsxElement(parent) || Node.isJsxFragment(parent)) {
    removeJsxChild(node);
    return;
  }

  throw new errors.InvalidOperationError(`Cannot remove a '${node.getKindName()}' whose parent is a '${parent.getKindName()}'.`, node);
}

function removeJsxChild(node: Node) {
  const parentSyntaxList = node.getParentSyntaxListOrThrow();
  const fullText = node._sourceFile.getFullText();
  const [removalStart, removalEnd] = getJsxNodeRemovalRange(
    node,
    fullText,
    parentSyntaxList.getPos(),
    parentSyntaxList.getEnd(),
  );

  // use range replacement so RangeParentHandler handles adjacent JsxText nodes merging
  insertIntoParentTextRange({
    parent: parentSyntaxList,
    insertPos: removalStart,
    newText: "",
    replacing: {
      textLength: removalEnd - removalStart,
      nodes: [node],
    },
  });
}

function getJsxNodeRemovalRange(
  node: Node,
  fullText: string,
  syntaxListStart: number,
  syntaxListEnd: number,
): [number, number] {
  if (Node.isJsxText(node)) {
    const contentRange = getJsxTextContentRange(fullText, node.getPos(), node.getEnd());
    if (contentRange == null)
      return [node.getPos(), node.getEnd()];

    return getJsxChildRemovalRange(fullText, syntaxListStart, syntaxListEnd, contentRange[0], contentRange[1]);
  }

  return getJsxChildRemovalRange(fullText, syntaxListStart, syntaxListEnd, node.getStart(), node.getEnd());
}

function getJsxTextContentRange(fullText: string, pos: number, end: number): [number, number] | undefined {
  let contentStart = -1;
  for (let i = pos; i < end; i++) {
    if (!isJsxWhitespace(fullText.charCodeAt(i))) {
      contentStart = i;
      break;
    }
  }
  if (contentStart === -1)
    return undefined;

  let contentEnd = contentStart + 1;
  for (let i = end - 1; i > contentStart; i--) {
    if (!isJsxWhitespace(fullText.charCodeAt(i))) {
      contentEnd = i + 1;
      break;
    }
  }

  return [contentStart, contentEnd];
}

function isCommaSeparatedExpressionParent(parent: Node, node: Node) {
  if (Node.isArrayLiteralExpression(parent))
    return true;
  if (Node.isCallExpression(parent) || Node.isNewExpression(parent)) {
    const args = parent.compilerNode.arguments;
    return args != null && args.includes(node.compilerNode as ts.Expression);
  }
  return false;
}

function getJsxChildRemovalRange(
  fullText: string,
  syntaxListStart: number,
  syntaxListEnd: number,
  nodeStart: number,
  nodeEnd: number,
): [number, number] {
  const leadingSpacesStart = skipHorizontalSpacesBackward(fullText, nodeStart, syntaxListStart);
  const trailingSpacesEnd = skipHorizontalSpacesForward(fullText, nodeEnd, syntaxListEnd);

  const precedingNewLineStart = getPrecedingNewLineStart(fullText, leadingSpacesStart, syntaxListStart);
  const followingNewLineEnd = getFollowingNewLineEnd(fullText, trailingSpacesEnd, syntaxListEnd);

  const isAfterOpeningTag = leadingSpacesStart === syntaxListStart;
  const isBeforeClosingTag = trailingSpacesEnd === syntaxListEnd;

  if (precedingNewLineStart != null) {
    if (followingNewLineEnd != null || isBeforeClosingTag) {
      let removalStart = precedingNewLineStart;
      let removalEnd = trailingSpacesEnd;

      if (followingNewLineEnd != null) {
        const hasContentBefore = hasNonJsxWhitespaceInRange(fullText, syntaxListStart, removalStart);
        const hasContentAfter = hasNonJsxWhitespaceInRange(fullText, followingNewLineEnd, syntaxListEnd);
        if (!hasContentBefore)
          removalEnd = skipBlankLinesForward(fullText, removalEnd, syntaxListEnd);
        if (!hasContentAfter)
          removalStart = skipBlankLinesBackward(fullText, removalStart, syntaxListStart);
        else if (hasContentBefore && hasBlankLineBefore(fullText, removalStart, syntaxListStart))
          removalEnd = skipBlankLinesForward(fullText, removalEnd, syntaxListEnd);
      } else {
        removalStart = skipBlankLinesBackward(fullText, removalStart, syntaxListStart);
      }

      return [removalStart, removalEnd];
    }

    return [nodeStart, trailingSpacesEnd];
  }

  if (isAfterOpeningTag) {
    if (followingNewLineEnd != null) {
      const removalEnd = skipBlankLinesForward(fullText, trailingSpacesEnd, syntaxListEnd);
      return [leadingSpacesStart, removalEnd];
    }

    if (isBeforeClosingTag)
      return [leadingSpacesStart, trailingSpacesEnd];

    return [nodeStart, trailingSpacesEnd];
  }

  if (followingNewLineEnd != null)
    return [leadingSpacesStart, trailingSpacesEnd];

  if (isBeforeClosingTag)
    return [leadingSpacesStart, nodeEnd];

  if (leadingSpacesStart < nodeStart && trailingSpacesEnd > nodeEnd)
    return [leadingSpacesStart, nodeEnd];

  return [nodeStart, nodeEnd];
}

function isHorizontalSpace(charCode: number) {
  return charCode === CharCodes.SPACE || charCode === CharCodes.TAB;
}

function skipHorizontalSpacesBackward(fullText: string, pos: number, minPos: number) {
  while (pos > minPos && isHorizontalSpace(fullText.charCodeAt(pos - 1)))
    pos--;
  return pos;
}

function skipHorizontalSpacesForward(fullText: string, pos: number, maxPos: number) {
  while (pos < maxPos && isHorizontalSpace(fullText.charCodeAt(pos)))
    pos++;
  return pos;
}

function getPrecedingNewLineStart(fullText: string, pos: number, minPos: number): number | undefined {
  if (pos <= minPos)
    return undefined;
  const prevChar = fullText.charCodeAt(pos - 1);
  if (prevChar === CharCodes.NEWLINE) {
    if (pos - 2 >= minPos && fullText.charCodeAt(pos - 2) === CharCodes.CARRIAGE_RETURN)
      return pos - 2;
    return pos - 1;
  }
  if (prevChar === CharCodes.CARRIAGE_RETURN)
    return pos - 1;
  return undefined;
}

function getFollowingNewLineEnd(fullText: string, pos: number, maxPos: number): number | undefined {
  if (pos >= maxPos)
    return undefined;
  const char = fullText.charCodeAt(pos);
  if (char === CharCodes.NEWLINE)
    return pos + 1;
  if (char === CharCodes.CARRIAGE_RETURN) {
    if (pos + 1 < maxPos && fullText.charCodeAt(pos + 1) === CharCodes.NEWLINE)
      return pos + 2;
    return pos + 1;
  }
  return undefined;
}

function hasBlankLineBefore(fullText: string, newLinePos: number, minPos: number) {
  const lineStart = skipHorizontalSpacesBackward(fullText, newLinePos, minPos);
  return getPrecedingNewLineStart(fullText, lineStart, minPos) != null;
}

function skipBlankLinesBackward(fullText: string, newLinePos: number, minPos: number) {
  let pos = newLinePos;
  while (true) {
    const lineStart = skipHorizontalSpacesBackward(fullText, pos, minPos);
    const prevNewLineStart = getPrecedingNewLineStart(fullText, lineStart, minPos);
    if (prevNewLineStart == null)
      return pos;
    pos = prevNewLineStart;
  }
}

function skipBlankLinesForward(fullText: string, newLinePos: number, maxPos: number) {
  let pos = newLinePos;
  while (true) {
    const afterNewLine = getFollowingNewLineEnd(fullText, pos, maxPos);
    if (afterNewLine == null)
      return pos;
    const nextNonSpace = skipHorizontalSpacesForward(fullText, afterNewLine, maxPos);
    if (getFollowingNewLineEnd(fullText, nextNonSpace, maxPos) == null)
      return pos;
    pos = nextNonSpace;
  }
}

function hasNonJsxWhitespaceInRange(fullText: string, start: number, end: number) {
  for (let i = start; i < end; i++) {
    if (!isJsxWhitespace(fullText.charCodeAt(i)))
      return true;
  }
  return false;
}

function isJsxWhitespace(charCode: number) {
  return isHorizontalSpace(charCode) || charCode === CharCodes.NEWLINE || charCode === CharCodes.CARRIAGE_RETURN;
}

function getChildIndexInChildren(parentChildren: readonly ts.Node[], child: Node) {
  const index = findCompilerChildIndex(parentChildren, child.compilerNode);
  if (index === -1)
    throw new errors.NotImplementedError("For some reason the child's parent did not contain the child.");
  return index;
}

function returnFormattingNone() {
  return FormattingKind.None;
}

function isNotSpaceTabOrNewLine(charCode: number) {
  return charCode !== CharCodes.SPACE
    && charCode !== CharCodes.TAB
    && charCode !== CharCodes.NEWLINE
    && charCode !== CharCodes.CARRIAGE_RETURN;
}
