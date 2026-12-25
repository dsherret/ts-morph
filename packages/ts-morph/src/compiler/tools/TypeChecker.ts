import { errors, getStoredNode, IndexKind, isReconstructedNode, SymbolFlags, SyntaxKind, ts, TypeFlags, TypeFormatFlags } from "@ts-morph/common";
import { ProjectContext } from "../../ProjectContext";
import { wrapStaleHandleErrors } from "../../utils/compiler/wrapStaleHandleErrors";
import { CallLikeExpression } from "../ast/aliases";
import { Node } from "../ast/common";
import { EnumMember } from "../ast/enum";
import { Expression } from "../ast/expression";
import { ParameterDeclaration } from "../ast/function";
import { ExportSpecifier } from "../ast/module";
import { TypeNode } from "../ast/type";
import { Signature, Symbol } from "../symbols";
import { IndexInfo, Type, TypePredicate } from "../types";

const GLOBAL_AUGMENTED_TYPE_NAMES = ["Object", "Function", "CallableFunction", "NewableFunction"] as const;
const SYMBOL_FLAG_ALIAS = SymbolFlags.Alias;
const SYMBOL_FLAG_TYPE = SymbolFlags.Type;
const TYPE_FLAG_OBJECT = TypeFlags.Object;
const TYPE_FLAG_ANY_OR_NEVER = TypeFlags.Any | TypeFlags.Never;
const SYNTAX_KIND_TYPE_ALIAS_DECLARATION = SyntaxKind.TypeAliasDeclaration;
const SYNTAX_KIND_SUPER_KEYWORD = SyntaxKind.SuperKeyword;
const DEFAULT_TYPE_FORMAT_FLAGS = (TypeFormatFlags.UseTypeOfFunction | TypeFormatFlags.NoTruncation | TypeFormatFlags.UseFullyQualifiedType
  | TypeFormatFlags.WriteTypeArgumentsOfSignature) as TypeFormatFlags;
const DEFAULT_TYPE_ALIAS_FORMAT_FLAGS = (DEFAULT_TYPE_FORMAT_FLAGS | TypeFormatFlags.InTypeAlias) as TypeFormatFlags;

/**
 * Wrapper around the TypeChecker.
 */
export class TypeChecker {
  /** @internal */
  readonly #context: ProjectContext;
  /** @internal */
  #globalAugmentedPropertyInfo: { symbols: Set<ts.Symbol>; names: Set<string> } | undefined;
  /** @internal */
  #globalAugmentedPropertyInfoChecker: ts.TypeChecker | undefined;
  /** @internal */
  #getCompilerObject!: () => ts.TypeChecker;
  /** @internal */
  readonly #typePredicateBySignatureCache = new WeakMap<ts.Signature, TypePredicate>();

  /** @private */
  constructor(context: ProjectContext) {
    this.#context = context;
  }

  /**
   * Gets the compiler's TypeChecker.
   */
  get compilerObject() {
    return this.#getCompilerObject();
  }

  /**
   * Resets the type checker.
   * @internal
   */
  _reset(getTypeChecker: () => ts.TypeChecker) {
    this.#globalAugmentedPropertyInfo = undefined;
    this.#globalAugmentedPropertyInfoChecker = undefined;
    this.#getCompilerObject = getTypeChecker;
  }

  /** @internal */
  _getGlobalAugmentedPropertyInfo(): { symbols: Set<ts.Symbol>; names: Set<string> } {
    const checker = this.compilerObject;
    if (this.#globalAugmentedPropertyInfo == null || this.#globalAugmentedPropertyInfoChecker !== checker) {
      const symbols = new Set<ts.Symbol>();
      const names = new Set<string>();
      for (let i = 0; i < GLOBAL_AUGMENTED_TYPE_NAMES.length; i++) {
        const symbol = checker.resolveName(GLOBAL_AUGMENTED_TYPE_NAMES[i], SYMBOL_FLAG_TYPE, undefined, false);
        if (symbol == null)
          continue;
        const declaredType = checker.getDeclaredTypeOfSymbol(symbol);
        if (
          (declaredType.flags & TYPE_FLAG_OBJECT) === 0
          || ((((declaredType as ts.ObjectType).objectFlags & ts.ObjectFlags.ClassOrInterface) !== 0)
            && (declaredType as ts.InterfaceType).getTypeParameters().length !== 0)
        ) {
          continue;
        }
        const props = checker.getPropertiesOfType(declaredType);
        for (let j = 0; j < props.length; j++) {
          symbols.add(props[j]);
          names.add(props[j].name);
        }
      }
      this.#globalAugmentedPropertyInfo = { symbols, names };
      this.#globalAugmentedPropertyInfoChecker = checker;
    }
    return this.#globalAugmentedPropertyInfo;
  }

  /**
   * Gets a wrapped type from a compiler type.
   * @param compilerType - Compiler type to wrap.
   */
  getTypeFromCompilerType<TType extends ts.Type = ts.Type>(compilerType: TType): Type<TType> {
    if (compilerType == null)
      throw new errors.InvalidOperationError("The provided compiler type cannot be null or undefined.");
    return this.#context.compilerFactory.getType(compilerType);
  }

