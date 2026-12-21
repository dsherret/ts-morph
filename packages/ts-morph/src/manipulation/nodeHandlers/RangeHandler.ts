import { errors, ts } from "@ts-morph/common";
import { Node } from "../../compiler";
import { CommentNodeParser, ExtendedParser } from "../../compiler/ast/utils";
import { CompilerFactory } from "../../factories";
import { NodeHandler } from "./NodeHandler";
import { NodeHandlerHelper } from "./NodeHandlerHelper";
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
  // private readonly replacingLength: number | undefined;

  constructor(compilerFactory: CompilerFactory, opts: RangeHandlerOptions) {
    this.#helper = new NodeHandlerHelper(compilerFactory);
    this.#straightReplacementNodeHandler = new StraightReplacementNodeHandler(compilerFactory, this.#helper);
    this.#start = opts.start;
    this.#end = opts.end;
    // this.replacingLength = opts.replacingLength;
    this.#compilerFactory = compilerFactory;
  }

  handleNode(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile) {
    const currentCompilerNode = currentNode.compilerNode;
    const currentSourceFile = currentNode._sourceFile.compilerNode;

    if (ExtendedParser.hasParsedTokens(currentCompilerNode)) {
      const currentChildren = ExtendedParser.getCompilerChildren(currentCompilerNode, currentSourceFile);
      const newChildren = ExtendedParser.getCompilerChildren(newNode, newSourceFile);
      this.#handleChildRange(currentChildren, 0, currentChildren.length, newChildren, 0, newChildren.length, currentSourceFile, newSourceFile);
    } else if (CommentNodeParser.shouldParseChildren(currentCompilerNode) || CommentNodeParser.shouldParseChildren(newNode)) {
      const currentChildren = ExtendedParser.getCompilerForEachChildrenWithJsDoc(currentCompilerNode, currentSourceFile);
      const newChildren = ExtendedParser.getCompilerForEachChildrenWithJsDoc(newNode, newSourceFile);
      this.#handleChildRange(currentChildren, 0, currentChildren.length, newChildren, 0, newChildren.length, currentSourceFile, newSourceFile);
    } else {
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

    this.#compilerFactory.replaceCompilerNode(currentNode, newNode);
  }

  handleUnwrappedSyntaxList(currentNode: ts.SyntaxList, newNode: ts.Node, currentSourceFile: ts.SourceFile, newSourceFile: ts.SourceFile) {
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
    let currentIndex = currentOffset;
    let newIndex = newOffset;

    // get the first child
    while (currentIndex < currentEnd && newIndex < newEnd && newChildren[newIndex].end <= this.#start)
      this.#straightReplace(currentChildren[currentIndex++], newChildren[newIndex++], currentSourceFile, newSourceFile);

    // go down into the children if before the node or in a surrounding node
    while (currentIndex < currentEnd && newIndex < newEnd) {
      const currentChild = currentChildren[currentIndex];
      const newChild = newChildren[newIndex];
      const currentChildStart = currentChild.getStart(currentSourceFile);
      if (
        currentChildStart < this.#start
        || (currentChildStart === this.#start && newChild.end > this.#end)
        || (currentChild.kind === ts.SyntaxKind.SyntaxList && currentChild.getFullStart() <= this.#start && newChild.end > this.#end)
      ) {
        currentIndex++;
        newIndex++;
        this.#rangeHandlerReplace(currentChild, newChild, currentSourceFile, newSourceFile);
      } else {
        break;
      }
    }

    // skip over the new children while they're within the range
    while (newIndex < newEnd && newChildren[newIndex].end <= this.#end)
      newIndex++;

    // handle the rest
    while (currentIndex < currentEnd) {
      if (newIndex >= newEnd)
        throw new errors.InvalidOperationError("Cannot get the next when at the end of the iterator.");
      this.#straightReplace(currentChildren[currentIndex++], newChildren[newIndex++], currentSourceFile, newSourceFile);
    }

    // ensure all new children were handled too
    if (newIndex < newEnd)
      throw new Error("Error replacing tree: Should not have children left over.");
  }

  #straightReplace(currentNode: ts.Node, nextNode: ts.Node, currentSourceFile: ts.SourceFile, newSourceFile: ts.SourceFile) {
    this.#helper.handleForValues(this.#straightReplacementNodeHandler, currentNode, nextNode, newSourceFile, currentSourceFile);
  }

  #rangeHandlerReplace(currentNode: ts.Node, nextNode: ts.Node, currentSourceFile: ts.SourceFile, newSourceFile: ts.SourceFile) {
    this.#helper.handleForValues(this, currentNode, nextNode, newSourceFile, currentSourceFile);
  }
}
