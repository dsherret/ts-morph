import { ts } from "@ts-morph/common";
import { WriterFunction } from "../../../types";
import { replaceTypeNodeChild } from "./helpers/typeNodeHelpers";
import { TypeNode } from "./TypeNode";

export class IndexedAccessTypeNode extends TypeNode<ts.IndexedAccessTypeNode> {
  /**
   * Gets the indexed access type node's object type node.
   *
   * This is `MyObjectType` in `MyObjectType["myIndex"]`.
   */
  getObjectTypeNode(): TypeNode {
    return this._getNodeFromCompilerNode(this.compilerNode.objectType);
  }

  /**
   * Sets the indexed access type node's object type.
   * @param textOrWriterFunction - Text or writer function to set the object type with.
   */
  setObjectType(textOrWriterFunction: string | WriterFunction): this {
    replaceTypeNodeChild({
      parent: this,
      child: this.getObjectTypeNode(),
      textOrWriterFunction,
      precedence: "postfix",
      disallowLineBreakAfter: true,
    });
    return this;
  }

  /**
   * Gets the indexed access type node's index type node.
   *
   * This is `"myIndex"` in `MyObjectType["myIndex"]`.
   */
  getIndexTypeNode(): TypeNode {
    return this._getNodeFromCompilerNode(this.compilerNode.indexType);
  }

  /**
   * Sets the indexed access type node's index type.
   * @param textOrWriterFunction - Text or writer function to set the index type with.
   */
  setIndexType(textOrWriterFunction: string | WriterFunction): this {
    replaceTypeNodeChild({
      parent: this,
      child: this.getIndexTypeNode(),
      textOrWriterFunction,
      precedence: "none",
    });
    return this;
  }
}