  /**
   * Gets a wrapped symbol from a compiler symbol.
   * @param compilerSymbol - Compiler symbol to wrap.
   */
  getSymbolFromCompilerSymbol(compilerSymbol: ts.Symbol): Symbol {
    if (compilerSymbol == null)
      throw new errors.InvalidOperationError("The provided compiler symbol cannot be null or undefined.");
    return this.#context.compilerFactory.getSymbol(compilerSymbol);
  }

  /**
   * Gets a wrapped signature from a compiler signature.
   * @param compilerSignature - Compiler signature to wrap.
   */
  getSignatureFromCompilerSignature(compilerSignature: ts.Signature): Signature {
    if (compilerSignature == null)
      throw new errors.InvalidOperationError("The provided compiler signature cannot be null or undefined.");
    return this.#context.compilerFactory.getSignature(compilerSignature);
  }

  /**
   * Gets the ambient module symbols (ex. modules in the @types folder or node_modules).
   */
  getAmbientModules(): Symbol[] {
    const symbols = this.compilerObject.getAmbientModules();
    if (symbols.length === 0)
      return [];
    const { compilerFactory } = this.#context;
    const result = new Array<Symbol>(symbols.length);
    for (let i = 0; i < symbols.length; i++)
      result[i] = compilerFactory.getSymbol(symbols[i]);
    return result;
  }

  /**
   * Gets the apparent type of a type.
   * @param type - Type to get the apparent type of.
   */
  getApparentType(type: Type) {
    return this.#context.compilerFactory.getType(this.compilerObject.getApparentType(type.compilerType));
  }

  /**
   * Gets the constant value of a declaration.
   * @param node - Node to get the constant value from.
   */
  getConstantValue(node: EnumMember) {
    return this.compilerObject.getConstantValue(node.compilerNode);
  }

  /**
   * Gets the type at the specified location.
   * @param node - Node to get the type for.
   */
  getTypeAtLocation(node: Node): Type {
    // a rebuilt node has no handle to ask the compiler about; `any` is what the
    // checker answered for one of these anyway
    if (isReconstructedNode(node.compilerNode))
      return this.#context.compilerFactory.getType(this.compilerObject.getAnyType());
    return this.#context.compilerFactory.getType(this.compilerObject.getTypeAtLocation(node.compilerNode));
  }

  /**
   * Gets the type from a type node.
   * @param node - Type node to get the type from.
   */
  getTypeFromTypeNode(node: TypeNode): Type {
    return this.#context.compilerFactory.getType(this.compilerObject.getTypeFromTypeNode(node.compilerNode));
  }

  /**
   * Gets the contextual type of an expression.
   * @param expression - Expression.
   */
  getContextualType(expression: Expression): Type | undefined {
    const contextualType = this.compilerObject.getContextualType(expression.compilerNode);
    return contextualType == null ? undefined : this.#context.compilerFactory.getType(contextualType);
  }

  /**
   * Gets the type of a symbol at the specified location.
   * @param symbol - Symbol to get the type for.
   * @param node - Location to get the type for.
   */
  getTypeOfSymbolAtLocation(symbol: Symbol, node: Node): Type {
    return this.#context.compilerFactory.getType(this.compilerObject.getTypeOfSymbolAtLocation(symbol.compilerSymbol, node.compilerNode));
  }

  /**
   * Gets the declared type of a symbol.
   * @param symbol - Symbol to get the type for.
   */
  getDeclaredTypeOfSymbol(symbol: Symbol): Type {
    return this.#context.compilerFactory.getType(this.compilerObject.getDeclaredTypeOfSymbol(symbol.compilerSymbol));
  }

  /**
   * Gets the symbol at the specified location or undefined if none exists.
   * @param node - Node to get the symbol for.
   */
  getSymbolAtLocation(node: Node): Symbol | undefined {
    // punctuation and syntax lists have no symbol, and no handle to ask with
    if (isReconstructedNode(node.compilerNode))
      return undefined;
    const compilerSymbol = this.compilerObject.getSymbolAtLocation(node.compilerNode);
    return compilerSymbol == null ? undefined : this.#context.compilerFactory.getSymbol(compilerSymbol);
  }

  /**
   * Gets the symbol a declaration node declares, or undefined when the node is not a declaration.
   *
   * `getSymbolAtLocation` answers for the *name* of a declaration, so an anonymous
   * one — an arrow function, an object literal, a call signature — has nothing to
   * ask it with. This asks the declaration itself, which is how the binder's
   * internal symbol (`__object`, `__call`, `__type`) is reached.
   * @internal
   */
  _getSymbolOfDeclaration(node: Node): Symbol | undefined {
    // a rebuilt node declares nothing, and has no handle to ask with either
    if (isReconstructedNode(node.compilerNode))
      return undefined;
    const compilerSymbol = this.compilerObject.getSymbolOfNode(node.compilerNode);
    return compilerSymbol == null ? undefined : this.#context.compilerFactory.getSymbol(compilerSymbol);
  }

