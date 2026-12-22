import { errors, ts } from "@ts-morph/common";
import { JSDocType } from "./JSDocType";

/**
 * JS doc type literal.
 */
export class JSDocTypeLiteral extends JSDocType<ts.JSDocTypeLiteral> {
  /** Gets if it's an array type. */
  isArrayType() {
    return this.compilerNode.isArrayType;
  }

  /** Gets the JS doc property tags if they exist. */
  getPropertyTags() {
    const rawTags = this.compilerNode.jsdocPropertyTags;
    if (rawTags == null)
      return undefined;
    // tsgo's RemoteNode decodes jsdocPropertyTags as a single child node rather than a list,
    // so walk forEachChild to retrieve all tags while synthetic nodes already hold an array
    if (Array.isArray(rawTags))
      return rawTags.map(t => this._getNodeFromCompilerNode(t as ts.JSDocPropertyTag | ts.JSDocParameterTag));
    const tags: (ts.JSDocPropertyTag | ts.JSDocParameterTag)[] = [];
    this.compilerNode.forEachChild(child => {
      tags.push(child as ts.JSDocPropertyTag | ts.JSDocParameterTag);
    });
    return tags.map(t => this._getNodeFromCompilerNode(t));
  }

  /** Gets the JS doc property tags or throws if they don't exist. */
  getPropertyTagsOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getPropertyTags(), message ?? "Expected to find JS doc property tags.", this);
  }
}
