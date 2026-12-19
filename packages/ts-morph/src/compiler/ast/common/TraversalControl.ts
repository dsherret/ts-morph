import { ts } from "@ts-morph/common";

export interface ForEachDescendantTraversalControl {
  /**
   * Stops traversal.
   */
  stop(): void;
  /**
   * Skips traversal of the current node's descendants.
   * @remarks Has no effect when traversing in post-order because descendants are visited before the current node.
   */
  skip(): void;
  /**
   * Skips traversal of the current node, siblings, and all their descendants.
   * @remarks In post-order, skips remaining siblings and their descendants and continues to the parent node.
   */
  up(): void;
}

export interface TransformTraversalControl {
  /** Factory to create nodes with. */
  factory: ts.NodeFactory;
  /** Transformation context. */
  context: ts.TransformationContext;
  /**
   * The node currently being transformed.
   * @remarks Use the result of `.visitChildren()` instead before transforming if visiting the children.
   */
  currentNode: ts.Node;
  /**
   * Visits the children of the current node and returns a new node for the current node.
   */
  visitChildren(): ts.Node;
  /**
   * Returns a sentinel indicating that the current node should be removed.
   */
  remove(): TransformRemoveResult;
}

/**
 * Sentinel returned by `TransformTraversalControl#remove()` to remove the current node during `Node#transform()`.
 */
export interface TransformRemoveResult {
  readonly _transformRemoveResultBrand: undefined;
}

/** @internal */
export const transformRemoveResult: TransformRemoveResult = Object.freeze({
  _transformRemoveResultBrand: undefined,
});