  /**
   * Follows all aliases (ex. imports, re-exports, or `export default` aliases) to get the original symbol,
   * or returns undefined if the symbol is not an alias.
   * @param symbol - Symbol to get the aliased symbol of.
   * @remarks Use `getImmediatelyAliasedSymbol()` to follow only a single alias.
   */
  getAliasedSymbol(symbol: Symbol): Symbol | undefined {
    if (!symbol.hasFlags(SYMBOL_FLAG_ALIAS))
      return undefined;

    const tsAliasSymbol = this.compilerObject.getAliasedSymbol(symbol.compilerSymbol);
    return tsAliasSymbol == null ? undefined : this.#context.compilerFactory.getSymbol(tsAliasSymbol);
  }

  /**
   * Follow a single alias to get the immediately aliased symbol.
   * @param symbol - Symbol to get the immediate alias symbol of.
   */
  getImmediatelyAliasedSymbol(symbol: Symbol): Symbol | undefined {
    const tsAliasSymbol = this.compilerObject.getImmediateAliasedSymbol(symbol.compilerSymbol);
    return tsAliasSymbol == null ? undefined : this.#context.compilerFactory.getSymbol(tsAliasSymbol);
  }

  /**
   * Gets the symbols in the scope of the provided node.
   *
   * Note: This will always return the local symbols. If you want the export symbol from a local
   * symbol, then use the `#getExportSymbolOfSymbol(symbol)` method.
   * @param node - Node to check the scope for.
   * @param meaning - Meaning of symbol to filter by.
   */
  getSymbolsInScope(node: Node, meaning: SymbolFlags): Symbol[] {
    // what is in scope is a question about a position, so a rebuilt node is asked
    // about as the node that encloses it
    const location = getStoredNode(node.compilerNode) ?? node.compilerNode;
    const symbols = this.compilerObject.getSymbolsInScope(location, meaning);
    if (symbols.length === 0)
      return [];
    const { compilerFactory } = this.#context;
    const result = new Array<Symbol>(symbols.length);
    for (let i = 0; i < symbols.length; i++)
      result[i] = compilerFactory.getSymbol(symbols[i]);
    return result;
  }

  /**
   * Gets the export symbol of a local symbol with a corresponding export symbol.
   * Otherwise returns the passed in symbol.
   *
   * For example, at `export type T = number;`:
   *     - `getSymbolAtLocation` at the location `T` will return the exported symbol for `T`.
   *     - But the result of `getSymbolsInScope` will contain the *local* symbol for `T`, not the exported symbol.
   *     - Calling `getExportSymbolOfSymbol` on that local symbol will return the exported symbol.
   *
   * The checker has no such method in tsgo, so this goes through the symbol; it is
   * the same call {@link Symbol#getExportSymbol} makes.
   */
  getExportSymbolOfSymbol(symbol: Symbol): Symbol {
    return this.#context.compilerFactory.getSymbol(symbol.compilerSymbol.getExportSymbol());
  }

