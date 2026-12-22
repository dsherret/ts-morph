import { ts } from "@ts-morph/common";
import { JSDocTag } from "./JSDocTag";

/** JS doc overload tag. */
export class JSDocOverloadTag extends JSDocTag<ts.JSDocOverloadTag> {
  /**
   * Gets the type expression signature node of the JS doc overload tag.
   */
  getTypeExpression() {
    return this._getNodeFromCompilerNode(this.compilerNode.typeExpression as ts.JSDocSignature);
  }
}
