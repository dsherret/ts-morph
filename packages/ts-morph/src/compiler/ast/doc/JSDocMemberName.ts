import { ts } from "@ts-morph/common";
import { EntityName } from "../aliases";
import { Node } from "../common";
import { Identifier } from "../name";

/**
 * JS doc member name node.
 */
export class JSDocMemberName extends Node<ts.JSDocMemberName> {
  /**
   * Gets the left side of the JS doc member name.
   */
  getLeft(): EntityName | JSDocMemberName {
    return this._getNodeFromCompilerNode(this.compilerNode.left);
  }

  /**
   * Gets the right identifier of the JS doc member name.
   */
  getRight(): Identifier {
    return this._getNodeFromCompilerNode(this.compilerNode.right);
  }
}
