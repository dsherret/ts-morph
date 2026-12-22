import { errors, ts } from "@ts-morph/common";
import { Node } from "../../compiler";
import { ExtendedParser } from "../../compiler/ast/utils";
import { CompilerFactory } from "../../factories";
import { NodeHandler } from "./NodeHandler";
import { NodeHandlerHelper } from "./NodeHandlerHelper";
import { StraightReplacementNodeHandler } from "./StraightReplacementNodeHandler";

export interface DefaultParentHandlerOptions {
  childCount: number;
  childIndex?: number;
  isFirstChild?: (currentNode: ts.Node, newNode: ts.Node) => boolean;
  replacingNodes?: Node[];
  customMappings?: (newParentNode: ts.Node) => { currentNode: Node; newNode: ts.Node }[];
}

/**
 * Handler for deailing with a parent that is going to have a child replaced.
 */
export class DefaultParentHandler implements NodeHandler {
  readonly #compilerFactory: CompilerFactory;
  readonly #straightReplacementNodeHandler: StraightReplacementNodeHandler;
  readonly #helper: NodeHandlerHelper;
  readonly #childCount: number;
  readonly #childIndex: number | undefined;
  readonly #isFirstChild: ((currentNode: ts.Node, newNode: ts.Node) => boolean) | undefined;
  #singleReplacingNode: ts.Node | undefined;
  readonly #replacingNodes: Set<ts.Node> | undefined;
  readonly #customMappings?: (newParentNode: ts.Node) => { currentNode: Node; newNode: ts.Node }[];

  constructor(compilerFactory: CompilerFactory, opts: DefaultParentHandlerOptions) {
    this.#helper = new NodeHandlerHelper(compilerFactory);
    this.#straightReplacementNodeHandler = new StraightReplacementNodeHandler(compilerFactory, this.#helper);
    this.#childCount = opts.childCount;
    this.#childIndex = opts.childIndex;
    this.#isFirstChild = opts.isFirstChild;
    const replacingNodes = opts.replacingNodes;
    if (replacingNodes != null && replacingNodes.length > 0) {
      if (replacingNodes.length === 1)
        this.#singleReplacingNode = replacingNodes[0].compilerNode;
      else {
        const set = new Set<ts.Node>();
        for (let i = 0; i < replacingNodes.length; i++)
          set.add(replacingNodes[i].compilerNode);
        this.#replacingNodes = set;
      }
    }
    this.#customMappings = opts.customMappings;
    this.#compilerFactory = compilerFactory;
  }

  handleNode(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile) {
    const currentSourceFile = currentNode._sourceFile.compilerNode;
    const currentChildren = ExtendedParser.getCompilerChildren(currentNode.compilerNode, currentSourceFile);
    const newChildren = ExtendedParser.getCompilerChildren(newNode, newSourceFile);
    const currentLen = currentChildren.length;
    const newLen = newChildren.length;
    let currentIndex = 0;
    let newIndex = 0;
    let count = this.#childCount;

    // handle any custom mappings
    this.#handleCustomMappings(newNode);

    // get the first child
    if (this.#childIndex != null) {
      const stopIndex = Math.min(this.#childIndex, currentLen, newLen);
      while (currentIndex < stopIndex) {
        this.#straightReplacementNodeHandler.handleCompilerNode(
          currentChildren[currentIndex++],
          newChildren[newIndex++],
          currentSourceFile,
          newSourceFile,
        );
      }
    } else if (this.#isFirstChild != null) {
      while (currentIndex < currentLen && newIndex < newLen && !this.#isFirstChild(currentChildren[currentIndex], newChildren[newIndex])) {
        this.#straightReplacementNodeHandler.handleCompilerNode(
          currentChildren[currentIndex++],
          newChildren[newIndex++],
          currentSourceFile,
          newSourceFile,
        );
      }
    }

    // try replacing any nodes
    if (this.#singleReplacingNode != null || this.#replacingNodes != null) {
      while (currentIndex < currentLen && this.#tryReplaceNode(currentChildren[currentIndex], currentSourceFile))
        currentIndex++;
    }

    // add or remove the items
    if (count > 0) {
      if (newIndex + count > newLen)
        throw new errors.InvalidOperationError("Cannot get the next when at the end of the iterator.");
      newIndex += count;
    } else if (count < 0) {
      while (count < 0) {
        if (currentIndex >= currentLen)
          throw new errors.InvalidOperationError("Cannot get the next when at the end of the iterator.");
        this.#helper.forgetNodeIfNecessary(currentChildren[currentIndex++], currentSourceFile);
        count++;
      }
    }

    // handle the rest
    while (currentIndex < currentLen) {
      if (newIndex >= newLen)
        throw new errors.InvalidOperationError("Cannot get the next when at the end of the iterator.");
      this.#straightReplacementNodeHandler.handleCompilerNode(
        currentChildren[currentIndex++],
        newChildren[newIndex++],
        currentSourceFile,
        newSourceFile,
      );
    }

    // ensure all new children were handled too
    if (newIndex < newLen)
      throw new Error("Error replacing tree: Should not have children left over.");

    this.#compilerFactory.replaceCompilerNode(currentNode, newNode);
  }

  #handleCustomMappings(newParentNode: ts.Node) {
    if (this.#customMappings == null)
      return;
    const customMappings = this.#customMappings(newParentNode);

    for (const mapping of customMappings)
      this.#compilerFactory.replaceCompilerNode(mapping.currentNode, mapping.newNode);
  }

  #tryReplaceNode(currentCompilerNode: ts.Node, currentSourceFile: ts.SourceFile) {
    if (this.#singleReplacingNode != null) {
      if (currentCompilerNode !== this.#singleReplacingNode)
        return false;
      this.#singleReplacingNode = undefined;
      this.#helper.forgetNodeIfNecessary(currentCompilerNode, currentSourceFile);
      return true;
    }

    if (this.#replacingNodes == null || this.#replacingNodes.size === 0)
      return false;
    if (!this.#replacingNodes.delete(currentCompilerNode))
      return false;

    this.#helper.forgetNodeIfNecessary(currentCompilerNode, currentSourceFile);
    return true;
  }
}
