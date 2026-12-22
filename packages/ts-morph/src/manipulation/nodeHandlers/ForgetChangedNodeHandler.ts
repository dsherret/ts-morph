import { SyntaxKind, ts } from "@ts-morph/common";
import { Node } from "../../compiler";
import { CommentNodeParser, ExtendedParser } from "../../compiler/ast/utils";
import { CompilerFactory } from "../../factories";
import { NodeHandler } from "./NodeHandler";
import { NodeHandlerHelper } from "./NodeHandlerHelper";

/**
 * Replacement handler that goes through the tree and forgets any nodes that have changed kind.
 */
export class ForgetChangedNodeHandler implements NodeHandler {
  readonly #compilerFactory: CompilerFactory;
  readonly #helper: NodeHandlerHelper;

  constructor(compilerFactory: CompilerFactory) {
    this.#helper = new NodeHandlerHelper(compilerFactory);
    this.#compilerFactory = compilerFactory;
  }

  handleNode(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile) {
    if (currentNode.getKind() !== newNode.kind) {
      currentNode.forget();
      return;
    }

    if (currentNode._hasWrappedChildren())
      this.#handleChildren(currentNode, newNode, newSourceFile);

    this.#compilerFactory.replaceCompilerNode(currentNode, newNode);
  }

  handleUnwrappedSyntaxList(currentNode: ts.SyntaxList, newNode: ts.Node, currentSourceFile: ts.SourceFile, newSourceFile: ts.SourceFile) {
    if (newNode.kind !== SyntaxKind.SyntaxList) {
      this.#helper.forgetUnwrappedSyntaxList(currentNode, currentSourceFile);
      return;
    }

    const currentChildren = ExtendedParser.getCompilerChildren(currentNode, currentSourceFile);
    const newChildren = ExtendedParser.getCompilerChildren(newNode, newSourceFile);
    this.#handleChildRange(currentChildren, 0, currentChildren.length, newChildren, 0, newChildren.length, currentSourceFile, newSourceFile);
  }

  #handleChildren(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile) {
    const currentCompilerNode = currentNode.compilerNode;
    const currentSourceFile = currentNode._sourceFile.compilerNode;

    if (ExtendedParser.hasParsedTokens(currentCompilerNode)) {
      const currentChildren = ExtendedParser.getCompilerChildren(currentCompilerNode, currentSourceFile);
      const newChildren = ExtendedParser.getCompilerChildren(newNode, newSourceFile);
      this.#handleChildRange(currentChildren, 0, currentChildren.length, newChildren, 0, newChildren.length, currentSourceFile, newSourceFile);
      return;
    }

    if (CommentNodeParser.shouldParseChildren(currentCompilerNode) || CommentNodeParser.shouldParseChildren(newNode)) {
      const currentChildren = ExtendedParser.getCompilerForEachChildrenWithJsDoc(currentCompilerNode, currentSourceFile);
      const newChildren = ExtendedParser.getCompilerForEachChildrenWithJsDoc(newNode, newSourceFile);
      this.#handleChildRange(currentChildren, 0, currentChildren.length, newChildren, 0, newChildren.length, currentSourceFile, newSourceFile);
      return;
    }

    const currentStack = this.#helper.getCurrentChildrenStack();
    const newStack = this.#helper.getNewChildrenStack();
    const currentBase = currentStack.length;
    const newBase = newStack.length;
    try {
      this.#helper.pushCurrentForEachChildrenWithJsDoc(currentCompilerNode);
      this.#helper.pushNewForEachChildrenWithJsDoc(newNode);
      this.#handleChildRange(
        currentStack,
        currentBase,
        currentStack.length - currentBase,
        newStack,
        newBase,
        newStack.length - newBase,
        currentSourceFile,
        newSourceFile,
      );
    } finally {
      currentStack.length = currentBase;
      newStack.length = newBase;
    }
  }

  #handleChildRange(
    currentChildren: readonly ts.Node[],
    currentOffset: number,
    currentLength: number,
    newChildren: readonly ts.Node[],
    newOffset: number,
    newLength: number,
    currentSourceFile: ts.SourceFile,
    newSourceFile: ts.SourceFile,
  ) {
    for (let i = 0; i < currentLength; i++) {
      const currentNodeChild = currentChildren[currentOffset + i];
      if (i >= newLength)
        this.#helper.forgetNodeIfNecessary(currentNodeChild, currentSourceFile);
      else
        this.#helper.handleForValues(this, currentNodeChild, newChildren[newOffset + i], newSourceFile, currentSourceFile);
    }
  }
}
