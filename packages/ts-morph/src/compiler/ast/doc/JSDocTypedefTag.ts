import { errors, ts } from "@ts-morph/common";
import { JSDocTag } from "./JSDocTag";

/**
 * JS doc type def tag node.
 */
export class JSDocTypedefTag extends JSDocTag<ts.JSDocTypedefTag> {
  /**
   * Gets the name of the JS doc typedef tag if it exists.
   */
  getName() {
    return this.getNameNode()?.getText();
  }

  /**
   * Gets the name of the JS doc typedef tag or throws if it doesn't exist.
   */
  getNameOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getName(), message ?? "Expected to find a name.", this);
  }

  /**
   * Gets the name node of the JS doc typedef tag if it exists.
   */
  getNameNode() {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.name);
  }

  /**
   * Gets the name node of the JS doc typedef tag or throws if it doesn't exist.
   */
  getNameNodeOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getNameNode(), message ?? "Expected to find a name node.", this);
  }

  /**
   * Gets the full name of the JS doc typedef tag if it exists.
   */
  getFullName() {
    return this.getFullNameNode()?.getText();
  }

  /**
   * Gets the full name of the JS doc typedef tag or throws if it doesn't exist.
   */
  getFullNameOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getFullName(), message ?? "Expected to find a full name.", this);
  }

  /**
   * Gets the full name node of the JS doc typedef tag if it exists.
   */
  getFullNameNode() {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.fullName);
  }

  /**
   * Gets the full name node of the JS doc typedef tag or throws if it doesn't exist.
   */
  getFullNameNodeOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getFullNameNode(), message ?? "Expected to find a full name node.", this);
  }

  /**
   * Gets the type expression or type literal node of the JS doc typedef tag if it exists.
   */
  getTypeExpression() {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.typeExpression);
  }

  /**
   * Gets the type expression or type literal node of the JS doc typedef tag or throws if it doesn't exist.
   */
  getTypeExpressionOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getTypeExpression(), message ?? "Expected to find the JS doc tag's type expression.", this);
  }
}
