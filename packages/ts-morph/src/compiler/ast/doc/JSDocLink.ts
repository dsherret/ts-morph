import { errors, ts } from "@ts-morph/common";
import { Node } from "../common";

/**
 * JS doc link node.
 */
export class JSDocLink extends Node<ts.JSDocLink> {
  /**
   * Gets the name of the JS doc link if it exists.
   */
  getName() {
    return this.getNameNode()?.getText();
  }

  /**
   * Gets the name of the JS doc link or throws if it doesn't exist.
   */
  getNameOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getName(), message ?? "Expected to find a name.", this);
  }

  /**
   * Gets the name node of the JS doc link if it exists.
   */
  getNameNode() {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.name);
  }

  /**
   * Gets the name node of the JS doc link or throws if it doesn't exist.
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
