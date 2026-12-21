import { errors, SyntaxKind, ts } from "@ts-morph/common";
import { Node } from "../../compiler";
import { ExtendedParser } from "../../compiler/ast/utils";
import { CompilerFactory } from "../../factories";
import { NodeHandler } from "./NodeHandler";
import { hasParsedCommentChildren, NodeHandlerHelper } from "./NodeHandlerHelper";
import { StraightReplacementNodeHandler } from "./StraightReplacementNodeHandler";

export interface RangeHandlerOptions {
  start: number;
  end: number;
  // replacingLength?: number; // todo: implement
}

/**
 * Handler for deailing with a node that is going to have a descendant replaced based on the range.
 */
export class RangeHandler implements NodeHandler {
  readonly #compilerFactory: CompilerFactory;
  readonly #straightReplacementNodeHandler: StraightReplacementNodeHandler;
  readonly #helper: NodeHandlerHelper;
  readonly #start: number;
  readonly #end: number;
  #currentStack: ts.Node[] | undefined;
  #newStack: ts.Node[] | undefined;
  #pushCurrent: ((child: ts.Node) => void) | undefined;
  #pushNew: ((child: ts.Node) => void) | undefined;

  constructor(compilerFactory: CompilerFactory, opts: RangeHandlerOptions) {
    this.#helper = new NodeHandlerHelper(compilerFactory);
    this.#straightReplacementNodeHandler = new StraightReplacementNodeHandler(compilerFactory, this.#helper);
    this.#start = opts.start;
    this.#end = opts.end;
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
    if (currentKind === SyntaxKind.SyntaxList || ExtendedParser.hasParsedTokens(currentCompilerNode)) {
      const currentChildren = ExtendedParser.getCompilerChildren(currentCompilerNode, currentSourceFile);
      const newChildren = ExtendedParser.getCompilerChildren(newNode, newSourceFile);
      this.#handleChildRange(currentChildren, 0, currentChildren.length, newChildren, 0, newChildren.length, currentSourceFile, newSourceFile);
    } else if (hasParsedCommentChildren(currentCompilerNode, currentSourceFile)) {
      const currentChildren = ExtendedParser.getCompilerForEachChildrenWithJsDoc(currentCompilerNode, currentSourceFile);
      const newChildren = ExtendedParser.getCompilerForEachChildrenWithJsDoc(newNode, newSourceFile);
      this.#handleChildRange(currentChildren, 0, currentChildren.length, newChildren, 0, newChildren.length, currentSourceFile, newSourceFile);
    } else {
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

      this.#handleChildRange(
        currentStack,
        currentBase,
        currentStack.length - currentBase,
        newStack!,
        newBase,
        newStack!.length - newBase,
        currentSourceFile,
        newSourceFile,
      );

      currentStack.length = currentBase;
      newStack!.length = newBase;
    }

    this.#compilerFactory.replaceCompilerNode(currentNode, newNode);
  }

  #handleUnwrappedSyntaxList(currentNode: ts.SyntaxList, newNode: ts.Node, currentSourceFile: ts.SourceFile, newSourceFile: ts.SourceFile) {
    const currentChildren = ExtendedParser.getCompilerChildren(currentNode, currentSourceFile);
    const newChildren = ExtendedParser.getCompilerChildren(newNode, newSourceFile);
    this.#handleChildRange(currentChildren, 0, currentChildren.length, newChildren, 0, newChildren.length, currentSourceFile, newSourceFile);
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
    const currentEnd = currentOffset + currentLength;
    const newEnd = newOffset + newLength;
    const start = this.#start;
    const end = this.#end;
    let currentIndex = currentOffset;
    let newIndex = newOffset;

    // get the first child
    while (currentIndex < currentEnd && newIndex < newEnd && newChildren[newIndex].end <= start)
      this.#straightReplacementNodeHandler.handleCompilerNode(currentChildren[currentIndex++], newChildren[newIndex++], currentSourceFile, newSourceFile);

    // go down into the children if before the node or in a surrounding node
    while (currentIndex < currentEnd && newIndex < newEnd) {
      const currentChild = currentChildren[currentIndex];
      const newChild = newChildren[newIndex];
      const currentChildStart = currentChild.getStart(currentSourceFile);
      if (
        currentChildStart < start
        || (currentChildStart === start && newChild.end > end)
        || (currentChild.kind === ts.SyntaxKind.SyntaxList && currentChild.pos <= start && newChild.end > end)
      ) {
        currentIndex++;
        newIndex++;
        this.#handleCompilerNode(currentChild, newChild, currentSourceFile, newSourceFile);
      } else {
        break;
      }
    }

    // skip over the new children while they're within the range
    while (newIndex < newEnd && newChildren[newIndex].end <= end)
      newIndex++;

    // handle the rest
    while (currentIndex < currentEnd) {
      if (newIndex >= newEnd)
        throw new errors.InvalidOperationError("Cannot get the next when at the end of the iterator.");
      this.#straightReplacementNodeHandler.handleCompilerNode(currentChildren[currentIndex++], newChildren[newIndex++], currentSourceFile, newSourceFile);
    }

    // ensure all new children were handled too
    if (newIndex < newEnd)
      throw new Error("Error replacing tree: Should not have children left over.");
  }
}
