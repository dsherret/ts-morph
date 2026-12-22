import { ts } from "@ts-morph/common";
import { Node } from "../../compiler";
import { CompilerFactory } from "../../factories";
import { NodeHandler } from "./NodeHandler";
import { StraightReplacementNodeHandler } from "./StraightReplacementNodeHandler";

/**
 * Replacement handler that tries to find the parents.
 */
export class ParentFinderReplacementNodeHandler extends StraightReplacementNodeHandler {
  readonly #changingParent: Node;
  readonly #parentNodeHandler: NodeHandler;
  #foundParent = false;

  constructor(compilerFactory: CompilerFactory, parentNodeHandler: NodeHandler, changingParent: Node) {
    super(compilerFactory);
    this.#parentNodeHandler = parentNodeHandler;
    this.#changingParent = changingParent;
  }

  handleNode(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile) {
    if (
      !this.#foundParent
      && currentNode === this.#changingParent
      && newNode.pos === currentNode.getPos()
      && newNode.kind === currentNode.getKind()
    ) {
      this.#foundParent = true; // don't bother checking for the parent once it's found
      this.#parentNodeHandler.handleNode(currentNode, newNode, newSourceFile);
    } else {
      super.handleNode(currentNode, newNode, newSourceFile);
    }
  }
}
