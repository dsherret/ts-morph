import { errors, ts } from "@ts-morph/common";
import { JSDocType } from "./JSDocType";

/**
 * JS doc signature node.
 */
export class JSDocSignature extends JSDocType<ts.JSDocSignature> {
  /**
   * Gets the type node of the JS doc signature if it exists.
   */
  getTypeNode() {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.type);
  }

  /**
   * Gets the type node of the JS doc signature or throws if it doesn't exist.
   */
  getTypeNodeOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getTypeNode(), message ?? "Expected to find a JS doc signature type node.", this);
  }

  /**
   * Gets the type parameters of the JS doc signature.
   */
  getTypeParameters() {
    return this.compilerNode.typeParameters?.map(p => this._getNodeFromCompilerNode(p)) ?? [];
  }

  /**
   * Gets the parameters of the JS doc signature.
   */
  getParameters() {
    return this.compilerNode.parameters.map(p => this._getNodeFromCompilerNode(p));
  }
}
