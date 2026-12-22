import { errors, ts } from "@ts-morph/common";
import { JSDocTag } from "./JSDocTag";

/**
 * JS doc "see" tag node.
 */
export class JSDocSeeTag extends JSDocTag<ts.JSDocSeeTag> {
  /**
   * Gets the name reference of the JS doc "see" tag if it exists.
   */
  getNameReference() {
    const result = this._getNodeFromCompilerNodeIfExists(this.compilerNode.nameExpression as ts.JSDocNameReference | undefined);
    // the compiler returns a zero-width name reference node when an empty @see tag is parsed
    if (result != null && result.getWidth() === 0)
      return undefined;
    return result;
  }

  /**
   * Gets the name reference of the JS doc "see" tag or throws if it doesn't exist.
   */
  getNameReferenceOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getNameReference(), message ?? "Expected to find a JS doc name reference.", this);
  }
}
