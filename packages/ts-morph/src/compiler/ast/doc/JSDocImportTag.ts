import { errors, ts } from "@ts-morph/common";
import { Node } from "../common";
import { StringLiteral } from "../literal";
import { JSDocTag } from "./JSDocTag";

/**
 * JS doc import tag node.
 */
export class JSDocImportTag extends JSDocTag<ts.JSDocImportTag> {
  /**
   * Gets the import clause or returns undefined if it doesn't exist.
   */
  getImportClause() {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.importClause);
  }

  /**
   * Gets the import clause or throws if it doesn't exist.
   */
  getImportClauseOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getImportClause(), message ?? "Expected to find an import clause.", this);
  }

  /**
   * Gets the module specifier.
   */
  getModuleSpecifier(): StringLiteral {
    const moduleSpecifier = this._getNodeFromCompilerNode(this.compilerNode.moduleSpecifier);
    if (!Node.isStringLiteral(moduleSpecifier))
      throw new errors.InvalidOperationError("Expected the module specifier to be a string literal.");
    return moduleSpecifier;
  }

  /**
   * Gets the module specifier string literal value.
   */
  getModuleSpecifierValue() {
    return this.getModuleSpecifier().getLiteralValue();
  }

  /**
   * Gets the import attributes or returns undefined if they don't exist.
   */
  getAttributes() {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.attributes);
  }

  /**
   * Gets the import attributes or throws if they don't exist.
   */
  getAttributesOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getAttributes(), message ?? "Expected to find import attributes.", this);
  }
}
