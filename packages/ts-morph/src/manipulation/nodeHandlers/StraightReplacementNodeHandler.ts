import { errors, getSyntaxKindName, SyntaxKind, ts } from "@ts-morph/common";
import { Node } from "../../compiler";
import { ExtendedParser } from "../../compiler/ast/utils";
import { CompilerFactory } from "../../factories";
import { NodeHandler } from "./NodeHandler";
import { hasParsedCommentChildren, NodeHandlerHelper } from "./NodeHandlerHelper";

/**
 * Replacement handler for replacing parts of the tree that should be equal.
 */
export class StraightReplacementNodeHandler implements NodeHandler {
  protected readonly helper: NodeHandlerHelper;
  #currentStack: ts.Node[] | undefined;
  #newStack: ts.Node[] | undefined;
  #pushCurrent: ((child: ts.Node) => void) | undefined;
  #pushNew: ((child: ts.Node) => void) | undefined;

  constructor(protected readonly compilerFactory: CompilerFactory, helper?: NodeHandlerHelper) {
    this.helper = helper ?? new NodeHandlerHelper(compilerFactory);
  }

  handleNode(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile) {
    const currentCompilerNode = currentNode.compilerNode;
    const currentSourceFile = currentNode._sourceFile.compilerNode;
    if (currentNode._wrappedChildCount === 0 && currentCompilerNode.kind !== SyntaxKind.SyntaxList) {
      this.#replaceLeafNode(currentNode, currentCompilerNode.kind, newNode);
      return;
    }

    const currentBase = this.#currentStack?.length ?? 0;
    const newBase = this.#newStack?.length ?? 0;
    try {
      this.#replaceWrappedNode(currentNode, currentCompilerNode, newNode, currentSourceFile, newSourceFile);
    } catch (err) {
      if (this.#currentStack != null)
        this.#currentStack.length = currentBase;
      if (this.#newStack != null)
        this.#newStack.length = newBase;
      throw err;
    }
  }

  handleCompilerNode(currentCompilerNode: ts.Node, newNode: ts.Node, currentSourceFile: ts.SourceFile, newSourceFile: ts.SourceFile) {
    const existingNode = this.compilerFactory.getExistingNodeFromCompilerNode(currentCompilerNode);
    if (existingNode == null) {
      if (currentCompilerNode.kind !== SyntaxKind.SyntaxList)
        return;
      const currentBase = this.#currentStack?.length ?? 0;
      const newBase = this.#newStack?.length ?? 0;
      try {
        this.#replaceUnwrappedSyntaxList(currentCompilerNode as ts.SyntaxList, newNode, currentSourceFile, newSourceFile);
      } catch (err) {
        if (this.#currentStack != null)
          this.#currentStack.length = currentBase;
        if (this.#newStack != null)
          this.#newStack.length = newBase;
        throw err;
      }
      return;
    }

    if (existingNode._wrappedChildCount === 0 && currentCompilerNode.kind !== SyntaxKind.SyntaxList) {
      this.#replaceLeafNode(existingNode, currentCompilerNode.kind, newNode);
      return;
    }

    const currentBase = this.#currentStack?.length ?? 0;
    const newBase = this.#newStack?.length ?? 0;
    try {
      this.#replaceWrappedNode(existingNode, currentCompilerNode, newNode, currentSourceFile, newSourceFile);
    } catch (err) {
      if (this.#currentStack != null)
        this.#currentStack.length = currentBase;
      if (this.#newStack != null)
        this.#newStack.length = newBase;
      throw err;
    }
  }

  handleUnwrappedSyntaxList(currentNode: ts.SyntaxList, newNode: ts.Node, currentSourceFile: ts.SourceFile, newSourceFile: ts.SourceFile) {
    const currentBase = this.#currentStack?.length ?? 0;
    const newBase = this.#newStack?.length ?? 0;
    try {
      this.#replaceUnwrappedSyntaxList(currentNode, newNode, currentSourceFile, newSourceFile);
    } catch (err) {
      if (this.#currentStack != null)
        this.#currentStack.length = currentBase;
      if (this.#newStack != null)
        this.#newStack.length = newBase;
      throw err;
    }
  }

  #replaceLeafNode(currentNode: Node, currentKind: ts.SyntaxKind, newNode: ts.Node) {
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
          + `(Current: ${getSyntaxKindName(currentKind)} -- New: ${getSyntaxKindName(newNode.kind)}).`,
      );
    }

    this.compilerFactory.replaceCompilerNode(currentNode, newNode);
  }

  #replaceCompilerNode(currentCompilerNode: ts.Node, newNode: ts.Node, currentSourceFile: ts.SourceFile, newSourceFile: ts.SourceFile) {
    const existingNode = this.compilerFactory.getExistingNodeFromCompilerNode(currentCompilerNode);
    if (existingNode != null)
      this.#replaceWrappedNode(existingNode, currentCompilerNode, newNode, currentSourceFile, newSourceFile);
    else if (currentCompilerNode.kind === SyntaxKind.SyntaxList)
      this.#replaceUnwrappedSyntaxList(currentCompilerNode as ts.SyntaxList, newNode, currentSourceFile, newSourceFile);
  }

  #replaceWrappedNode(
    currentNode: Node,
    currentCompilerNode: ts.Node,
    newNode: ts.Node,
    currentSourceFile: ts.SourceFile,
    newSourceFile: ts.SourceFile,
  ) {
    const currentKind = currentCompilerNode.kind;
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
          + `(Current: ${getSyntaxKindName(currentKind)} -- New: ${getSyntaxKindName(newNode.kind)}).`,
      );
    }

    if (currentNode._wrappedChildCount > 0 || currentKind === SyntaxKind.SyntaxList)
      this.#replaceChildren(currentCompilerNode, currentKind, newNode, currentSourceFile, newSourceFile);

    this.compilerFactory.replaceCompilerNode(currentNode, newNode);
  }

  #replaceUnwrappedSyntaxList(currentNode: ts.SyntaxList, newNode: ts.Node, currentSourceFile: ts.SourceFile, newSourceFile: ts.SourceFile) {
    if (newNode.kind !== SyntaxKind.SyntaxList) {
      throw new errors.InvalidOperationError(
        `Error replacing tree! Perhaps a syntax error was inserted `
          + `(Current: SyntaxList -- New: ${getSyntaxKindName(newNode.kind)}).`,
      );
    }

    const currentChildren = ExtendedParser.getCompilerChildren(currentNode, currentSourceFile);
    const newChildren = ExtendedParser.getCompilerChildren(newNode, newSourceFile);
    this.#replaceChildRange(currentChildren, 0, currentChildren.length, newChildren, 0, newChildren.length, currentSourceFile, newSourceFile);
  }

