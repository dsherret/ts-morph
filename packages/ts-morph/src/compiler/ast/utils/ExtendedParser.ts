import { getChildren, SyntaxKind, ts } from "@ts-morph/common";
import { CompilerCommentNode } from "../comment/CompilerComments";
import { CommentNodeParser, ContainerNodes } from "./CommentNodeParser";

const emptyArray: readonly ts.Node[] = [];
const forEachChildSaver = new WeakMap<ts.Node, readonly ts.Node[]>();
const forEachChildWithJsDocSaver = new WeakMap<ts.Node, readonly ts.Node[]>();
const getChildrenSaver = new WeakMap<ts.Node, readonly ts.Node[]>();

/**
 * Parser that parses around nodes for comments.
 */
export class ExtendedParser {
  /** Gets the `#statements`, `#members`, or `#properties` array with comment nodes. */
  static getContainerArray(container: ContainerNodes, sourceFile: ts.SourceFile): readonly (ts.Node | CompilerCommentNode)[] {
    return CommentNodeParser.getOrParseChildren(container, sourceFile);
  }

  static hasParsedTokens(node: ts.Node) {
    // if this is true, it means the compiler has previously parsed the tokens
    return getChildrenSaver.has(node) || node.kind == SyntaxKind.SyntaxList;
  }

  static getCompilerChildrenFast(node: ts.Node, sourceFile: ts.SourceFile): readonly ts.Node[] {
    if (ExtendedParser.hasParsedTokens(node))
      return ExtendedParser.getCompilerChildren(node, sourceFile);

    return ExtendedParser.getCompilerForEachChildrenWithJsDoc(node, sourceFile);
  }

  static getCompilerForEachChildrenWithJsDoc(node: ts.Node, sourceFile: ts.SourceFile): readonly ts.Node[] {
    const jsDocs = (node as ts.Node & { jsDoc?: ts.NodeArray<ts.JSDoc> }).jsDoc;
    if (jsDocs == null || jsDocs.length === 0)
      return ExtendedParser.getCompilerForEachChildren(node, sourceFile);

    if (node.kind < SyntaxKind.FirstNode)
      return jsDocs;

    if (CommentNodeParser.shouldParseChildren(node)) {
      let result = forEachChildWithJsDocSaver.get(node);
      if (result == null) {
        const forEachChildren = ExtendedParser.getCompilerForEachChildren(node, sourceFile);
        const combined = new Array<ts.Node>(jsDocs.length + forEachChildren.length);
        for (let i = 0; i < jsDocs.length; i++)
          combined[i] = jsDocs[i];
        for (let i = 0; i < forEachChildren.length; i++)
          combined[jsDocs.length + i] = forEachChildren[i];
        forEachChildWithJsDocSaver.set(node, combined);
        result = combined;
      }
      return result;
    }

    const children: ts.Node[] = [];
    for (let i = 0; i < jsDocs.length; i++)
      children.push(jsDocs[i]);
    node.forEachChild(child => {
      children.push(child);
    });
    return children;
  }

  static getCompilerForEachChildren(node: ts.Node, sourceFile: ts.SourceFile): readonly ts.Node[] {
    if (node.kind < SyntaxKind.FirstNode)
      return emptyArray;

    if (CommentNodeParser.shouldParseChildren(node)) {
      if (isBodyOnlyContainerKind(node.kind))
        return CommentNodeParser.getOrParseChildren(node, sourceFile);

      let result = forEachChildSaver.get(node);
      if (result == null) {
        const forEachChildren = getForEachChildren(node);
        const containerChildren = CommentNodeParser.getOrParseChildren(node, sourceFile);
        const commentCount = containerChildren.length - CommentNodeParser.getContainerChildren(node).length;
        result = commentCount > 0
          ? mergeWithComments(forEachChildren, containerChildren, commentCount)
          : forEachChildren;
        forEachChildSaver.set(node, result);
      }
      return result;
    }

    return getForEachChildren(node);
  }

  static getCompilerChildren(node: ts.Node, sourceFile: ts.SourceFile): readonly ts.Node[] {
    // non-eof tokens never have child nodes in TypeScript's getChildren()
    if (node.kind < SyntaxKind.FirstNode && node.kind !== SyntaxKind.EndOfFile)
      return emptyArray;

    let result = getChildrenSaver.get(node);
    if (result == null) {
      if (isStatementMemberOrPropertyHoldingSyntaxList(node, sourceFile)) {
        // @code-fence-allow(getChildren): This merges in comment nodes.
        const compilerChildren = getChildren(node, sourceFile);
        const parent = node.parent as ContainerNodes;
        const containerChildren = CommentNodeParser.getOrParseChildren(parent, sourceFile);
        const commentCount = containerChildren.length - CommentNodeParser.getContainerChildren(parent).length;
        result = commentCount > 0
          ? mergeWithComments(compilerChildren, containerChildren, commentCount)
          : compilerChildren;
      } else {
        // @code-fence-allow(getChildren): No need to merge in comment nodes.
        result = getChildren(node, sourceFile);
      }
      if (result.length > 0 || node.kind === SyntaxKind.SyntaxList)
        getChildrenSaver.set(node, result);
    }
    return result;
  }
}

function getForEachChildren(node: ts.Node) {
  const children: ts.Node[] = [];
  node.forEachChild(child => {
    children.push(child);
  });
  return children;
}

function isBodyOnlyContainerKind(kind: SyntaxKind) {
  return kind === SyntaxKind.Block
    || kind === SyntaxKind.ModuleBlock
    || kind === SyntaxKind.ObjectLiteralExpression
    || kind === SyntaxKind.TypeLiteral;
}

function isStatementMemberOrPropertyHoldingSyntaxList(node: ts.Node, sourceFile: ts.SourceFile) {
  if (node.kind !== ts.SyntaxKind.SyntaxList)
    return false;
  const parent = node.parent;
  if (!CommentNodeParser.shouldParseChildren(parent))
    return false;

  const containerChildren = CommentNodeParser.getContainerChildren(parent);
  if (node.pos !== containerChildren.pos || node.end !== containerChildren.end)
    return false;

  // is this the correct syntax list?
  return parent.kind === SyntaxKind.SourceFile || CommentNodeParser.getContainerBodyPos(parent, sourceFile) === node.pos;
}

function mergeWithComments(nodes: readonly ts.Node[], otherNodes: readonly ts.Node[], commentCount: number): ts.Node[] {
  // assumes both arrays are sorted by end position
  const merged = new Array<ts.Node>(nodes.length + commentCount);
  let nodeIndex = 0;
  let mergedIndex = 0;

  for (let i = 0; i < otherNodes.length; i++) {
    const child = otherNodes[i];
    if (child.kind !== SyntaxKind.SingleLineCommentTrivia && child.kind !== SyntaxKind.MultiLineCommentTrivia)
      continue;

    while (nodeIndex < nodes.length && nodes[nodeIndex].end < child.end)
      merged[mergedIndex++] = nodes[nodeIndex++];

    merged[mergedIndex++] = child;
  }

  while (nodeIndex < nodes.length)
    merged[mergedIndex++] = nodes[nodeIndex++];

  return merged;
}
