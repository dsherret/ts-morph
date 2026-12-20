import { errors, ts } from "@ts-morph/common";
import { getNotFoundErrorMessageForNameOrFindFunction } from "../../../utils";
import type { JSDocParameterTag } from "./JSDocParameterTag";
import type { JSDocPropertyTag } from "./JSDocPropertyTag";
import { JSDocType } from "./JSDocType";

/**
 * JS doc type literal.
 */
export class JSDocTypeLiteral extends JSDocType<ts.JSDocTypeLiteral> {
  /** Gets if it's an array type. */
  isArrayType() {
    return this.compilerNode.isArrayType;
  }

  /**
   * Gets a JS doc property tag by name or returns undefined if it doesn't exist.
   * @param name - Name of the property tag.
   */
  getPropertyTag(name: string): JSDocPropertyTag | JSDocParameterTag | undefined;
  /**
   * Gets a JS doc property tag by a find function or returns undefined if it doesn't exist.
   * @param findFunction - Function to use to find the property tag.
   */
  getPropertyTag(findFunction: (tag: JSDocPropertyTag | JSDocParameterTag) => boolean): JSDocPropertyTag | JSDocParameterTag | undefined;
  /** @internal */
  getPropertyTag(nameOrFindFunction: string | ((tag: JSDocPropertyTag | JSDocParameterTag) => boolean)): JSDocPropertyTag | JSDocParameterTag | undefined;
  getPropertyTag(nameOrFindFunction: string | ((tag: JSDocPropertyTag | JSDocParameterTag) => boolean)): JSDocPropertyTag | JSDocParameterTag | undefined {
    const propertyTags = this.getPropertyTags();
    if (propertyTags == null)
      return undefined;
    const findFunction = typeof nameOrFindFunction === "string"
      ? (tag: JSDocPropertyTag | JSDocParameterTag) => tag.getName() === nameOrFindFunction
      : nameOrFindFunction;
    return propertyTags.find(findFunction);
  }

  /**
   * Gets a JS doc property tag by name or throws if it doesn't exist.
   * @param name - Name of the property tag.
   * @param message - Optional error message.
   */
  getPropertyTagOrThrow(name: string, message?: string | (() => string)): JSDocPropertyTag | JSDocParameterTag;
  /**
   * Gets a JS doc property tag by a find function or throws if it doesn't exist.
   * @param findFunction - Function to use to find the property tag.
   * @param message - Optional error message.
   */
  getPropertyTagOrThrow(
    findFunction: (tag: JSDocPropertyTag | JSDocParameterTag) => boolean,
    message?: string | (() => string),
  ): JSDocPropertyTag | JSDocParameterTag;
  getPropertyTagOrThrow(
    nameOrFindFunction: string | ((tag: JSDocPropertyTag | JSDocParameterTag) => boolean),
    message?: string | (() => string),
  ): JSDocPropertyTag | JSDocParameterTag {
    return errors.throwIfNullOrUndefined(
      this.getPropertyTag(nameOrFindFunction),
      message ?? (() => getNotFoundErrorMessageForNameOrFindFunction("JS doc property tag", nameOrFindFunction)),
      this,
    );
  }

  /** Gets the JS doc property tags if they exist. */
  getPropertyTags() {
    return this.compilerNode.jsDocPropertyTags?.map(t => this._getNodeFromCompilerNode(t as ts.JSDocPropertyTag | ts.JSDocParameterTag));
  }

  /** Gets the JS doc property tags or throws if they don't exist. */
  getPropertyTagsOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getPropertyTags(), message ?? "Expected to find JS doc property tags.", this);
  }
}
