import { SyntaxKind, ts } from "@ts-morph/common";
import { Node } from "../../compiler";
import { ExtendedParser } from "../../compiler/ast/utils";
import { CompilerFactory } from "../../factories";
import { NodeHandler } from "./NodeHandler";
import { hasParsedCommentChildren, NodeHandlerHelper } from "./NodeHandlerHelper";

/**
 * Replacement handler that goes through the tree and forgets any nodes that have changed kind.
 */
export class ForgetChangedNodeHandler implements NodeHandler {
  readonly #compilerFactory: CompilerFactory;
  readonly #helper: NodeHandlerHelper;
  #currentStack: ts.Node[] | undefined;
  #newStack: ts.Node[] | undefined;
  #pushCurrent: ((child: ts.Node) => void) | undefined;
  #pushNew: ((child: ts.Node) => void) | undefined;

  constructor(compilerFactory: CompilerFactory) {
    this.#helper = new NodeHandlerHelper(compilerFactory);
    this.#compilerFactory = compilerFactory;
  }

  handleNode(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile) {
    const currentCompilerNode = currentNode.compilerNode;
    const currentSourceFile = currentNode._sourceFile.compilerNode;
    const currentBase = this.#currentStack?.length ?? 0;
    const newBase = this.#newStack?.length ?? 0;
    try {
      this.#handleWrappedNode(currentNode, currentCompilerNode, newNode, currentSourceFile, newSourceFile);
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
      this.#handleUnwrappedSyntaxList(currentNode, newNode, currentSourceFile, newSourceFile);
    } catch (err) {
      if (this.#currentStack != null)
        this.#currentStack.length = currentBase;
      if (this.#newStack != null)
        this.#newStack.length = newBase;
      throw err;
    }
  }

  #handleCompilerNode(currentCompilerNode: ts.Node, newNode: ts.Node, currentSourceFile: ts.SourceFile, newSourceFile: ts.SourceFile) {
    const existingNode = this.#compilerFactory.getExistingNodeFromCompilerNode(currentCompilerNode);
    if (existingNode != null)
      this.#handleWrappedNode(existingNode, currentCompilerNode, newNode, currentSourceFile, newSourceFile);
    else if (currentCompilerNode.kind === SyntaxKind.SyntaxList)
      this.#handleUnwrappedSyntaxList(currentCompilerNode as ts.SyntaxList, newNode, currentSourceFile, newSourceFile);
  }

  #handleWrappedNode(
    currentNode: Node,
    currentCompilerNode: ts.Node,
    newNode: ts.Node,
    currentSourceFile: ts.SourceFile,
    newSourceFile: ts.SourceFile,
  ) {
    const currentKind = currentCompilerNode.kind;
    if (currentKind !== newNode.kind) {
      currentNode.forget();
      return;
    }

    if (currentNode._wrappedChildCount > 0 || currentKind === SyntaxKind.SyntaxList)
      this.#handleChildren(currentCompilerNode, currentKind, newNode, currentSourceFile, newSourceFile);

    this.#compilerFactory.replaceCompilerNode(currentNode, newNode);
  }

  #handleUnwrappedSyntaxList(currentNode: ts.SyntaxList, newNode: ts.Node, currentSourceFile: ts.SourceFile, newSourceFile: ts.SourceFile) {
    if (newNode.kind !== SyntaxKind.SyntaxList) {
      this.#helper.forgetUnwrappedSyntaxList(currentNode, currentSourceFile);
      return;
    }

    const currentChildren = ExtendedParser.getCompilerChildren(currentNode, currentSourceFile);
    const newChildren = ExtendedParser.getCompilerChildren(newNode, newSourceFile);
    this.#handleChildRange(currentChildren, 0, currentChildren.length, newChildren, 0, newChildren.length, currentSourceFile, newSourceFile);
  }

  #handleChildren(
    currentCompilerNode: ts.Node,
    currentKind: ts.SyntaxKind,
    newNode: ts.Node,
    currentSourceFile: ts.SourceFile,
    newSourceFile: ts.SourceFile,
  ) {
    if (currentKind === SyntaxKind.SyntaxList || ExtendedParser.hasParsedTokens(currentCompilerNode)) {
      const currentChildren = ExtendedParser.getCompilerChildren(currentCompilerNode, currentSourceFile);
      const newChildren = ExtendedParser.getCompilerChildren(newNode, newSourceFile);
      this.#handleChildRange(currentChildren, 0, currentChildren.length, newChildren, 0, newChildren.length, currentSourceFile, newSourceFile);
      return;
    }

    if (hasParsedCommentChildren(currentCompilerNode, currentSourceFile)) {
      const currentChildren = ExtendedParser.getCompilerForEachChildrenWithJsDoc(currentCompilerNode, currentSourceFile);
      const newChildren = ExtendedParser.getCompilerForEachChildrenWithJsDoc(newNode, newSourceFile);
      this.#handleChildRange(currentChildren, 0, currentChildren.length, newChildren, 0, newChildren.length, currentSourceFile, newSourceFile);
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
    this.#handleChildRange(currentStack, currentBase, currentLength, newStack!, newBase, newLength, currentSourceFile, newSourceFile);

    currentStack.length = currentBase;
    newStack!.length = newBase;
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
        this.#handleCompilerNode(currentNodeChild, newChildren[newOffset + i], currentSourceFile, newSourceFile);
    }
  }
}
