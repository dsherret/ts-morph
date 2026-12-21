import { errors, getSyntaxKindName, SyntaxKind, ts } from "@ts-morph/common";
import { Node } from "../../compiler";
import { ExtendedParser } from "../../compiler/ast/utils";
import { CompilerFactory } from "../../factories";
import { NodeHandler } from "./NodeHandler";
import { hasParsedCommentChildren } from "./NodeHandlerHelper";
import { StraightReplacementNodeHandler } from "./StraightReplacementNodeHandler";

/**
 * Replacement handler that tries to find the parents.
 */
export class ParentFinderReplacementNodeHandler extends StraightReplacementNodeHandler {
  readonly #changingParent: Node;
  readonly #changingParentCompilerNode: ts.Node;
  readonly #changingParentPos: number;
  readonly #changingParentEnd: number;
  readonly #changingParentKind: ts.SyntaxKind;
  readonly #parentNodeHandler: NodeHandler;
  #foundParent = false;

  constructor(compilerFactory: CompilerFactory, parentNodeHandler: NodeHandler, changingParent: Node) {
    super(compilerFactory);
    this.#parentNodeHandler = parentNodeHandler;
    this.#changingParent = changingParent;
    const compilerNode = changingParent.compilerNode;
    this.#changingParentCompilerNode = compilerNode;
    this.#changingParentPos = compilerNode.pos;
    this.#changingParentEnd = compilerNode.end;
    this.#changingParentKind = compilerNode.kind;
  }

  override handleNode(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile) {
    const currentCompilerNode = currentNode.compilerNode;
    if (
      !this.#foundParent
      && currentCompilerNode === this.#changingParentCompilerNode
      && newNode.pos === this.#changingParentPos
      && newNode.kind === this.#changingParentKind
    ) {
      this.#foundParent = true; // don't bother checking for the parent once it's found
      this.#parentNodeHandler.handleNode(currentNode, newNode, newSourceFile);
      return;
    }

    if (
      this.#foundParent
      || currentCompilerNode.pos > this.#changingParentPos
      || currentCompilerNode.end < this.#changingParentEnd
    ) {
      super.handleNode(currentNode, newNode, newSourceFile);
      return;
    }

    this.#handleAncestorNode(currentNode, currentCompilerNode, newNode, currentNode._sourceFile.compilerNode, newSourceFile);
  }

  override handleUnwrappedSyntaxList(currentNode: ts.SyntaxList, newNode: ts.Node, currentSourceFile: ts.SourceFile, newSourceFile: ts.SourceFile) {
    if (this.#foundParent || currentNode.pos > this.#changingParentPos || currentNode.end < this.#changingParentEnd) {
      super.handleUnwrappedSyntaxList(currentNode, newNode, currentSourceFile, newSourceFile);
      return;
    }

    this.#handleAncestorUnwrappedSyntaxList(currentNode, newNode, currentSourceFile, newSourceFile);
  }

