import { ts } from "@ts-morph/common";
import { WriterFunction } from "../../../types";
import { EntityName } from "../aliases";
import { ChildOrderableNode } from "../base";
import { replaceEntityNameChild } from "./helpers/typeNodeHelpers";
import { NodeWithTypeArguments } from "./TypeNode";

export const TypeReferenceNodeBase = ChildOrderableNode(NodeWithTypeArguments);
export class TypeReferenceNode extends TypeReferenceNodeBase<ts.TypeReferenceNode> {
  /**
   * Gets the type name.
   */
  getTypeName(): EntityName {
    return this._getNodeFromCompilerNode(this.compilerNode.typeName);
  }

  /**
   * Sets the type name.
   * @param textOrWriterFunction - Text or writer function to set the type name with.
   */
  setTypeName(textOrWriterFunction: string | WriterFunction): this {
    replaceEntityNameChild(this, this.getTypeName(), textOrWriterFunction, this.compilerNode.typeArguments != null);
    return this;
  }
}