  #replaceChildren(
    currentCompilerNode: ts.Node,
    currentKind: ts.SyntaxKind,
    newNode: ts.Node,
    currentSourceFile: ts.SourceFile,
    newSourceFile: ts.SourceFile,
  ) {
    if (currentKind === SyntaxKind.SyntaxList || ExtendedParser.hasParsedTokens(currentCompilerNode)) {
      const currentChildren = ExtendedParser.getCompilerChildren(currentCompilerNode, currentSourceFile);
      const newChildren = ExtendedParser.getCompilerChildren(newNode, newSourceFile);
      this.#replaceChildRange(currentChildren, 0, currentChildren.length, newChildren, 0, newChildren.length, currentSourceFile, newSourceFile);
      return;
    }

    if (hasParsedCommentChildren(currentCompilerNode, currentSourceFile)) {
      const currentChildren = ExtendedParser.getCompilerForEachChildrenWithJsDoc(currentCompilerNode, currentSourceFile);
      const newChildren = ExtendedParser.getCompilerForEachChildrenWithJsDoc(newNode, newSourceFile);
      this.#replaceChildRange(currentChildren, 0, currentChildren.length, newChildren, 0, newChildren.length, currentSourceFile, newSourceFile);
      return;
    }

    let currentStack = this.#currentStack;
    let newStack = this.#newStack;
    if (currentStack == null) {
      currentStack = this.#currentStack = [];
      newStack = this.#newStack = [];
      const cur = currentStack;
      const nxt = newStack;
      this.#pushCurrent = child => {
        cur.push(child);
      };
      this.#pushNew = child => {
        nxt.push(child);
      };
    }

    const currentBase = currentStack.length;
    const newBase = newStack!.length;

    const currentJsDocs = (currentCompilerNode as ts.Node & { jsDoc?: ts.NodeArray<ts.JSDoc> }).jsDoc;
    if (currentJsDocs != null) {
      for (let i = 0; i < currentJsDocs.length; i++)
        currentStack.push(currentJsDocs[i]);
    }
    currentCompilerNode.forEachChild(this.#pushCurrent!);

    const newJsDocs = (newNode as ts.Node & { jsDoc?: ts.NodeArray<ts.JSDoc> }).jsDoc;
    if (newJsDocs != null) {
      for (let i = 0; i < newJsDocs.length; i++)
        newStack!.push(newJsDocs[i]);
    }
    newNode.forEachChild(this.#pushNew!);

    const currentLength = currentStack.length - currentBase;
    const newLength = newStack!.length - newBase;
    if (currentLength !== newLength) {
      throw new Error(
        `Error replacing tree: The children of the old and new trees were expected to have the `
          + `same count (${currentLength}:${newLength}).`,
      );
    }

    for (let i = 0; i < currentLength; i++)
      this.#replaceCompilerNode(currentStack[currentBase + i], newStack![newBase + i], currentSourceFile, newSourceFile);

    currentStack.length = currentBase;
    newStack!.length = newBase;
  }

  #replaceChildRange(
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
      this.#replaceCompilerNode(currentChildren[currentOffset + i], newChildren[newOffset + i], currentSourceFile, newSourceFile);
  }
}
