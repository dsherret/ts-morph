import { errors, getSyntaxKindName, SyntaxKind, ts } from "@ts-morph/common";
import { Node } from "../../compiler";
import { CommentNodeParser, ExtendedParser } from "../../compiler/ast/utils";
import { CompilerFactory } from "../../factories";
import { NodeHandler } from "./NodeHandler";
import { NodeHandlerHelper } from "./NodeHandlerHelper";

/**
 * Replacement handler for replacing parts of the tree that should be equal.
 */
export class StraightReplacementNodeHandler implements NodeHandler {
  protected readonly helper: NodeHandlerHelper;

  constructor(protected readonly compilerFactory: CompilerFactory, helper?: NodeHandlerHelper) {
    this.helper = helper ?? new NodeHandlerHelper(compilerFactory);
  }

  handleNode(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile) {
    const currentKind = currentNode.getKind();
    /* istanbul ignore if */
    if (currentKind !== newNode.kind) {
      // support a private identifier and identifier being swapped
      if (
        (currentKind === SyntaxKind.Identifier && newNode.kind === SyntaxKind.PrivateIdentifier)
        || (currentKind === SyntaxKind.PrivateIdentifier && newNode.kind === SyntaxKind.Identifier)
      ) {
        currentNode.forget();
        return;
      }

      throw new errors.InvalidOperationError(
        `Error replacing tree! Perhaps a syntax error was inserted `
          + `(Current: ${currentNode.getKindName()} -- New: ${getSyntaxKindName(newNode.kind)}).`,
      );
    }

    if (currentNode._hasWrappedChildren())
      this.#handleChildren(currentNode, newNode, newSourceFile);

    this.compilerFactory.replaceCompilerNode(currentNode, newNode);
  }

  handleUnwrappedSyntaxList(currentNode: ts.SyntaxList, newNode: ts.Node, currentSourceFile: ts.SourceFile, newSourceFile: ts.SourceFile) {
    if (newNode.kind !== SyntaxKind.SyntaxList) {
      throw new errors.InvalidOperationError(
        `Error replacing tree! Perhaps a syntax error was inserted `
          + `(Current: SyntaxList -- New: ${getSyntaxKindName(newNode.kind)}).`,
      );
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

    const currentStack = this.helper.getCurrentChildrenStack();
    const newStack = this.helper.getNewChildrenStack();
    const currentBase = currentStack.length;
    const newBase = newStack.length;
    try {
      this.helper.pushCurrentForEachChildrenWithJsDoc(currentCompilerNode);
      this.helper.pushNewForEachChildrenWithJsDoc(newNode);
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
    if (currentLength !== newLength) {
      throw new Error(
        `Error replacing tree: The children of the old and new trees were expected to have the `
          + `same count (${currentLength}:${newLength}).`,
      );
    }

    for (let i = 0; i < currentLength; i++)
      this.helper.handleForValues(this, currentChildren[currentOffset + i], newChildren[newOffset + i], newSourceFile, currentSourceFile);
  }
}
