import { errors, getSyntaxKindName, SyntaxKind, ts } from "@ts-morph/common";
import { Node, SyntaxList } from "../../compiler";
import { ExtendedParser } from "../../compiler/ast/utils";
import { getPosAtStartOfLineOrNonWhitespace } from "../textSeek";

/**
 * Gets the insert pos from an index.
 */
export function getInsertPosFromIndex(index: number, syntaxList: SyntaxList, children: Node[], isChildSyntaxList?: boolean) {
  if (index === 0)
    return getInsertPosAtStart(syntaxList, isChildSyntaxList);
  return children[index - 1].getEnd();
}

export function getInsertPosFromCompilerChildren(
  index: number,
  syntaxList: SyntaxList,
  compilerChildren: readonly ts.Node[],
  isChildSyntaxList?: boolean,
) {
  if (index === 0)
    return getInsertPosAtStart(syntaxList, isChildSyntaxList);
  return compilerChildren[index - 1].end;
}

export function getEndPosFromIndex(index: number, parent: Node, children: Node[], fullText: string) {
  return getEndPosFromNextChild(parent, index === children.length ? undefined : children[index], fullText);
}

export function getEndPosFromNextChild(parent: Node, nextChild: Node | undefined, fullText: string) {
  let endPos: number;
  if (nextChild == null) {
    if (Node.isSourceFile(parent) || Node.isCaseClause(parent) || Node.isDefaultClause(parent))
      endPos = parent.getEnd();
    else {
      const sourceFile = parent._sourceFile.compilerNode;
      const parentContainer = getParentContainerCompilerNodeOrThrow(parent);
      const closeBraceToken = getLastCompilerChildByKind(parentContainer, sourceFile, SyntaxKind.CloseBraceToken);
      if (closeBraceToken == null)
        endPos = parent.getEnd();
      else
        endPos = closeBraceToken.getStart(sourceFile);
    }
  } else {
    endPos = nextChild.getNonWhitespaceStart();
  }

  // use the start of the current line instead of the end of the previous line so that
  // this works the same for code at the start of the file
  return getPosAtStartOfLineOrNonWhitespace(fullText, endPos);
}

function getInsertPosAtStart(syntaxList: SyntaxList, isChildSyntaxList?: boolean) {
  const parent = syntaxList.getParentOrThrow();
  if (Node.isSourceFile(parent))
    return 0;

  const sourceFile = parent._sourceFile.compilerNode;
  if (Node.isCaseClause(parent) || Node.isDefaultClause(parent)) {
    const colonToken = getFirstCompilerChildByKindOrThrow(parent.compilerNode, sourceFile, SyntaxKind.ColonToken, parent);
    return colonToken.end;
  }

  const isInline = Node.isUnionTypeNode(parent) || Node.isIntersectionTypeNode(parent) || (!isChildSyntaxList && syntaxList !== parent.getChildSyntaxList());
  if (isInline)
    return syntaxList.getStart();

  const parentContainer = getParentContainerCompilerNodeOrThrow(parent);
  const openBraceToken = getFirstCompilerChildByKindOrThrow(parentContainer, sourceFile, SyntaxKind.OpenBraceToken, parent);
  return openBraceToken.end;
}

function getParentContainerCompilerNodeOrThrow(parent: Node): ts.Node {
  const compilerNode = parent.compilerNode;
  if (ts.isModuleDeclaration(compilerNode)) {
    let body: ts.Node | undefined = compilerNode.body;
    while (body != null && ts.isModuleDeclaration(body))
      body = body.body;
    if (body == null)
      throw new errors.InvalidOperationError("This operation requires the module to have a body.");
    return body;
  } else if (Node.isBodied(parent)) {
    const body = (compilerNode as ts.Node & { body?: ts.Node }).body;
    if (body == null)
      throw new errors.InvalidOperationError("Bodied node should have a body.");
    return body;
  } else if (Node.isBodyable(parent)) {
    const body = (compilerNode as ts.Node & { body?: ts.Node }).body;
    if (body == null)
      throw new errors.InvalidOperationError("Expected to find the node's body.", parent);
    return body;
  } else {
    return compilerNode;
  }
}

function getFirstCompilerChildByKindOrThrow(node: ts.Node, sourceFile: ts.SourceFile, kind: SyntaxKind, errorNode: Node) {
  const children = ExtendedParser.getCompilerChildren(node, sourceFile);
  for (let i = 0; i < children.length; i++) {
    if (children[i].kind === kind)
      return children[i];
  }
  throw new errors.InvalidOperationError(`A child of the kind ${getSyntaxKindName(kind)} was expected.`, errorNode);
}

function getLastCompilerChildByKind(node: ts.Node, sourceFile: ts.SourceFile, kind: SyntaxKind) {
  const children = ExtendedParser.getCompilerChildren(node, sourceFile);
  for (let i = children.length - 1; i >= 0; i--) {
    if (children[i].kind === kind)
      return children[i];
  }
  return undefined;
}
