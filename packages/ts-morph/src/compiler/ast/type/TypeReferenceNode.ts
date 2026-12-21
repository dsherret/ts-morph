import { ts } from "@ts-morph/common";
import { EntityName } from "../aliases";
import { ChildOrderableNode } from "../base";
import { NodeWithTypeArguments } from "./TypeNode";

export const TypeReferenceNodeBase = ChildOrderableNode(NodeWithTypeArguments);
export class TypeReferenceNode extends TypeReferenceNodeBase<ts.TypeReferenceNode> {
  /**
   * Gets the type name.
   */
  getTypeName(): EntityName {
    return this._getNodeFromCompilerNode(this.compilerNode.typeName);
  }
}
