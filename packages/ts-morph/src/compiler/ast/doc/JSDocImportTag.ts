import { errors, ts } from "@ts-morph/common";
import { ModuleUtils } from "../../../utils";
import { Node } from "../common";
import { StringLiteral } from "../literal";
import { ImportSpecifier, SourceFile } from "../module";
import { Identifier } from "../name";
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
   * Gets the default import or returns undefined if it doesn't exist.
   */
  getDefaultImport(): Identifier | undefined {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.importClause?.name);
  }

  /**
   * Gets the default import or throws if it doesn't exist.
   */
  getDefaultImportOrThrow(message?: string | (() => string)): Identifier {
    return errors.throwIfNullOrUndefined(this.getDefaultImport(), message ?? "Expected to find a default import.", this);
  }

  /**
   * Gets the namespace import identifier, if it exists.
   */
  getNamespaceImport(): Identifier | undefined {
    const namedBindings = this.compilerNode.importClause?.namedBindings;
    if (namedBindings == null || !ts.isNamespaceImport(namedBindings))
      return undefined;
    return this._getNodeFromCompilerNode(namedBindings.name);
  }

  /**
   * Gets the namespace import identifier or throws if it doesn't exist.
   */
  getNamespaceImportOrThrow(message?: string | (() => string)): Identifier {
    return errors.throwIfNullOrUndefined(this.getNamespaceImport(), message ?? "Expected to find a namespace import.", this);
  }

  /**
   * Gets the named imports.
   */
  getNamedImports(): ImportSpecifier[] {
    const namedBindings = this.compilerNode.importClause?.namedBindings;
    if (namedBindings == null || !ts.isNamedImports(namedBindings))
      return [];
    return namedBindings.elements.map(e => this._getNodeFromCompilerNode(e));
  }

  /**
   * Sets the module specifier.
   * @param text - Text to set as the module specifier.
   */
  setModuleSpecifier(text: string): this;
  /**
   * Sets the module specifier.
   * @param sourceFile - Source file to set the module specifier from.
   */
  setModuleSpecifier(sourceFile: SourceFile): this;
  /**
   * Sets the module specifier.
   * @param textOrSourceFile - Text or source file to set the module specifier from.
   */
  setModuleSpecifier(textOrSourceFile: string | SourceFile): this;
  setModuleSpecifier(textOrSourceFile: string | SourceFile) {
    const text = typeof textOrSourceFile === "string" ? textOrSourceFile : this._sourceFile.getRelativePathAsModuleSpecifierTo(textOrSourceFile);
    this.getModuleSpecifier().setLiteralValue(text);
    return this;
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
    const moduleSpecifier = this.compilerNode.moduleSpecifier;
    if (!ts.isStringLiteral(moduleSpecifier))
      throw new errors.InvalidOperationError("Expected the module specifier to be a string literal.");
    return moduleSpecifier.text;
  }

  /**
   * Gets the source file referenced in the module specifier or returns undefined if it can't find it.
   */
  getModuleSpecifierSourceFile(): SourceFile | undefined {
    const moduleSpecifier = this.getModuleSpecifier();
    const symbol = moduleSpecifier.getSymbol();
    if (symbol != null)
      return ModuleUtils.getReferencedSourceFileFromSymbol(symbol);
    return ModuleUtils.getReferencedSourceFileFromResolvedModule(moduleSpecifier);
  }

  /**
   * Gets the source file referenced in the module specifier or throws if it can't find it.
   */
  getModuleSpecifierSourceFileOrThrow(message?: string | (() => string)): SourceFile {
    return errors.throwIfNullOrUndefined(this.getModuleSpecifierSourceFile(), message ?? "A module specifier source file was expected.", this);
  }

  /**
   * Gets if the module specifier starts with `./` or `../`.
   */
  isModuleSpecifierRelative() {
    return ModuleUtils.isModuleSpecifierRelative(this.getModuleSpecifierValue());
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
