import { errors, KeyValueCache, SyntaxKind, ts } from "@ts-morph/common";
import { Node } from "../compiler";

/**
 * Extension of KeyValueCache that allows for "forget points."
 */
export class ForgetfulNodeCache extends KeyValueCache<ts.Node, Node> {
  readonly #forgetStack: Set<Node>[] = [];

  getOrCreate<TCreate extends Node>(key: ts.Node, createFunc: () => TCreate) {
    return super.getOrCreate(key, () => {
      const node = createFunc();
      if (this.#forgetStack.length > 0)
        this.#forgetStack[this.#forgetStack.length - 1].add(node);
      return node;
    });
  }

  setForgetPoint() {
    this.#forgetStack.push(new Set());
  }

  forgetLastPoint() {
    const nodes = this.#forgetStack.pop();
    if (nodes != null)
      this.#forgetNodes(nodes.values());
  }

  rememberNode(node: Node) {
    if (node.wasForgotten())
      throw new errors.InvalidOperationError("Cannot remember a node that was removed or forgotten.");

    let wasInForgetStack = false;
    for (const stackItem of this.#forgetStack) {
      if (stackItem.delete(node)) {
        wasInForgetStack = true;
        break;
      }
    }

    if (wasInForgetStack)
      this.#rememberParentOfNode(node);

    return wasInForgetStack;
  }

  /**
   * Ensures a parent node (and its ancestors) live at least as long in the forget stack as a child node.
   */
  syncParentForgetPoint(parent: Node, child: Node) {
    if (this.#forgetStack.length === 0)
      return;

    const childFrameIndex = this.#getForgetFrameIndex(child);
    let current: Node | undefined = parent;
    while (current != null) {
      const currentFrameIndex = this.#getForgetFrameIndex(current);
      if (currentFrameIndex <= childFrameIndex)
        break;

      this.#forgetStack[currentFrameIndex].delete(current);
      if (childFrameIndex >= 0)
        this.#forgetStack[childFrameIndex].add(current);

      current = current._getParentSyntaxListIfWrapped() || current.getParent();
    }
  }

  clear() {
    super.clear();
    this.#forgetStack.length = 0;
  }

  #getForgetFrameIndex(node: Node) {
    for (let i = 0; i < this.#forgetStack.length; i++) {
      if (this.#forgetStack[i].has(node))
        return i;
    }
    return -1;
  }

  #rememberParentOfNode(node: Node) {
    const parent = node.getParentSyntaxList() || node.getParent();
    if (parent != null)
      this.rememberNode(parent);
  }

  #forgetNodes(nodes: IterableIterator<Node>) {
    for (const node of nodes) {
      if (node.wasForgotten() || node.getKind() === SyntaxKind.SourceFile)
        continue;
      node._forgetOnlyThis();
    }
  }
}
