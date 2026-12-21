import { ts } from "@ts-morph/common";
import { WriterFunction } from "../../../types";
import { replaceTypeNodeChild } from "./helpers/typeNodeHelpers";
import { TypeNode } from "./TypeNode";

export class ArrayTypeNode extends TypeNode<ts.ArrayTypeNode> {
  /**
   * Gets the array type node's element type node.
   */
  getElementTypeNode(): TypeNode {
    return this._getNodeFromCompilerNode(this.compilerNode.elementType);
  }

  /**
   * Sets the array type node's element type.
   * @param textOrWriterFunction - Text or writer function to set the element type with.
   */
  setElementType(textOrWriterFunction: string | WriterFunction): this {
    replaceTypeNodeChild({
      parent: this,
      child: this.getElementTypeNode(),
      textOrWriterFunction,
      precedence: "postfix",
      disallowLineBreakAfter: true,
    });
    return this;
  }
}
