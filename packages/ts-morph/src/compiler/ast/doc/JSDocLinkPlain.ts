import { errors, ts } from "@ts-morph/common";
import { Node } from "../common";

/**
 * JS doc link plain node.
 */
export class JSDocLinkPlain extends Node<ts.JSDocLinkPlain> {
  /**
   * Gets the name of the JS doc link plain if it exists.
   */
  getName() {
    return this.getNameNode()?.getText();
  }

  /**
   * Gets the name of the JS doc link plain or throws if it doesn't exist.
   */
  getNameOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getName(), message ?? "Expected to find a name.", this);
  }

  /**
   * Gets the name node of the JS doc link plain if it exists.
   */
  getNameNode() {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.name);
  }

  /**
   * Gets the name node of the JS doc link plain or throws if it doesn't exist.
   */
  getNameNodeOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getNameNode(), message ?? "Expected to find a name node.", this);
  }

  /**
   * Gets the link text following the target name.
   */
  getLinkText() {
    return this.compilerNode.text;
  }
}
