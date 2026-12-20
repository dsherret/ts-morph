import { SyntaxKind, ts } from "@ts-morph/common";
import { WriterFunction } from "../../../types";
import { insertIntoUnionOrIntersectionType, removeFromUnionOrIntersectionType } from "./helpers/unionOrIntersectionTypeHelpers";
import { TypeNode } from "./TypeNode";

export class IntersectionTypeNode extends TypeNode<ts.IntersectionTypeNode> {
  /**
   * Gets the intersection type nodes.
   */
  getTypeNodes(): TypeNode[] {
    return this.compilerNode.types.map(t => this._getNodeFromCompilerNode(t));
  }

  /**
   * Adds a type node to the intersection type.
   * @param textOrWriterFunction - Text or writer function to add as a type node.
   * @param options - Options.
   */
  addTypeNode(textOrWriterFunction: string | WriterFunction, options?: { useNewLines?: boolean }): TypeNode {
    return this.addTypeNodes([textOrWriterFunction], options)[0];
  }

  /**
   * Adds type nodes to the intersection type.
   * @param textsOrWriterFunction - Texts or writer function to add as type nodes.
   * @param options - Options.
   */
  addTypeNodes(textsOrWriterFunction: ReadonlyArray<string | WriterFunction> | WriterFunction, options?: { useNewLines?: boolean }): TypeNode[] {
    return this.insertTypeNodes(this.compilerNode.types.length, textsOrWriterFunction, options);
  }

  /**
   * Inserts a type node into the intersection type.
   * @param index - Child index to insert at.
   * @param textOrWriterFunction - Text or writer function to insert as a type node.
   * @param options - Options.
   */
  insertTypeNode(index: number, textOrWriterFunction: string | WriterFunction, options?: { useNewLines?: boolean }): TypeNode {
    return this.insertTypeNodes(index, [textOrWriterFunction], options)[0];
  }

  /**
   * Inserts type nodes into the intersection type.
   * @param index - Child index to insert at.
   * @param textsOrWriterFunction - Texts or writer function to insert as type nodes.
   * @param options - Options.
   */
  insertTypeNodes(
    index: number,
    textsOrWriterFunction: ReadonlyArray<string | WriterFunction> | WriterFunction,
    options: { useNewLines?: boolean } = {},
  ): TypeNode[] {
    return insertIntoUnionOrIntersectionType(this, index, textsOrWriterFunction, options, SyntaxKind.AmpersandToken, "&");
  }

  /**
   * Removes a type node from the intersection type.
   * @param index - Index of the type node to remove.
   * @returns This intersection type node, or the remaining type node if the intersection is reduced to a single type.
   */
  removeTypeNode(index: number): TypeNode;
  /**
   * Removes a type node from the intersection type.
   * @param typeNode - Type node to remove.
   * @returns This intersection type node, or the remaining type node if the intersection is reduced to a single type.
   */
  removeTypeNode(typeNode: TypeNode): TypeNode;
  /** @internal */
  removeTypeNode(typeNodeOrIndex: TypeNode | number): TypeNode;
  removeTypeNode(typeNodeOrIndex: TypeNode | number): TypeNode {
    return removeFromUnionOrIntersectionType(this, typeNodeOrIndex, SyntaxKind.AmpersandToken, "an intersection");
  }
}
