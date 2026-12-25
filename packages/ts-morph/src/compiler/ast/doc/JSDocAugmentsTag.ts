import { ts } from "@ts-morph/common";
import { JSDocTag } from "./JSDocTag";

/**
 * JS doc augments tag node.
 */
export class JSDocAugmentsTag extends JSDocTag<ts.JSDocAugmentsTag> {
  /**
   * Gets the class expression with type arguments of the JS doc augments tag.
   */
  getClass() {
    return this._getNodeFromCompilerNode(this.compilerNode.className);
  }
}
