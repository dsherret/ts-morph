import { ts } from "@ts-morph/common";
import { WriterFunction } from "../../../types";
import { replaceTypeNodeChild } from "./helpers/typeNodeHelpers";
import { TypeNode } from "./TypeNode";

export class RestTypeNode extends TypeNode<ts.RestTypeNode> {
  /** Gets the rest type node's inner type. */
  getTypeNode() {
    return this._getNodeFromCompilerNode(this.compilerNode.type);
  }

  /**
   * Sets the rest type node's inner type.
   * @param textOrWriterFunction - Text or writer function to set the type with.
   */
  setType(textOrWriterFunction: string | WriterFunction): this {
    replaceTypeNodeChild({
      parent: this,
      child: this.getTypeNode(),
      textOrWriterFunction,
      precedence: "none",
    });
    return this;
  }
}
