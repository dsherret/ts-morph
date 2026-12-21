import { errors, ts } from "@ts-morph/common";
import { getCompilerNodeText } from "../name/helpers/compilerNodeNameHelpers";
import { JSDocTag } from "./JSDocTag";

/**
 * JS doc callback tag node.
 */
export class JSDocCallbackTag extends JSDocTag<ts.JSDocCallbackTag> {
  /**
   * Gets the name of the JS doc callback tag if it exists.
   */
  getName() {
    const name = this.compilerNode.name;
    return name != null ? getCompilerNodeText(name, this._sourceFile.compilerNode) : undefined;
  }

  /**
   * Gets the name of the JS doc callback tag or throws if it doesn't exist.
   */
  getNameOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getName(), message ?? "Expected to find a name.", this);
  }

  /**
   * Gets the name node of the JS doc callback tag if it exists.
   */
  getNameNode() {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.name);
  }

  /**
   * Gets the name node of the JS doc callback tag or throws if it doesn't exist.
   */
  getNameNodeOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getNameNode(), message ?? "Expected to find a name node.", this);
  }

  /**
   * Gets the full name of the JS doc callback tag if it exists.
   */
  getFullName() {
    const fullName = this.compilerNode.fullName;
    return fullName != null ? getCompilerNodeText(fullName, this._sourceFile.compilerNode) : undefined;
  }

  /**
   * Gets the full name of the JS doc callback tag or throws if it doesn't exist.
   */
  getFullNameOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getFullName(), message ?? "Expected to find a full name.", this);
  }

  /**
   * Gets the full name node of the JS doc callback tag if it exists.
   */
  getFullNameNode() {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.fullName);
  }

  /**
   * Gets the full name node of the JS doc callback tag or throws if it doesn't exist.
   */
  getFullNameNodeOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getFullNameNode(), message ?? "Expected to find a full name node.", this);
  }

  /**
   * Gets the type expression signature node of the JS doc callback tag.
   */
  getTypeExpression() {
    return this._getNodeFromCompilerNode(this.compilerNode.typeExpression);
  }
}
