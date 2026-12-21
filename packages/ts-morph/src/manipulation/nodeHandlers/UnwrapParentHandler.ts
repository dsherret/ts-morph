import { errors, ts } from "@ts-morph/common";
import { Node } from "../../compiler";
import { ExtendedParser } from "../../compiler/ast/utils";
import { CompilerFactory } from "../../factories";
import { NodeHandler } from "./NodeHandler";
import { NodeHandlerHelper } from "./NodeHandlerHelper";
import { StraightReplacementNodeHandler } from "./StraightReplacementNodeHandler";

/**
 * Parent handler used to unwrap a node.
 */
export class UnwrapParentHandler implements NodeHandler {
  readonly #childIndex: number;
  readonly #compilerFactory: CompilerFactory;
  readonly #straightReplacementNodeHandler: StraightReplacementNodeHandler;
  readonly #helper: NodeHandlerHelper;

  constructor(compilerFactory: CompilerFactory, childIndex: number) {
    this.#helper = new NodeHandlerHelper(compilerFactory);
    this.#straightReplacementNodeHandler = new StraightReplacementNodeHandler(compilerFactory, this.#helper);
    this.#compilerFactory = compilerFactory;
    this.#childIndex = childIndex;
  }

  handleNode(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile) {
    const currentSourceFile = currentNode._sourceFile.compilerNode;
    const currentChildren = ExtendedParser.getCompilerChildren(currentNode.compilerNode, currentSourceFile);
    const newChildren = ExtendedParser.getCompilerChildren(newNode, newSourceFile);
    const currentLen = currentChildren.length;
    const newLen = newChildren.length;
    let currentIndex = 0;
    let newIndex = 0;

    // replace normally until reaching the first child
    while (currentIndex < currentLen && newIndex < newLen && currentIndex < this.#childIndex) {
      this.#helper.handleForValues(
        this.#straightReplacementNodeHandler,
        currentChildren[currentIndex++],
        newChildren[newIndex++],
        newSourceFile,
        currentSourceFile,
      );
    }

    if (currentIndex >= currentLen)
      throw new errors.InvalidOperationError("Cannot get the next when at the end of the iterator.");

    // the child syntax list's children should map to the newNodes next children
    const currentChild = this.#compilerFactory.getExistingNodeFromCompilerNode(currentChildren[currentIndex++])!;
    const childSyntaxList = currentChild.getChildSyntaxListOrThrow();
    const syntaxListChildren = ExtendedParser.getCompilerChildren(childSyntaxList.compilerNode, childSyntaxList._sourceFile.compilerNode);
    for (let i = 0; i < syntaxListChildren.length; i++) {
      if (newIndex >= newLen)
        throw new errors.InvalidOperationError("Cannot get the next when at the end of the iterator.");
      this.#helper.handleForValues(
        this.#straightReplacementNodeHandler,
        syntaxListChildren[i],
        newChildren[newIndex++],
        newSourceFile,
        currentSourceFile,
      );
    }

    // destroy all the current child's children except for the children of its child syntax list
    forgetNodesExceptChildSyntaxList(currentChild, childSyntaxList);

    // handle the rest
    while (currentIndex < currentLen) {
      if (newIndex >= newLen)
        throw new errors.InvalidOperationError("Cannot get the next when at the end of the iterator.");
      this.#helper.handleForValues(
        this.#straightReplacementNodeHandler,
        currentChildren[currentIndex++],
        newChildren[newIndex++],
        newSourceFile,
        currentSourceFile,
      );
    }

    // ensure all new children were handled too
    if (newIndex < newLen)
      throw new Error("Error replacing tree: Should not have children left over.");

    this.#compilerFactory.replaceCompilerNode(currentNode, newNode);
  }
}

function forgetNodesExceptChildSyntaxList(node: Node, childSyntaxList: Node) {
  if (node === childSyntaxList) {
    node._forgetOnlyThis();
    return;
  }

  for (const child of node._getChildrenInCacheIterator())
    forgetNodesExceptChildSyntaxList(child, childSyntaxList);

  node._forgetOnlyThis();
}
