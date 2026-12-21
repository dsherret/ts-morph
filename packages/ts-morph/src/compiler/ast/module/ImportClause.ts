import { errors, ImportPhaseModifierSyntaxKind, SyntaxKind, ts } from "@ts-morph/common";
import { insertIntoParentTextRange, removeChildren } from "../../../manipulation";
import { Node } from "../common";

export const ImportClauseBase = Node;
export class ImportClause extends ImportClauseBase<ts.ImportClause> {
  /** Gets the phase modifier of the import clause. */
  getPhaseModifier(): ImportPhaseModifierSyntaxKind | undefined {
    return this.compilerNode.phaseModifier;
  }

  /** Gets if this import clause is type only. */
  isTypeOnly() {
    return this.compilerNode.phaseModifier === SyntaxKind.TypeKeyword;
  }

  /**
   * Sets if this import declaration is type only.
   * @throws InvalidOperationError when removing the type-only modifier from a JSDoc import tag.
   */
  setIsTypeOnly(value: boolean) {
    if (this.isTypeOnly() === value)
      return this;

    if (value) {
      if (this.isDeferred()) {
        const deferKeyword = this.getFirstChildByKindOrThrow(SyntaxKind.DeferKeyword);
        insertIntoParentTextRange({
          parent: this,
          insertPos: deferKeyword.getStart(),
          newText: "type",
          replacing: {
            textLength: deferKeyword.getWidth(),
          },
        });
      } else {
        const prefix = this.getStart() === this.getPos() ? " " : "";
        insertIntoParentTextRange({
          parent: this,
          insertPos: this.getStart(),
          newText: `${prefix}type `,
        });
      }
    } else {
      if (this.compilerNode.parent != null && ts.isJSDocImportTag(this.compilerNode.parent))
        throw new errors.InvalidOperationError("Cannot remove the type-only modifier from a JSDoc import tag.");

      const typeKeyword = this.getFirstChildByKindOrThrow(SyntaxKind.TypeKeyword);
      removeChildren({
        children: [typeKeyword],
        removeFollowingSpaces: true,
      });
    }

    return this;
  }

  /** Gets if this import clause has a defer phase modifier. */
  isDeferred() {
    return this.compilerNode.phaseModifier === SyntaxKind.DeferKeyword;
  }

  /**
   * Sets if this import declaration should have a defer keyword.
   * @throws InvalidOperationError when on a JSDoc import tag, not a namespace import, or a default import exists.
   */
  setIsDeferred(value: boolean) {
    if (this.isDeferred() === value)
      return this;

    if (value) {
      if (this.compilerNode.parent != null && ts.isJSDocImportTag(this.compilerNode.parent))
        throw new errors.InvalidOperationError("Cannot set a JSDoc import tag as deferred.");
      if (this.getNamespaceImport() == null)
        throw new errors.InvalidOperationError("Cannot set an import as deferred when not a namespace import.");
      if (this.getDefaultImport() != null)
        throw new errors.InvalidOperationError("Cannot set an import as deferred when a default import exists.");

      if (this.isTypeOnly()) {
        const typeKeyword = this.getFirstChildByKindOrThrow(SyntaxKind.TypeKeyword);
        insertIntoParentTextRange({
          parent: this,
          insertPos: typeKeyword.getStart(),
          newText: "defer",
          replacing: {
            textLength: typeKeyword.getWidth(),
          },
        });
      } else {
        const prefix = this.getStart() === this.getPos() ? " " : "";
        insertIntoParentTextRange({
          parent: this,
          insertPos: this.getStart(),
          newText: `${prefix}defer `,
        });
      }
    } else {
      const deferKeyword = this.getFirstChildByKindOrThrow(SyntaxKind.DeferKeyword);
      removeChildren({
        children: [deferKeyword],
        removeFollowingSpaces: true,
      });
    }

    return this;
  }

  /**
   * Gets the default import or throws if it doesn't exit.
   */
  getDefaultImportOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getDefaultImport(), message ?? "Expected to find a default import.", this);
  }

  /**
   * Gets the default import or returns undefined if it doesn't exist.
   */
  getDefaultImport() {
    return this.getNodeProperty("name");
  }

  /**
   * Gets the named bindings of the import clause or throws if it doesn't exist.
   */
  getNamedBindingsOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getNamedBindings(), message ?? "Expected to find an import declaration's named bindings.", this);
  }

  /**
   * Gets the named bindings of the import clause or returns undefined if it doesn't exist.
   */
  getNamedBindings() {
    return this.getNodeProperty("namedBindings");
  }

  /**
   * Gets the namespace import if it exists or throws.
   */
  getNamespaceImportOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getNamespaceImport(), message ?? "Expected to find a namespace import.", this);
  }

  /**
   * Gets the namespace import identifier, if it exists.
   */
  getNamespaceImport() {
    const namedBindings = this.compilerNode.namedBindings;
    if (namedBindings == null || !ts.isNamespaceImport(namedBindings))
      return undefined;
    return this._getNodeFromCompilerNode(namedBindings.name);
  }

  /**
   * Gets the named imports.
   */
  getNamedImports() {
    const namedBindings = this.compilerNode.namedBindings;
    if (namedBindings == null || !ts.isNamedImports(namedBindings))
      return [];
    return namedBindings.elements.map(e => this._getNodeFromCompilerNode(e));
  }
}
