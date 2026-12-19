import type { Node, NodeArray } from "./ast";
/**
 * Creates a deep clone of a node and its subtree, synthesizing new nodes for every child.
 * Every cloned node keeps the text range of the node it was cloned from, and the resulting
 * tree has fully set parent pointers.
 */
export declare function getSynthesizedDeepClone<T extends Node>(node: T): T;
export declare function getSynthesizedDeepClone<T extends Node>(node: T | undefined): T | undefined;
/**
 * Creates deep clones of a NodeArray and all its elements.
 */
export declare function getSynthesizedDeepClones<T extends Node>(nodes: NodeArray<T>): NodeArray<T>;
export declare function getSynthesizedDeepClones<T extends Node>(nodes: NodeArray<T> | undefined): NodeArray<T> | undefined;