  /**
   * Gets the symbols the binder placed in the node's own local scope, in declaration order.
   * @param node - Node to get the locals of.
   */
  getLocals(node: Node): Symbol[] {
    return this.compilerObject.getLocalsOfNode(node.compilerNode).map(s => this.#context.compilerFactory.getSymbol(s));
  }

  /**
   * Gets the type a value of the provided type resolves to when awaited, or undefined when
   * the type cannot be awaited.
   * @param type - Type to get the awaited type of.
   */
  getAwaitedType(type: Type): Type | undefined {
    const awaitedType = this.compilerObject.getAwaitedType(type.compilerType);
    return awaitedType == null ? undefined : this.#context.compilerFactory.getType(awaitedType);
  }

  /**
   * Gets the awaited type of a type or throws if it does not exist.
   * @param type - Type to get the awaited type of.
   * @param message - Optional error message.
   */
  getAwaitedTypeOrThrow(type: Type, message?: string | (() => string)): Type {
    return errors.throwIfNullOrUndefined(this.getAwaitedType(type), message ?? "Expected to find an awaited type.");
  }

  /**
   * Gets the fully qualified name of a symbol, that is its name qualified by each of its parents.
   * @param symbol - Symbol to get the fully qualified name of.
   */
  getFullyQualifiedName(symbol: Symbol): string {
    return this.compilerObject.getFullyQualifiedName(symbol.compilerSymbol);
  }

  /**
   * Gets the root symbols of a symbol (for example, the underlying property symbols of a synthetic union, intersection, spread, or mapped property).
   * @param symbol - Symbol to get the root symbols of.
   */
  getRootSymbols(symbol: Symbol): Symbol[] {
    const symbols = this.compilerObject.getRootSymbols(symbol.compilerSymbol);
    if (symbols.length === 0)
      return [];
    const { compilerFactory } = this.#context;
    const result = new Array<Symbol>(symbols.length);
    for (let i = 0; i < symbols.length; i++)
      result[i] = compilerFactory.getSymbol(symbols[i]);
    return result;
  }

  /**
   * Gets the properties of a type.
   * @param type - Type.
   */
  getPropertiesOfType(type: Type) {
    const properties = this.compilerObject.getPropertiesOfType(type.compilerType);
    if (properties.length === 0)
      return [];
    const { compilerFactory } = this.#context;
    const result = new Array<Symbol>(properties.length);
    for (let i = 0; i < properties.length; i++)
      result[i] = compilerFactory.getSymbol(properties[i]);
    return result;
  }

  /**
   * Gets the private identifier property symbol of a type (ex. `#secret`) as resolved at the specified location,
   * or returns undefined if it does not exist or is not accessible at that location.
   * @param leftType - Type to look up the private identifier property on.
   * @param name - Name of the private identifier property (including the leading `#`).
   * @param location - Lexical location used to resolve private identifier scope.
   */
  getPrivateIdentifierPropertyOfType(leftType: Type, name: string, location: Node): Symbol | undefined {
    const symbol = this.compilerObject.getPrivateIdentifierPropertyOfType(leftType.compilerType, name, location.compilerNode);
    return symbol == null ? undefined : this.#context.compilerFactory.getSymbol(symbol);
  }

  /**
   * Gets the private identifier property symbol of a type (ex. `#secret`) as resolved at the specified location,
   * or throws if it does not exist or is not accessible at that location.
   * @param leftType - Type to look up the private identifier property on.
   * @param name - Name of the private identifier property (including the leading `#`).
   * @param location - Lexical location used to resolve private identifier scope.
   * @param message - Optional error message.
   */
  getPrivateIdentifierPropertyOfTypeOrThrow(leftType: Type, name: string, location: Node, message?: string | (() => string)): Symbol {
    const symbol = this.getPrivateIdentifierPropertyOfType(leftType, name, location);
    if (symbol != null)
      return symbol;
    throw new errors.InvalidOperationError(
      typeof message === "function" ? message() : message ?? `Expected to find private identifier property '${name}'.`,
    );
  }

  /**
   * Gets the index infos of a type.
   * @param type - Type.
   */
  getIndexInfosOfType(type: Type): IndexInfo[] {
    const indexInfos = this.compilerObject.getIndexInfosOfType(type.compilerType);
    if (indexInfos.length === 0)
      return [];
    const { compilerFactory } = this.#context;
    const result = new Array<IndexInfo>(indexInfos.length);
    for (let i = 0; i < indexInfos.length; i++)
      result[i] = compilerFactory.getIndexInfo(indexInfos[i]);
    return result;
  }

  /**
   * Gets the index info of a type for the specified index kind.
   * @param type - Type.
   * @param kind - Index kind.
   */
  getIndexInfoOfType(type: Type, kind: IndexKind): IndexInfo | undefined {
    const indexInfo = this.compilerObject.getIndexInfoOfType(type.compilerType, kind);
    return indexInfo == null ? undefined : this.#context.compilerFactory.getIndexInfo(indexInfo);
  }

  /**
   * Gets the index info of a type for the specified index kind or throws if it does not exist.
   * @param type - Type.
   * @param kind - Index kind.
   * @param message - Optional error message.
   */
  getIndexInfoOfTypeOrThrow(type: Type, kind: IndexKind, message?: string | (() => string)): IndexInfo {
    const indexInfo = this.getIndexInfoOfType(type, kind);
    if (indexInfo != null)
      return indexInfo;
    throw new errors.InvalidOperationError(
      typeof message === "function" ? message() : message ?? `Expected to find a ${IndexKind[kind]?.toLowerCase() ?? kind} index info.`,
    );
  }

  /**
   * Gets the index type of a type for the specified index kind.
   * @param type - Type.
   * @param kind - Index kind.
   */
  getIndexTypeOfType(type: Type, kind: IndexKind): Type | undefined {
    const indexType = this.compilerObject.getIndexTypeOfType(type.compilerType, kind);
    return indexType == null ? undefined : this.#context.compilerFactory.getType(indexType);
  }

  /**
   * Gets the index type of a type for the specified index kind or throws if it does not exist.
   * @param type - Type.
   * @param kind - Index kind.
   * @param message - Optional error message.
   */
  getIndexTypeOfTypeOrThrow(type: Type, kind: IndexKind, message?: string | (() => string)): Type {
    const indexType = this.getIndexTypeOfType(type, kind);
    if (indexType != null)
      return indexType;
    throw new errors.InvalidOperationError(
      typeof message === "function" ? message() : message ?? `Expected to find a ${IndexKind[kind]?.toLowerCase() ?? kind} index type.`,
    );
  }

  /**
   * Gets the type text
   * @param type - Type to get the text of.
   * @param enclosingNode - Enclosing node.
   * @param typeFormatFlags - Type format flags.
   */
  getTypeText(type: Type, enclosingNode?: Node, typeFormatFlags?: TypeFormatFlags) {
    if (typeFormatFlags == null)
      typeFormatFlags = this.#getDefaultTypeFormatFlags(type, enclosingNode);

    return this.compilerObject.typeToString(type.compilerType, enclosingNode?.compilerNode, typeFormatFlags);
  }

  /**
   * Gets the return type of a signature.
   * @param signature - Signature to get the return type of.
   */
  getReturnTypeOfSignature(signature: Signature): Type {
    return this.#context.compilerFactory.getType(this.compilerObject.getReturnTypeOfSignature(signature.compilerSignature));
  }

  /**
   * Gets the type predicate of a signature if it exists.
   * @param signature - Signature to get the type predicate of.
   */
  getTypePredicateOfSignature(signature: Signature): TypePredicate | undefined {
    const cached = this.#typePredicateBySignatureCache.get(signature.compilerSignature);
    if (cached != null)
      return cached;
    const typePredicate = this.compilerObject.getTypePredicateOfSignature(signature.compilerSignature);
    if (typePredicate == null)
      return undefined;
    const wrapped = this.#context.compilerFactory.getTypePredicate(typePredicate);
    this.#typePredicateBySignatureCache.set(signature.compilerSignature, wrapped);
    return wrapped;
  }

  /**
   * Gets the type predicate of a signature or throws if it does not exist.
   * @param signature - Signature to get the type predicate of.
   * @param message - Optional error message.
   */
  getTypePredicateOfSignatureOrThrow(signature: Signature, message?: string | (() => string)): TypePredicate {
    return errors.throwIfNullOrUndefined(this.getTypePredicateOfSignature(signature), message ?? "Expected to find a type predicate.");
  }

  /**
   * Gets the text of a signature.
   * @param signature - Signature to get the text of.
   * @param enclosingNode - Enclosing node.
   * @param flags - Format flags for the signature text.
   */
  signatureToString(signature: Signature, enclosingNode?: Node, flags?: TypeFormatFlags): string {
    return this.compilerObject.signatureToString(signature.compilerSignature, enclosingNode?.compilerNode, flags);
  }

  /**
   * Gets the text of a type predicate.
   * @param typePredicate - Type predicate to get the text of.
   * @param enclosingNode - Enclosing node.
   * @param flags - Format flags for the type predicate text.
   */
  typePredicateToString(typePredicate: TypePredicate, enclosingNode?: Node, flags?: TypeFormatFlags): string {
    return this.compilerObject.typePredicateToString(typePredicate.compilerObject, enclosingNode?.compilerNode, flags);
  }

  /**
   * Gets the text of a symbol.
   * @param symbol - Symbol to get the text of.
   * @param enclosingDeclaration - Enclosing declaration used to determine the scope.
   * @param meaning - Meaning of the symbol.
   * @param flags - Format flags for the symbol text.
   */
  symbolToString(symbol: Symbol, enclosingDeclaration?: Node, meaning?: SymbolFlags, flags?: ts.SymbolFormatFlags): string {
    // tsgo's default SymbolFlags.All includes ExportValue, which causes exported namespace members to be qualified inside their own namespace
    return this.compilerObject.symbolToString(
      symbol.compilerSymbol,
      enclosingDeclaration?.compilerNode,
      meaning ?? (SymbolFlags.All & ~SymbolFlags.ExportValue),
      flags,
    );
  }

  /**
   * Gets a signature from a node.
   * @param node - Node to get the signature from.
   */
  getSignatureFromNode(node: Node<ts.SignatureDeclaration>): Signature | undefined {
    const signature = this.compilerObject.getSignatureFromDeclaration(node.compilerNode);
    return signature == null ? undefined : this.#context.compilerFactory.getSignature(signature);
  }

  /**
   * Gets the exports of a module.
   * @param moduleSymbol - Module symbol.
   */
  getExportsOfModule(moduleSymbol: Symbol) {
    const symbols = this.compilerObject.getExportsOfModule(moduleSymbol.compilerSymbol);
    if (symbols == null || symbols.length === 0)
      return [];
    const { compilerFactory } = this.#context;
    const result = new Array<Symbol>(symbols.length);
    for (let i = 0; i < symbols.length; i++)
      result[i] = compilerFactory.getSymbol(symbols[i]);
    return result;
  }

  /**
   * Gets what each of the given files exports, paired with the declarations of the
   * symbol each name is exported on.
   *
   * This is `getExportsOfModule` for a batch of files, with the question of which
   * symbol a file is and the resolution of each export's declarations answered by the
   * same request. It exists because asking a whole project what it exports otherwise
   * costs three requests a file for something the checker has in hand — see
   * `ModuledNode#getExportedDeclarations`, its only caller.
   *
   * The declarations are the exported symbol's own, so an export specifier or an
   * import comes back as itself rather than as what it names.
   * @internal
   */
  _getExportedSymbolsOfFiles(filePaths: ReadonlyArray<string>): { name: string; declarations: Node[] }[][] {
    const compilerFactory = this.#context.compilerFactory;
    return this.compilerObject.getExportedSymbolsOfFiles(filePaths as string[]).map(exports =>
      exports.map(exported => ({
        name: exported.name,
        // a handle resolves to undefined when the file it points at has left the
        // program, which is not a declaration this project can hand back — the same
        // rule Symbol#getDeclarations follows
        declarations: exported.declarations
          .map(handle => handle.resolve())
          .filter((d): d is ts.Node => d != null)
          .map(d => compilerFactory.getNodeFromCompilerNode(d, compilerFactory.getSourceFileForNode(d))),
      }))
    );
  }

  /**
   * Gets the local target symbol of the provided export specifier.
   * @param exportSpecifier - Export specifier.
   */
  getExportSpecifierLocalTargetSymbol(exportSpecifier: ExportSpecifier) {
    const symbol = this.compilerObject.getExportSpecifierLocalTargetSymbol(exportSpecifier.compilerNode);
    return symbol == null ? undefined : this.#context.compilerFactory.getSymbol(symbol);
  }

  /**
   * Gets the resolved signature from a node or returns undefined if the signature can't be resolved.
   * @param node - Node to get the signature from.
   */
  getResolvedSignature(node: CallLikeExpression) {
    const resolvedSignature = this.compilerObject.getResolvedSignature(node.compilerNode);
    if (resolvedSignature == null || isUnresolvedSignature(this.compilerObject, node.compilerNode, resolvedSignature))
      return undefined;
    return this.#context.compilerFactory.getSignature(resolvedSignature);
  }

  /**
   * Gets the resolved signature from a node or throws if the signature cannot be resolved.
   * @param node - Node to get the signature from.
   * @param message - Optional error message.
   */
  getResolvedSignatureOrThrow(node: CallLikeExpression, message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getResolvedSignature(node), message ?? "Signature could not be resolved.", node);
  }

