import { ArrayUtils, errors, SymbolFlags, SyntaxKind, ts } from "@ts-morph/common";
import { ProjectContext } from "../../ProjectContext";
import { toSymbolDisplayParts } from "../../utils";
import { wrapStaleHandleErrors } from "../../utils/compiler/wrapStaleHandleErrors";
import { JSDocTagInfo, Node } from "../ast";
import { SymbolDisplayPart } from "../tools";
import { Type } from "../types";

export class Symbol {
  /** @internal */
  readonly #context: ProjectContext;
  /** @internal */
  readonly #compilerSymbol: ts.Symbol;

  /**
   * Gets the underlying compiler symbol.
   */
  get compilerSymbol(): ts.Symbol {
    return this.#compilerSymbol;
  }

  /**
   * Initializes a new instance of Symbol.
   * @private
   * @param context - Project context.
   * @param symbol - Compiler symbol.
   */
  constructor(context: ProjectContext, symbol: ts.Symbol) {
    this.#context = context;
    this.#compilerSymbol = symbol;

    // wrap these immediately, but do not memoize because the underlying symbol might be mutated
    this.getValueDeclaration();
    this.getDeclarations();
  }

  /**
   * Gets the symbol name.
   */
  getName() {
    // a private identifier class member lives in the symbol table under a mangled
    // name (ex. `__#1@#prop`), so recover the declared name from the declaration the
    // way the compiler's `symbolName` does
    const valueDeclaration = this.compilerSymbol.valueDeclaration;
    if (valueDeclaration != null && isPrivateIdentifierClassElementKind(valueDeclaration.kind)) {
      const name = (valueDeclaration.resolve() as { name?: ts.Node } | undefined)?.name;
      if (name != null && ts.isPrivateIdentifier(name))
        return name.text;
    }
    return this.compilerSymbol.name;
  }

  /**
   * Gets the escaped name.
   */
  getEscapedName() {
    return this.compilerSymbol.escapedName as string;
  }

  /**
   * Follows all aliases (ex. imports, re-exports, or `export default` aliases) to get the original symbol,
   * or throws if this symbol is not an alias.
   * @remarks Use `getImmediatelyAliasedSymbolOrThrow()` to follow only a single alias.
   */
  getAliasedSymbolOrThrow(message?: string | (() => string)): Symbol {
    return errors.throwIfNullOrUndefined(this.getAliasedSymbol(), message ?? "Expected to find an aliased symbol.");
  }

  /**
   * Follows a single alias to get the immediately aliased symbol or returns undefined if it doesn't exist.
   */
  getImmediatelyAliasedSymbol(): Symbol | undefined {
    return this.#context.typeChecker.getImmediatelyAliasedSymbol(this);
  }

  /**
   * Follows a single alias to get the immediately aliased symbol or throws if it doesn't exist.
   */
  getImmediatelyAliasedSymbolOrThrow(message?: string | (() => string)): Symbol {
    return errors.throwIfNullOrUndefined(this.getImmediatelyAliasedSymbol(), message ?? "Expected to find an immediately aliased symbol.");
  }

  /**
   * Follows all aliases (ex. imports, re-exports, or `export default` aliases) to get the original symbol,
   * or returns undefined if this symbol is not an alias.
   * @remarks Use `getImmediatelyAliasedSymbol()` to follow only a single alias.
   */
  getAliasedSymbol(): Symbol | undefined {
    return this.#context.typeChecker.getAliasedSymbol(this);
  }

  /**
   * Gets if the symbol is an alias.
   */
  isAlias() {
    return (this.getFlags() & SymbolFlags.Alias) === SymbolFlags.Alias;
  }

  /**
   * Gets if the symbol is optional.
   */
  isOptional() {
    return (this.getFlags() & SymbolFlags.Optional) === SymbolFlags.Optional;
  }

  /**
   * Gets the symbol flags.
   */
  getFlags(): SymbolFlags {
    return this.compilerSymbol.flags;
  }

  /**
   * Gets if the symbol has the specified flags.
   * @param flags - Flags to check if the symbol has.
   */
  hasFlags(flags: SymbolFlags) {
    return (this.compilerSymbol.flags & flags) === flags;
  }

  /**
   * Gets the value declaration of a symbol or throws if it doesn't exist.
   */
  getValueDeclarationOrThrow(message?: string | (() => string)): Node {
    return errors.throwIfNullOrUndefined(
      this.getValueDeclaration(),
      message ?? (() => `Expected to find the value declaration of symbol '${this.getName()}'.`),
    );
  }

  /**
   * Gets the value declaration of the symbol or returns undefined if it doesn't exist.
   */
  getValueDeclaration(): Node | undefined {
    const declaration = this.compilerSymbol.valueDeclaration?.resolve();
    if (declaration == null)
      return undefined;
    return this.#context.compilerFactory.getNodeFromCompilerNode(declaration, this.#context.compilerFactory.getSourceFileForNode(declaration));
  }

  /**
   * Gets the symbol declarations.
   */
  getDeclarations(): Node[] {
    // A handle resolves to undefined when the file it points at has left the
    // program, which is not a declaration this project can hand back.
    const factory = this.#context.compilerFactory;
    const declarations: Node[] = [];
    for (const handle of this.compilerSymbol.declarations ?? []) {
      const declaration = handle.resolve();
      if (declaration != null)
        declarations.push(factory.getNodeFromCompilerNode(declaration, factory.getSourceFileForNode(declaration)));
    }
    return declarations;
  }

