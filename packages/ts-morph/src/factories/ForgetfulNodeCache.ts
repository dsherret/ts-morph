import { errors, SyntaxKind, ts } from "@ts-morph/common";
import { Node } from "../compiler";

/**
 * Node cache that supports "forget points."
 */
export class ForgetfulNodeCache {
  readonly #nodes = new Map<ts.Node, Node>();
  readonly #forgetStack: (Set<Node> | undefined)[] = [];

  has(key: ts.Node) {
    return this.#nodes.has(key);
  }

  get(key: ts.Node) {
    return this.#nodes.get(key);
  }

  set(key: ts.Node, value: Node) {
    this.#nodes.set(key, value);
  }

  setAndTrack(key: ts.Node, value: Node) {
    this.#nodes.set(key, value);
    const stackLen = this.#forgetStack.length;
    if (stackLen > 0)
      this.#trackNodeAt(value, stackLen - 1);
  }

  replaceKey(key: ts.Node, newKey: ts.Node) {
    const value = this.#nodes.get(key);
    if (value == null)
      throw new Error("Key not found.");
    this.#nodes.delete(key);
    this.#nodes.set(newKey, value);
  }

  removeByKey(key: ts.Node) {
    this.#nodes.delete(key);
  }

  getValues() {
    return this.#nodes.values();
  }

  getOrCreate<TCreate extends Node>(key: ts.Node, createFunc: () => TCreate) {
    let node = this.#nodes.get(key) as TCreate | undefined;
    if (node == null) {
      node = createFunc();
      this.setAndTrack(key, node);
    }
    return node;
  }

  trackNode(node: Node) {
    const stackLen = this.#forgetStack.length;
    if (stackLen > 0)
      this.#trackNodeAt(node, stackLen - 1);
  }

  setForgetPoint() {
    this.#forgetStack.push(undefined);
  }

  forgetLastPoint() {
    const nodes = this.#forgetStack.pop();
    if (nodes != null)
      this.#forgetNodes(nodes);
  }

  rememberNode(node: Node) {
    if (node.wasForgotten())
      throw new errors.InvalidOperationError("Cannot remember a node that was removed or forgotten.");

    let wasInForgetStack = false;
    for (let i = 0; i < this.#forgetStack.length; i++) {
      const stackItem = this.#forgetStack[i];
      if (stackItem != null && stackItem.delete(node)) {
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

      this.#forgetStack[currentFrameIndex]!.delete(current);
      if (childFrameIndex >= 0)
        this.#forgetStack[childFrameIndex]!.add(current);

      current = current._getParentSyntaxListIfWrapped() || current.getParent();
    }
  }

  clear() {
    this.#nodes.clear();
    this.#forgetStack.length = 0;
  }

  #trackNodeAt(node: Node, frameIndex: number) {
    let top = this.#forgetStack[frameIndex];
    if (top == null) {
      top = new Set();
      this.#forgetStack[frameIndex] = top;
    }
    top.add(node);
  }

  #getForgetFrameIndex(node: Node) {
    for (let i = 0; i < this.#forgetStack.length; i++) {
      const frame = this.#forgetStack[i];
      if (frame != null && frame.has(node))
        return i;
    }
    return -1;
  }

  #rememberParentOfNode(node: Node) {
    const parent = node.getParentSyntaxList() || node.getParent();
    if (parent != null)
      this.rememberNode(parent);
  }

  #forgetNodes(nodes: Set<Node>) {
    for (const node of nodes) {
      if (node.wasForgotten() || node.getKind() === SyntaxKind.SourceFile)
        continue;
      node._forgetOnlyThis();
    }
  }
}
