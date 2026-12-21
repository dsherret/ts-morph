import { errors, SymbolFlags, ts } from "@ts-morph/common";
import { ProjectContext } from "../../ProjectContext";
import { JSDocTagInfo, Node } from "../ast";
import { SymbolDisplayPart } from "../tools";
import { Type } from "../types";

const SYMBOL_FLAG_ALIAS = SymbolFlags.Alias;
const SYMBOL_FLAG_OPTIONAL = SymbolFlags.Optional;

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
    const { compilerFactory } = context;
    const valueDeclaration = symbol.valueDeclaration;
    if (valueDeclaration != null && !compilerFactory.hasCompilerNode(valueDeclaration))
      compilerFactory.getNodeFromCompilerNode(valueDeclaration, compilerFactory.getSourceFileForNode(valueDeclaration));
    const declarations = symbol.declarations;
    if (declarations != null) {
      for (let i = 0; i < declarations.length; i++) {
        const declaration = declarations[i];
        if (declaration !== valueDeclaration && !compilerFactory.hasCompilerNode(declaration))
          compilerFactory.getNodeFromCompilerNode(declaration, compilerFactory.getSourceFileForNode(declaration));
      }
    }
  }

  /**
   * Gets the symbol name.
   */
  getName() {
    return this.compilerSymbol.getName();
  }

  /**
   * Gets the escaped name.
   */
  getEscapedName() {
    return this.compilerSymbol.getEscapedName() as string;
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
   * Gets the export symbol of the symbol if its a local symbol with a corresponding export symbol. Otherwise returns the current symbol.
   *
   * The following is from the compiler API documentation:
   *
   * For example, at `export type T = number;`:
   *     - `getSymbolAtLocation` at the location `T` will return the exported symbol for `T`.
   *     - But the result of `getSymbolsInScope` will contain the *local* symbol for `T`, not the exported symbol.
   *     - Calling `getExportSymbol` on that local symbol will return the exported symbol.
   */
  getExportSymbol() {
    return this.#context.typeChecker.getExportSymbolOfSymbol(this);
  }

  /**
   * Gets if the symbol is an alias.
   */
  isAlias() {
    return (this.#compilerSymbol.flags & SYMBOL_FLAG_ALIAS) === SYMBOL_FLAG_ALIAS;
  }

  /**
   * Gets if the symbol is optional.
   */
  isOptional() {
    return (this.#compilerSymbol.flags & SYMBOL_FLAG_OPTIONAL) === SYMBOL_FLAG_OPTIONAL;
  }

  /**
   * Gets the symbol flags.
   */
  getFlags(): SymbolFlags {
    return this.compilerSymbol.getFlags();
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
    const valueDeclaration = this.getValueDeclaration();
    if (valueDeclaration != null)
      return valueDeclaration;
    throw new errors.InvalidOperationError(
      typeof message === "function" ? message() : message ?? `Expected to find the value declaration of symbol '${this.getName()}'.`,
    );
  }

  /**
   * Gets the value declaration of the symbol or returns undefined if it doesn't exist.
   */
  getValueDeclaration(): Node | undefined {
    const declaration = this.#compilerSymbol.valueDeclaration;
    if (declaration == null)
      return undefined;
    const { compilerFactory } = this.#context;
    return compilerFactory.getExistingNodeFromCompilerNode(declaration)
      ?? compilerFactory.getNodeFromCompilerNode(declaration, compilerFactory.getSourceFileForNode(declaration));
  }

  /**
   * Gets the symbol declarations.
   */
  getDeclarations(): Node[] {
    const declarations = this.#compilerSymbol.declarations;
    if (declarations == null || declarations.length === 0)
      return [];
    const { compilerFactory } = this.#context;
    const result = new Array<Node>(declarations.length);
    for (let i = 0; i < declarations.length; i++) {
      const declaration = declarations[i];
      result[i] = compilerFactory.getExistingNodeFromCompilerNode(declaration)
        ?? compilerFactory.getNodeFromCompilerNode(declaration, compilerFactory.getSourceFileForNode(declaration));
    }
    return result;
  }

  /**
   * Gets the export of the symbol by the specified name or throws if not exists.
   * @param name - Name of the export.
   */
  getExportOrThrow(name: string, message?: string | (() => string)): Symbol {
    const symbol = this.getExport(name);
    if (symbol != null)
      return symbol;
    throw new errors.InvalidOperationError(
      typeof message === "function" ? message() : message ?? `Expected to find export with name: ${name}`,
    );
  }

  /**
   * Gets the export of the symbol by the specified name or returns undefined if not exists.
   * @param name - Name of the export.
   */
  getExport(name: string): Symbol | undefined {
    if (this.compilerSymbol.exports == null)
      return undefined;

    const tsSymbol = this.compilerSymbol.exports.get(ts.escapeLeadingUnderscores(name));
    return tsSymbol == null ? undefined : this.#context.compilerFactory.getSymbol(tsSymbol);
  }

  /**
   * Gets the exports from the symbol.
   */
  getExports(): Symbol[] {
    return this.#getSymbolsFromSymbolTable(this.compilerSymbol.exports);
  }

  /**
   * Gets the global export of the symbol by the specified name or throws if not exists.
   * @param name - Name of the global export.
   */
  getGlobalExportOrThrow(name: string, message?: string | (() => string)): Symbol {
    const symbol = this.getGlobalExport(name);
    if (symbol != null)
      return symbol;
    throw new errors.InvalidOperationError(
      typeof message === "function" ? message() : message ?? `Expected to find global export with name: ${name}`,
    );
  }

  /**
   * Gets the global export of the symbol by the specified name or returns undefined if not exists.
   * @param name - Name of the global export.
   */
  getGlobalExport(name: string): Symbol | undefined {
    if (this.compilerSymbol.globalExports == null)
      return undefined;

    const tsSymbol = this.compilerSymbol.globalExports.get(ts.escapeLeadingUnderscores(name));
    return tsSymbol == null ? undefined : this.#context.compilerFactory.getSymbol(tsSymbol);
  }

  /**
   * Gets the global exports from the symbol.
   */
  getGlobalExports(): Symbol[] {
    return this.#getSymbolsFromSymbolTable(this.compilerSymbol.globalExports);
  }

  /**
   * Gets the member of the symbol by the specified name or throws if not exists.
   * @param name - Name of the export.
   */
  getMemberOrThrow(name: string, message?: string | (() => string)): Symbol {
    const member = this.getMember(name);
    if (member != null)
      return member;
    throw new errors.InvalidOperationError(
      typeof message === "function" ? message() : message ?? `Expected to find member with name: ${name}`,
    );
  }

  /**
   * Gets the member of the symbol by the specified name or returns undefined if not exists.
   * @param name - Name of the member.
   */
  getMember(name: string): Symbol | undefined {
    if (this.compilerSymbol.members == null)
      return undefined;

    const tsSymbol = this.compilerSymbol.members.get(ts.escapeLeadingUnderscores(name));
    return tsSymbol == null ? undefined : this.#context.compilerFactory.getSymbol(tsSymbol);
  }

  /**
   * Gets the members of the symbol
   */
  getMembers(): Symbol[] {
    return this.#getSymbolsFromSymbolTable(this.compilerSymbol.members);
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
   * Gets the fully qualified name.
   */
  getFullyQualifiedName() {
    return this.#context.typeChecker.getFullyQualifiedName(this);
  }

  /**
   * Gets the documentation comment of the symbol.
   */
  getDocumentationComment(): SymbolDisplayPart[] {
    const typeChecker = this.#context.hasTypeChecker() ? this.#context.typeChecker.compilerObject : undefined;
    const docs = this.compilerSymbol.getDocumentationComment(typeChecker);
    if (docs.length === 0)
      return [];
    const { compilerFactory } = this.#context;
    const result = new Array<SymbolDisplayPart>(docs.length);
    for (let i = 0; i < docs.length; i++)
      result[i] = compilerFactory.getSymbolDisplayPart(docs[i]);
    return result;
  }

  /** Gets the JS doc tag infos of the symbol. */
  getJsDocTags() {
    const tags = this.compilerSymbol.getJsDocTags(this.#context.typeChecker.compilerObject);
    if (tags.length === 0)
      return [];
    const result = new Array<JSDocTagInfo>(tags.length);
    for (let i = 0; i < tags.length; i++)
      result[i] = new JSDocTagInfo(tags[i]);
    return result;
  }

  /** @internal */
  #getSymbolsFromSymbolTable(symbolTable: ts.SymbolTable | undefined): Symbol[] {
    if (symbolTable == null || symbolTable.size === 0)
      return [];
    const { compilerFactory } = this.#context;
    const result = new Array<Symbol>(symbolTable.size);
    let i = 0;
    for (const symbol of symbolTable.values())
      result[i++] = compilerFactory.getSymbol(symbol);
    return result;
  }
}