  /**
   * Gets the type arguments for a resolved signature.
   * @param signature - Resolved signature to get the type arguments for.
   */
  getTypeArgumentsForResolvedSignature(signature: Signature): Type[] {
    const typeArguments = this.compilerObject.getTypeArgumentsForResolvedSignature(signature.compilerSignature);
    if (typeArguments == null || typeArguments.length === 0)
      return [];
    const { compilerFactory } = this.#context;
    const result = new Array<Type>(typeArguments.length);
    for (let i = 0; i < typeArguments.length; i++)
      result[i] = compilerFactory.getType(typeArguments[i]);
    return result;
  }

  /**
   * Gets the base type of a literal type.
   *
   * For example, for a number literal type it will return the number type.
   * @param type - Literal type to get the base type of.
   */
  getBaseTypeOfLiteralType(type: Type) {
    return this.#context.compilerFactory.getType(this.compilerObject.getBaseTypeOfLiteralType(type.compilerType));
  }

  /**
   * Gets the base constraint of a type, or returns undefined if it does not have one.
   * @param type - Type to get the base constraint of.
   */
  getBaseConstraintOfType(type: Type): Type | undefined {
    const constraint = this.compilerObject.getBaseConstraintOfType(type.compilerType);
    return constraint == null ? undefined : this.#context.compilerFactory.getType(constraint);
  }