  #handleAncestorNode(
    currentNode: Node,
    currentCompilerNode: ts.Node,
    newNode: ts.Node,
    currentSourceFile: ts.SourceFile,
    newSourceFile: ts.SourceFile,
  ) {
    const currentKind = currentCompilerNode.kind;
    if (currentKind !== newNode.kind) {
      if (
        (currentKind === SyntaxKind.Identifier && newNode.kind === SyntaxKind.PrivateIdentifier)
        || (currentKind === SyntaxKind.PrivateIdentifier && newNode.kind === SyntaxKind.Identifier)
      ) {
        currentNode.forget();
        return;
      }

      throw new errors.InvalidOperationError(
        `Error replacing tree! Perhaps a syntax error was inserted `
          + `(Current: ${getSyntaxKindName(currentKind)} -- New: ${getSyntaxKindName(newNode.kind)}).`,
      );
    }

    if (currentNode._wrappedChildCount > 0 || currentKind === SyntaxKind.SyntaxList)
      this.#handleAncestorChildren(currentCompilerNode, currentKind, newNode, currentSourceFile, newSourceFile);

    this.compilerFactory.replaceCompilerNode(currentNode, newNode);
  }

  #handleAncestorUnwrappedSyntaxList(
    currentNode: ts.SyntaxList,
    newNode: ts.Node,
    currentSourceFile: ts.SourceFile,
    newSourceFile: ts.SourceFile,
  ) {
    if (newNode.kind !== SyntaxKind.SyntaxList) {
      throw new errors.InvalidOperationError(
        `Error replacing tree! Perhaps a syntax error was inserted `
          + `(Current: SyntaxList -- New: ${getSyntaxKindName(newNode.kind)}).`,
      );
    }

    const currentChildren = ExtendedParser.getCompilerChildren(currentNode, currentSourceFile);
    const newChildren = ExtendedParser.getCompilerChildren(newNode, newSourceFile);
    this.#handleAncestorChildRange(currentChildren, 0, currentChildren.length, newChildren, 0, newChildren.length, currentSourceFile, newSourceFile);
  }

  #handleAncestorChildren(
    currentCompilerNode: ts.Node,
    currentKind: ts.SyntaxKind,
    newNode: ts.Node,
    currentSourceFile: ts.SourceFile,
    newSourceFile: ts.SourceFile,
  ) {
    if (currentKind === SyntaxKind.SyntaxList || ExtendedParser.hasParsedTokens(currentCompilerNode)) {
      const currentChildren = ExtendedParser.getCompilerChildren(currentCompilerNode, currentSourceFile);
      const newChildren = ExtendedParser.getCompilerChildren(newNode, newSourceFile);
      this.#handleAncestorChildRange(currentChildren, 0, currentChildren.length, newChildren, 0, newChildren.length, currentSourceFile, newSourceFile);
      return;
    }

    if (hasParsedCommentChildren(currentCompilerNode, currentSourceFile)) {
      const currentChildren = ExtendedParser.getCompilerForEachChildrenWithJsDoc(currentCompilerNode, currentSourceFile);
      const newChildren = ExtendedParser.getCompilerForEachChildrenWithJsDoc(newNode, newSourceFile);
      this.#handleAncestorChildRange(currentChildren, 0, currentChildren.length, newChildren, 0, newChildren.length, currentSourceFile, newSourceFile);
      return;
    }

    const currentStack = this.helper.getCurrentChildrenStack();
    const newStack = this.helper.getNewChildrenStack();
    const currentBase = currentStack.length;
    const newBase = newStack.length;
    try {
      this.helper.pushCurrentForEachChildrenWithJsDoc(currentCompilerNode);
      this.helper.pushNewForEachChildrenWithJsDoc(newNode);
      this.#handleAncestorChildRange(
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

  #handleAncestorChildRange(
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

    for (let i = 0; i < currentLength; i++) {
      const currentChild = currentChildren[currentOffset + i];
      const newChild = newChildren[newOffset + i];
      if (this.#foundParent || currentChild.pos > this.#changingParentPos || currentChild.end < this.#changingParentEnd) {
        this.handleCompilerNode(currentChild, newChild, currentSourceFile, newSourceFile);
        continue;
      }

      if (
        currentChild === this.#changingParentCompilerNode
        && newChild.pos === this.#changingParentPos
        && newChild.kind === this.#changingParentKind
      ) {
        this.#foundParent = true;
        this.#parentNodeHandler.handleNode(this.#changingParent, newChild, newSourceFile);
        continue;
      }

      const existingNode = this.compilerFactory.getExistingNodeFromCompilerNode(currentChild);
      if (existingNode != null)
        this.#handleAncestorNode(existingNode, currentChild, newChild, currentSourceFile, newSourceFile);
      else if (currentChild.kind === SyntaxKind.SyntaxList)
        this.#handleAncestorUnwrappedSyntaxList(currentChild as ts.SyntaxList, newChild, currentSourceFile, newSourceFile);
    }
  }
}
