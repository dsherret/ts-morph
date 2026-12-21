import { ArrayUtils, SyntaxKind, ts } from "@ts-morph/common";
import { Node, SourceFile } from "../../compiler";
import { CommentNodeParser, ExtendedParser } from "../../compiler/ast/utils";
import { CompilerFactory } from "../../factories";
import { AdvancedIterator } from "../../utils";
import { NodeHandler } from "./NodeHandler";

/**
 * Checks whether a container node has previously had comment children parsed and at least one comment node exists.
 */
export function hasParsedCommentChildren(node: ts.Node, sourceFile: ts.SourceFile): boolean {
  if (!CommentNodeParser.shouldParseChildren(node) || !CommentNodeParser.hasParsedChildren(node))
    return false;
  return CommentNodeParser.getOrParseChildren(node, sourceFile).length > CommentNodeParser.getContainerChildren(node).length;
}

export class NodeHandlerHelper {
  readonly #compilerFactory: CompilerFactory;
  #currentChildrenStack: ts.Node[] | undefined;
  #newChildrenStack: ts.Node[] | undefined;
  #pushCurrentChild: ((child: ts.Node) => void) | undefined;
  #pushNewChild: ((child: ts.Node) => void) | undefined;

  constructor(compilerFactory: CompilerFactory) {
    this.#compilerFactory = compilerFactory;
  }

  handleForValues(
    handler: NodeHandler,
    currentNode: ts.Node,
    newNode: ts.Node,
    newSourceFile: ts.SourceFile,
    currentSourceFile?: ts.SourceFile,
  ) {
    const existingNode = this.#compilerFactory.getExistingNodeFromCompilerNode(currentNode);
    if (existingNode != null)
      handler.handleNode(existingNode, newNode, newSourceFile);
    else if (currentNode.kind === SyntaxKind.SyntaxList) {
      // always handle syntax lists because their children might be in the cache
      const resolvedCurrentSourceFile = currentSourceFile ?? currentNode.getSourceFile();
      if (handler.handleUnwrappedSyntaxList != null)
        handler.handleUnwrappedSyntaxList(currentNode as ts.SyntaxList, newNode, resolvedCurrentSourceFile, newSourceFile);
      else {
        const sourceFile = this.#compilerFactory.getExistingNodeFromCompilerNode(resolvedCurrentSourceFile)! as SourceFile;
        handler.handleNode(this.#compilerFactory.getNodeFromCompilerNode(currentNode, sourceFile), newNode, newSourceFile);
      }
    }
  }

  forgetNodeIfNecessary(currentNode: ts.Node, currentSourceFile?: ts.SourceFile) {
    const existingNode = this.#compilerFactory.getExistingNodeFromCompilerNode(currentNode);
    if (existingNode != null)
      existingNode.forget();
    else if (currentNode.kind === SyntaxKind.SyntaxList)
      this.forgetUnwrappedSyntaxList(currentNode as ts.SyntaxList, currentSourceFile ?? currentNode.getSourceFile());
  }

  forgetUnwrappedSyntaxList(syntaxList: ts.SyntaxList, currentSourceFile: ts.SourceFile) {
    const children = ExtendedParser.getCompilerChildren(syntaxList, currentSourceFile);
    for (let i = 0; i < children.length; i++)
      this.forgetNodeIfNecessary(children[i], currentSourceFile);
  }

  getCurrentChildrenStack(): ts.Node[] {
    return this.#currentChildrenStack ?? (this.#currentChildrenStack = []);
  }

  getNewChildrenStack(): ts.Node[] {
    return this.#newChildrenStack ?? (this.#newChildrenStack = []);
  }

  pushCurrentForEachChildrenWithJsDoc(node: ts.Node) {
    const stack = this.getCurrentChildrenStack();
    let push = this.#pushCurrentChild;
    if (push == null) {
      push = (child: ts.Node) => {
        stack.push(child);
      };
      this.#pushCurrentChild = push;
    }
    pushForEachChildrenWithJsDoc(node, stack, push);
  }

  pushNewForEachChildrenWithJsDoc(node: ts.Node) {
    const stack = this.getNewChildrenStack();
    let push = this.#pushNewChild;
    if (push == null) {
      push = (child: ts.Node) => {
        stack.push(child);
      };
      this.#pushNewChild = push;
    }
    pushForEachChildrenWithJsDoc(node, stack, push);
  }

  getCompilerChildrenAsIterators(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile): [AdvancedIterator<ts.Node>, AdvancedIterator<ts.Node>] {
    const children = this.getCompilerChildren(currentNode, newNode, newSourceFile);
    return [
      new AdvancedIterator(ArrayUtils.toIterator(children[0])),
      new AdvancedIterator(ArrayUtils.toIterator(children[1])),
    ];
  }

  getCompilerChildren(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile): [readonly ts.Node[], readonly ts.Node[]] {
    const currentCompilerNode = currentNode.compilerNode;
    const currentSourceFile = currentNode._sourceFile.compilerNode;

    return [
      ExtendedParser.getCompilerChildren(currentCompilerNode, currentSourceFile),
      ExtendedParser.getCompilerChildren(newNode, newSourceFile),
    ];
  }

  /**
   * Gets the children of the node according to whether the tokens have previously been parsed.
   */
  getChildrenFast(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile): [readonly ts.Node[], readonly ts.Node[]] {
    const currentCompilerNode = currentNode.compilerNode;
    const currentSourceFile = currentNode._sourceFile.compilerNode;
    if (ExtendedParser.hasParsedTokens(currentCompilerNode)) {
      return [
        ExtendedParser.getCompilerChildren(currentCompilerNode, currentSourceFile),
        ExtendedParser.getCompilerChildren(newNode, newSourceFile),
      ];
    }

    // great, we don't have to parse the tokens and can instead just use ts.forEachChild (faster)
    return [
      ExtendedParser.getCompilerForEachChildrenWithJsDoc(currentCompilerNode, currentSourceFile),
      ExtendedParser.getCompilerForEachChildrenWithJsDoc(newNode, newSourceFile),
    ];
  }
}

function pushForEachChildrenWithJsDoc(node: ts.Node, stack: ts.Node[], push: (child: ts.Node) => void) {
  const jsDocs = (node as ts.Node & { jsDoc?: ts.NodeArray<ts.JSDoc> }).jsDoc;
  if (jsDocs != null) {
    for (let i = 0; i < jsDocs.length; i++)
      stack.push(jsDocs[i]);
  }
  node.forEachChild(push);
}