  /**
   * Gets the base constraint of a type, or throws if it does not have one.
   * @param type - Type to get the base constraint of.
   * @param message - Optional error message.
   */
  getBaseConstraintOfTypeOrThrow(type: Type, message?: string | (() => string)): Type {
    return errors.throwIfNullOrUndefined(this.getBaseConstraintOfType(type), message ?? "Expected to find a base constraint.");
  }

  /**
   * Gets the default type of a type parameter, or returns undefined if it does not have one or is not a type parameter.
   * @param type - Type parameter to get the default type of.
   */
  getDefaultFromTypeParameter(type: Type): Type | undefined {
    const compilerObject = this.compilerObject;
    if (!type.isTypeParameter())
      return undefined;

    const defaultType = compilerObject.getDefaultFromTypeParameter(type.compilerType);
    return defaultType == null ? undefined : this.#context.compilerFactory.getType(defaultType);
  }

  /**
   * Gets the default type of a type parameter, or throws if it does not have one or is not a type parameter.
   * @param type - Type parameter to get the default type of.
   * @param message - Optional error message.
   */
  getDefaultFromTypeParameterOrThrow(type: Type, message?: string | (() => string)): Type {
    return errors.throwIfNullOrUndefined(this.getDefaultFromTypeParameter(type), message ?? "Expected to find a default type.");
  }

  /**
   * Gets the widened type of a type.
   * @param type - Type to get the widened type of.
   */
  getWidenedType(type: Type): Type {
    return this.#context.compilerFactory.getType(this.compilerObject.getWidenedType(type.compilerType));
  }

  /**
   * Gets the type arguments from a type reference.
   * @param typeReference - Type reference.
   */
  getTypeArguments(typeReference: Type) {
    const typeArgs = this.compilerObject.getTypeArguments(typeReference.compilerType as ts.TypeReference);
    if (typeArgs.length === 0)
      return [];
    const { compilerFactory } = this.#context;
    const result = new Array<Type>(typeArgs.length);
    for (let i = 0; i < typeArgs.length; i++)
      result[i] = compilerFactory.getType(typeArgs[i]);
    return result;
  }

  /** Checks if a type is assignable to another type. */
  isTypeAssignableTo(sourceType: Type, targetType: Type) {
    return this.compilerObject.isTypeAssignableTo(sourceType.compilerType, targetType.compilerType);
  }

  /**
   * Checks if the provided type is the `Array` or `ReadonlyArray` type from lib.d.ts.
   * @param type - Type to check.
   */
  isArrayType(type: Type): boolean {
    return this.compilerObject.isArrayType(type.compilerType);
  }

