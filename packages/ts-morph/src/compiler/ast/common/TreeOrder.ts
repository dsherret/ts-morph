/**
 * Order to traverse a tree.
 */
export enum TreeOrder {
  /**
   * Visits a node before its descendants (parent before children).
   */
  Pre = "pre",
  /**
   * Visits a node after its descendants (children before parent).
   */
  Post = "post",
}
