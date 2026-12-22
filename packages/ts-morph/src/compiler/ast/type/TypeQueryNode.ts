import { ts } from "@ts-morph/common";
import { WriterFunction } from "../../../types";
import { EntityName } from "../aliases";
import { replaceEntityNameChild } from "./helpers/typeNodeHelpers";
import { NodeWithTypeArguments } from "./TypeNode";

export class TypeQueryNode extends NodeWithTypeArguments<ts.TypeQueryNode> {
  /**
   * Gets the expression name.
   */
  getExprName(): EntityName {
    return this._getNodeFromCompilerNode(this.compilerNode.exprName);
  }

  /**
   * Sets the expression name.
   * @param textOrWriterFunction - Text or writer function to set the expression name with.
   */
  setExprName(textOrWriterFunction: string | WriterFunction): this {
    replaceEntityNameChild(this, this.getExprName(), textOrWriterFunction, this.compilerNode.typeArguments != null);
    return this;
  }
}
