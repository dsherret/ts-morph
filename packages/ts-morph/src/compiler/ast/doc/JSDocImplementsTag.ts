import { ts } from "@ts-morph/common";
import { JSDocTag } from "./JSDocTag";

/**
 * JS doc implements tag node.
 */
export class JSDocImplementsTag extends JSDocTag<ts.JSDocImplementsTag> {
  /**
   * Gets the class expression with type arguments of the JS doc implements tag.
   */
  getClass() {
    return this._getNodeFromCompilerNode(this.compilerNode.className);
  }
}