  /**
   * Checks if the provided type is assignable to `ReadonlyArray<any>`.
   * @param type - Type to check.
   */
  isArrayLikeType(type: Type): boolean {
    return this.compilerObject.isArrayLikeType(type.compilerType);
  }

  /**
   * Checks if the provided type is a tuple type.
   * @param type - Type to check.
   */
  isTupleType(type: Type): boolean {
    return this.compilerObject.isTupleType(type.compilerType);
  }

  /**
   * Checks if a parameter declaration is semantically optional according to the type checker.
   * @param node - Parameter declaration to check.
   */
  isOptionalParameter(node: ParameterDeclaration): boolean {
    return this.compilerObject.isOptionalParameter(node.compilerNode);
  }

  /**
   * Runs the provided callback with the specified cancellation token.
   * @param token - Cancellation token.
   * @param cb - Callback to execute with this type checker.
   */
  runWithCancellationToken<T>(token: ts.CancellationToken, cb: (checker: TypeChecker) => T): T {
    token.throwIfCancellationRequested();
    return cb(this);
  }

  /**
   * Gets the intrinsic `any` type.
   *
   * There are multiple types that act as `any` used internally in the compiler,
   * so the type returned by this function should not be used in equality checks to determine if another type
   * is `any`. Instead, use `type.isAny()`.
   */
  getAnyType(): Type {
    return this.#context.compilerFactory.getType(this.compilerObject.getAnyType());
  }

  /**
   * Gets the intrinsic `string` type.
   */
  getStringType(): Type {
    return this.#context.compilerFactory.getType(this.compilerObject.getStringType());
  }

  /**
   * Gets the string literal type for the specified value.
   * @param value - String literal value.
   */
  getStringLiteralType(value: string): Type<ts.StringLiteralType> {
    return this.#context.compilerFactory.getType(this.compilerObject.getStringLiteralType(value) as ts.StringLiteralType);
  }

  /**
   * Gets the intrinsic `number` type.
   */
  getNumberType(): Type {
    return this.#context.compilerFactory.getType(this.compilerObject.getNumberType());
  }

  /**
   * Gets the number literal type for the specified value.
   * @param value - Number literal value.
   */
  getNumberLiteralType(value: number): Type<ts.NumberLiteralType> {
    return this.#context.compilerFactory.getType(this.compilerObject.getNumberLiteralType(value) as ts.NumberLiteralType);
  }

  /**
   * Gets the intrinsic `bigint` type.
   */
  getBigIntType(): Type {
    return this.#context.compilerFactory.getType(this.compilerObject.getBigIntType());
  }

  /**
   * Gets the bigint literal type for the specified value.
   * @param value - BigInt literal value.
   */
  getBigIntLiteralType(value: bigint | ts.PseudoBigInt): Type<ts.BigIntLiteralType> {
    return this.#context.compilerFactory.getType(this.compilerObject.getBigIntLiteralType(toBigInt(value)) as ts.BigIntLiteralType);
  }

  /**
   * Gets the intrinsic `boolean` type.
   */
  getBooleanType(): Type {
    return this.#context.compilerFactory.getType(this.compilerObject.getBooleanType());
  }

  /**
   * Gets the intrinsic `unknown` type.
   */
  getUnknownType(): Type {
    return this.#context.compilerFactory.getType(this.compilerObject.getUnknownType());
  }

  /**
   * Gets the intrinsic `false` type.
   */
  getFalseType(): Type {
    return this.#context.compilerFactory.getType(this.compilerObject.getFalseType());
  }

  /**
   * Gets the intrinsic `true` type.
   */
  getTrueType(): Type {
    return this.#context.compilerFactory.getType(this.compilerObject.getTrueType());
  }

  /**
   * Gets the intrinsic `void` type.
   */
  getVoidType(): Type {
    return this.#context.compilerFactory.getType(this.compilerObject.getVoidType());
  }

  /**
   * Gets the intrinsic `undefined` type.
   *
   * There are multiple types that act as `undefined` used internally in the compiler
   * depending on compiler options, so the type returned by this function should not be used in equality checks to determine
   * if another type is `undefined`. Instead, use `type.isUndefined()`.
   */
  getUndefinedType(): Type {
    return this.#context.compilerFactory.getType(this.compilerObject.getUndefinedType());
  }

  /**
   * Gets the intrinsic `null` type.
   *
   * There are multiple types that act as `null` used internally in the compiler,
   * so the type returned by this function should not be used in equality checks to determine if another type
   * is `null`. Instead, use `type.isNull()`.
   */
  getNullType(): Type {
    return this.#context.compilerFactory.getType(this.compilerObject.getNullType());
  }

  /**
   * Gets the intrinsic `symbol` type.
   */
  getESSymbolType(): Type {
    return this.#context.compilerFactory.getType(this.compilerObject.getESSymbolType());
  }

  /**
   * Gets the intrinsic `never` type.
   *
   * There are multiple types that act as `never` used internally in the compiler,
   * so the type returned by this function should not be used in equality checks to determine if another type
   * is `never`. Instead, use `type.isNever()`.
   */
  getNeverType(): Type {
    return this.#context.compilerFactory.getType(this.compilerObject.getNeverType());
  }