  /**
   * Gets the export symbol of the symbol if its a local symbol with a corresponding export symbol.
   * Otherwise returns the current symbol.
   *
   * The following is from the compiler API documentation:
   *
   * For example, at `export type T = number;`:
   *     - `getSymbolAtLocation` at the location `T` will return the exported symbol for `T`.
   *     - But the result of `getSymbolsInScope` will contain the *local* symbol for `T`, not the exported symbol.
   *     - Calling `getExportSymbolOfSymbol` on that local symbol will return the exported symbol.
   */
  getExportSymbol(): Symbol {
    return this.#context.compilerFactory.getSymbol(this.compilerSymbol.getExportSymbol());
  }

  /**
   * Gets the fully qualified name, that is the symbol's name qualified by each of its parents.
   */
  getFullyQualifiedName(): string {
    return this.#context.typeChecker.getFullyQualifiedName(this);
  }

  /**
   * Gets the global export of the symbol by the specified name or throws if not exists.
   * @param name - Name of the global export.
   */
  getGlobalExportOrThrow(name: string, message?: string | (() => string)): Symbol {
    return errors.throwIfNullOrUndefined(this.getGlobalExport(name), message ?? (() => `Expected to find global export with name: ${name}`));
  }

  /**
   * Gets the global export of the symbol by the specified name or returns undefined if not exists.
   * @param name - Name of the global export.
   */
  getGlobalExport(name: string): Symbol | undefined {
    const tsSymbol = this.compilerSymbol.getGlobalExports().get(ts.escapeLeadingUnderscores(name));
    return tsSymbol == null ? undefined : this.#context.compilerFactory.getSymbol(tsSymbol);
  }

  /**
   * Gets the global exports from the symbol, that is the names it introduces with
   * `export as namespace X`.
   */
  getGlobalExports(): Symbol[] {
    return Array.from(this.compilerSymbol.getGlobalExports().values()).map(symbol => this.#context.compilerFactory.getSymbol(symbol));
  }

  /**
   * Gets the export of the symbol by the specified name or throws if not exists.
   * @param name - Name of the export.
   */
  getExportOrThrow(name: string, message?: string | (() => string)): Symbol {
    return errors.throwIfNullOrUndefined(this.getExport(name), message ?? (() => `Expected to find export with name: ${name}`));
  }

  /**
   * Gets the export of the symbol by the specified name or returns undefined if not exists.
   * @param name - Name of the export.
   */
  getExport(name: string): Symbol | undefined {
    const tsSymbol = this.compilerSymbol.getExports().get(ts.escapeLeadingUnderscores(name));
    return tsSymbol == null ? undefined : this.#context.compilerFactory.getSymbol(tsSymbol);
  }

  /**
   * Gets the exports from the symbol.
   */
  getExports(): Symbol[] {
    return Array.from(this.compilerSymbol.getExports().values()).map(symbol => this.#context.compilerFactory.getSymbol(symbol));
  }

  /**
   * Gets the member of the symbol by the specified name or throws if not exists.
   * @param name - Name of the export.
   */
  getMemberOrThrow(name: string, message?: string | (() => string)): Symbol {
    return errors.throwIfNullOrUndefined(this.getMember(name), message ?? `Expected to find member with name: ${name}`);
  }

  /**
   * Gets the member of the symbol by the specified name or returns undefined if not exists.
   * @param name - Name of the member.
   */
  getMember(name: string): Symbol | undefined {
    const tsSymbol = this.compilerSymbol.getMembers().get(ts.escapeLeadingUnderscores(name));
    return tsSymbol == null ? undefined : this.#context.compilerFactory.getSymbol(tsSymbol);
  }

  /**
   * Gets the members of the symbol
   */
  getMembers(): Symbol[] {
    return Array.from(this.compilerSymbol.getMembers().values()).map(symbol => this.#context.compilerFactory.getSymbol(symbol));
  }

  /**
   * Gets the declared type of the symbol.
   */
  getDeclaredType(): Type {
    return this.#context.typeChecker.getDeclaredTypeOfSymbol(this);
  }

  /**
   * Gets the type of the symbol at a location.
   * @param node - Location to get the type at for this symbol.
   */
  getTypeAtLocation(node: Node) {
    return this.#context.typeChecker.getTypeOfSymbolAtLocation(this, node);
  }

  /**
   * Gets the documentation comment of the symbol.
   */
  getDocumentationComment(): SymbolDisplayPart[] {
    return toSymbolDisplayParts(this.compilerSymbol.getDocumentationComment(this.#context.typeChecker.compilerObject))
      .map(part => new SymbolDisplayPart(part));
  }

  /** Gets the JS doc tag infos of the symbol. */
  getJsDocTags() {
    return this.compilerSymbol.getJsDocTags(this.#context.typeChecker.compilerObject)
      .map(info => new JSDocTagInfo(info));
  }
}

/** The declaration kinds classic TypeScript's `isPrivateIdentifierClassElementDeclaration` accepts. */
function isPrivateIdentifierClassElementKind(kind: SyntaxKind) {
  switch (kind) {
    case SyntaxKind.PropertyDeclaration:
    case SyntaxKind.MethodDeclaration:
    case SyntaxKind.GetAccessor:
    case SyntaxKind.SetAccessor:
      return true;
    default:
      return false;
  }
}

// a symbol is a handle into the snapshot that produced it, and any method here can be the one that finds it stale
wrapStaleHandleErrors(Symbol.prototype);
