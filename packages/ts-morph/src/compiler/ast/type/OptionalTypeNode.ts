import { ts } from "@ts-morph/common";
import { WriterFunction } from "../../../types";
import { replaceTypeNodeChild } from "./helpers/typeNodeHelpers";
import { TypeNode } from "./TypeNode";

export class OptionalTypeNode extends TypeNode<ts.OptionalTypeNode> {
  /** Gets the optional type node's inner type. */
  getTypeNode() {
    return this._getNodeFromCompilerNode(this.compilerNode.type);
  }

  /**
   * Sets the optional type node's inner type.
   * @param textOrWriterFunction - Text or writer function to set the type with.
   */
  setType(textOrWriterFunction: string | WriterFunction): this {
    replaceTypeNodeChild({
      parent: this,
      child: this.getTypeNode(),
      textOrWriterFunction,
      precedence: "postfix",
      disallowLineBreakAfter: true,
    });
    return this;
  }
}