  /**
   * Gets the intrinsic `object` type.
   */
  getNonPrimitiveType(): Type {
    return this.#context.compilerFactory.getType(this.compilerObject.getNonPrimitiveType());
  }

  /** @internal */
  #getDefaultTypeFormatFlags(type: Type, enclosingNode?: Node) {
    let formatFlags = enclosingNode != null && enclosingNode.getKind() === SYNTAX_KIND_TYPE_ALIAS_DECLARATION
      ? DEFAULT_TYPE_ALIAS_FORMAT_FLAGS
      : DEFAULT_TYPE_FORMAT_FLAGS;

    // The checker honours `UseTypeOfFunction` for a function expression or arrow function
    // assigned to a module-level variable, printing `typeof f` where the signature used to
    // be printed. Leave the flag off for those types so the signature is kept.
    if (isTypeOfModuleLevelFunctionExpression(type))
      formatFlags &= ~TypeFormatFlags.UseTypeOfFunction;

    return formatFlags;
  }

  /**
   * Gets the shorthand assignment value symbol of the provided node.
   */
  getShorthandAssignmentValueSymbol(node: Node) {
    const symbol = this.compilerObject.getShorthandAssignmentValueSymbol(node.compilerNode);
    return symbol ? this.#context.compilerFactory.getSymbol(symbol) : undefined;
  }

  resolveName(name: string, location: Node | undefined, meaning: SymbolFlags, excludeGlobals: boolean) {
    const symbol = this.compilerObject.resolveName(name, meaning, location?.compilerNode, excludeGlobals);
    return symbol ? this.#context.compilerFactory.getSymbol(symbol) : undefined;
  }
}

/**
 * Whether the type is the anonymous type of a function expression or arrow function
 * declared in a module-level variable statement.
 *
 * The checker writes `typeof` for those on top of the function declarations and static
 * methods it has always written it for, so this is the set where `UseTypeOfFunction`
 * turns a printed signature into a `typeof`.
 */
function isTypeOfModuleLevelFunctionExpression(type: Type) {
  const symbol = type.compilerType.getSymbol();
  if (symbol == null || (symbol.flags & SymbolFlags.Function) === 0)
    return false;
  const declarations = symbol.declarations;
  if (declarations == null || declarations.length === 0)
    return false;
  return declarations.every(handle => {
    if (handle.kind !== SyntaxKind.FunctionExpression && handle.kind !== SyntaxKind.ArrowFunction)
      return false;
    const declaration = handle.resolve();
    const statement = declaration?.parent?.parent?.parent;
    return statement != null && ts.isVariableDeclaration(declaration!.parent) && ts.isVariableDeclarationList(declaration!.parent.parent)
      && ts.isVariableStatement(statement) && (ts.isSourceFile(statement.parent) || ts.isModuleBlock(statement.parent));
  });
}

function isUnresolvedSignature(checker: ts.TypeChecker, node: ts.CallLikeExpression, signature: ts.Signature): boolean {
  if (checker.isUnknownSignature(signature))
    return true;
  if (signature.declaration != null)
    return false;
  if (
    signature.parameters.length > 0
    || signature.thisParameter != null
    || (signature.typeParameters != null && signature.typeParameters.length > 0)
    || signature.target != null
  ) {
    return false;
  }

  // fallback signatures (anySignature, resolvingSignature, silentNeverSignature)
  // lack a declaration, parameters, type parameters, and target, and return any/never
  if ((signature.getReturnType().flags & TYPE_FLAG_ANY_OR_NEVER) === 0)
    return false;

  // synthesized mixin construct signatures can have no declaration and collapse to returning any/never
  const constructTarget = ts.isNewExpression(node) || (ts.isCallExpression(node) && node.expression.kind === SYNTAX_KIND_SUPER_KEYWORD)
    ? node.expression
    : ts.isJsxOpeningLikeElement(node)
    ? node.tagName
    : undefined;
  if (constructTarget != null) {
    const apparentType = checker.getApparentType(checker.getNonNullableType(checker.getTypeAtLocation(constructTarget)));
    if (checker.getSignaturesOfType(apparentType, ts.SignatureKind.Construct).some(s => s.id === signature.id))
      return false;
  }

  // union/intersection call signatures without declaration may also return any/never
  if (ts.isCallExpression(node)) {
    const apparentType = checker.getApparentType(checker.getNonNullableType(checker.getTypeAtLocation(node.expression)));
    if (checker.getSignaturesOfType(apparentType, ts.SignatureKind.Call).some(s => s.id === signature.id || s.declaration == null))
      return false;
  }

  return true;
}

function toBigInt(value: bigint | ts.PseudoBigInt): bigint {
  if (typeof value === "bigint")
    return value;

  const parsed = BigInt(value.base10Value);
  return value.negative ? -parsed : parsed;
}

// the checker is handed the same handles, so one that has gone stale must read
// the same way here as it does when the type or symbol is asked directly
wrapStaleHandleErrors(TypeChecker.prototype);
