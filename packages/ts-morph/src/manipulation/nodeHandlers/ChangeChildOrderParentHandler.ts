import { errors, SyntaxKind, ts } from "@ts-morph/common";
import { Node } from "../../compiler";
import { CompilerFactory } from "../../factories";
import { NodeHandler } from "./NodeHandler";
import { NodeHandlerHelper } from "./NodeHandlerHelper";
import { StraightReplacementNodeHandler } from "./StraightReplacementNodeHandler";

export interface ChangeChildOrderParentHandlerOptions {
  oldIndex: number;
  newIndex: number;
  isCommaSeparated?: boolean;
}

/**
 * Node handler for dealing with a parent who has a child that will change order.
 */
export class ChangeChildOrderParentHandler implements NodeHandler {
  readonly #compilerFactory: CompilerFactory;
  readonly #straightReplacementNodeHandler: NodeHandler;
  readonly #helper: NodeHandlerHelper;
  readonly #oldIndex: number;
  readonly #newIndex: number;
  readonly #isCommaSeparated: boolean;

  constructor(compilerFactory: CompilerFactory, opts: ChangeChildOrderParentHandlerOptions) {
    this.#straightReplacementNodeHandler = new StraightReplacementNodeHandler(compilerFactory);
    this.#helper = new NodeHandlerHelper(compilerFactory);
    this.#oldIndex = opts.oldIndex;
    this.#newIndex = opts.newIndex;
    this.#isCommaSeparated = opts.isCommaSeparated ?? false;
    this.#compilerFactory = compilerFactory;
  }

  handleNode(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile) {
    const [currentChildren, newChildren] = this.#helper.getCompilerChildren(currentNode, newNode, newSourceFile);

    if (this.#isCommaSeparated) {
      const currentNonCommaChildren = currentChildren.filter(c => c.kind !== SyntaxKind.CommaToken);
      const newNonCommaChildren = newChildren.filter(c => c.kind !== SyntaxKind.CommaToken);
      const currentNonCommaInNewOrder = this.#getChildrenInNewOrder(currentNonCommaChildren);

      errors.throwIfNotEqual(newNonCommaChildren.length, currentNonCommaInNewOrder.length, "New children length should match the old children length.");

      for (let i = 0; i < newNonCommaChildren.length; i++)
        this.#helper.handleForValues(this.#straightReplacementNodeHandler, currentNonCommaInNewOrder[i], newNonCommaChildren[i], newSourceFile);

      const currentCommas = currentChildren.filter(c => c.kind === SyntaxKind.CommaToken);
      const newCommas = newChildren.filter(c => c.kind === SyntaxKind.CommaToken);
      const sharedCommaCount = Math.min(currentCommas.length, newCommas.length);
      for (let i = 0; i < sharedCommaCount; i++)
        this.#helper.handleForValues(this.#straightReplacementNodeHandler, currentCommas[i], newCommas[i], newSourceFile);
      for (let i = sharedCommaCount; i < currentCommas.length; i++)
        this.#helper.forgetNodeIfNecessary(currentCommas[i]);
    } else {
      const currentChildrenInNewOrder = this.#getChildrenInNewOrder(currentChildren);

      errors.throwIfNotEqual(newChildren.length, currentChildrenInNewOrder.length, "New children length should match the old children length.");

      for (let i = 0; i < newChildren.length; i++)
        this.#helper.handleForValues(this.#straightReplacementNodeHandler, currentChildrenInNewOrder[i], newChildren[i], newSourceFile);
    }

    this.#compilerFactory.replaceCompilerNode(currentNode, newNode);
  }

  #getChildrenInNewOrder(children: readonly ts.Node[]) {
    const result = [...children];
    const movingNode = result.splice(this.#oldIndex, 1)[0];
    result.splice(this.#newIndex, 0, movingNode);
    return result;
  }
}
