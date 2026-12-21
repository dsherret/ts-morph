import { ElementFlags, errors, IndexKind, ObjectFlags, SymbolFlags, ts, TypeFlags, TypeFormatFlags } from "@ts-morph/common";
import { ProjectContext } from "../../ProjectContext";
import { getNotFoundErrorMessageForNameOrFindFunction } from "../../utils";
import { NamedTupleMember, Node, ParameterDeclaration } from "../ast";
import { Signature, Symbol } from "../symbols";
import { IndexInfo } from "./IndexInfo";
import { TypeParameter } from "./TypeParameter";

export class Type<TType extends ts.Type = ts.Type> {
  /** @internal */
  readonly _context: ProjectContext;
  /** @internal */
  readonly #compilerType: TType;

  /**
   * Gets the underlying compiler type.
   */
  get compilerType() {
    return this.#compilerType;
  }

  /**
   * Initializes a new instance of Type.
   * @private
   * @param context - Project context.
   * @param type - Compiler type.
   */
  constructor(context: ProjectContext, type: TType) {
    this._context = context;
    this.#compilerType = type;
  }

  /**
   * Gets the type text.
   * @param enclosingNode - The enclosing node.
   * @param typeFormatFlags - Format flags for the type text.
   */
  getText(enclosingNode?: Node, typeFormatFlags?: TypeFormatFlags): string {
    return this._context.typeChecker.getTypeText(this, enclosingNode, typeFormatFlags);
  }

  /**
   * Gets the alias symbol if it exists.
   */
  getAliasSymbol(): Symbol | undefined {
    return this.compilerType.aliasSymbol == null ? undefined : this._context.compilerFactory.getSymbol(this.compilerType.aliasSymbol);
  }

  /**
   * Gets the alias symbol if it exists, or throws.
   */
  getAliasSymbolOrThrow(message?: string | (() => string)): Symbol {
    return errors.throwIfNullOrUndefined(this.getAliasSymbol(), message ?? "Expected to find an alias symbol.");
  }

  /**
   * Gets the alias type arguments.
   */
  getAliasTypeArguments(): Type[] {
    const aliasTypeArgs = this.compilerType.aliasTypeArguments;
    if (aliasTypeArgs == null || aliasTypeArgs.length === 0)
      return [];
    const { compilerFactory } = this._context;
    const result = new Array<Type>(aliasTypeArgs.length);
    for (let i = 0; i < aliasTypeArgs.length; i++)
      result[i] = compilerFactory.getType(aliasTypeArgs[i]);
    return result;
  }

  /**
   * Gets the apparent type.
   */
  getApparentType(): Type {
    return this._context.typeChecker.getApparentType(this);
  }

  /**
   * Gets the awaited type.
   */
  getAwaitedType(): Type | undefined {
    return this._context.typeChecker.getAwaitedType(this);
  }

  /**
   * Gets the awaited type or throws if it does not exist.
   * @param message - Optional error message.
   */
  getAwaitedTypeOrThrow(message?: string | (() => string)): Type {
    return this._context.typeChecker.getAwaitedTypeOrThrow(this, message);
  }

  /**
   * Gets the array element type or throws if it doesn't exist (ex. for `T[]` it would be `T`).
   */
  getArrayElementTypeOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getArrayElementType(), message ?? "Expected to find an array element type.");
  }

  /**
   * Gets the array element type or returns undefined if it doesn't exist (ex. for `T[]` it would be `T`).
   */
  getArrayElementType() {
    if (!this.isArray())
      return undefined;
    const typeArg = this._context.typeChecker.compilerObject.getTypeArguments(this.compilerType as unknown as ts.TypeReference)[0];
    return typeArg == null ? undefined : this._context.compilerFactory.getType(typeArg);
  }

  /**
   * Gets the base types.
   */
  getBaseTypes() {
    const baseTypes = this.compilerType.getBaseTypes();
    if (baseTypes == null || baseTypes.length === 0)
      return [];
    const { compilerFactory } = this._context;
    const result = new Array<Type<ts.BaseType>>(baseTypes.length);
    for (let i = 0; i < baseTypes.length; i++)
      result[i] = compilerFactory.getType(baseTypes[i]);
    return result;
  }

  /**
   * Gets the base type of a literal type.
   *
   * For example, for a number literal type it will return the number type.
   */
  getBaseTypeOfLiteralType() {
    return this._context.typeChecker.getBaseTypeOfLiteralType(this);
  }

  /**
   * Gets the call signatures.
   */
  getCallSignatures(): Signature[] {
    const signatures = this.compilerType.getCallSignatures();
    if (signatures.length === 0)
      return [];
    const { compilerFactory } = this._context;
    const result = new Array<Signature>(signatures.length);
    for (let i = 0; i < signatures.length; i++)
      result[i] = compilerFactory.getSignature(signatures[i]);
    return result;
  }

  /**
   * Gets the construct signatures.
   */
  getConstructSignatures(): Signature[] {
    const signatures = this.compilerType.getConstructSignatures();
    if (signatures.length === 0)
      return [];
    const { compilerFactory } = this._context;
    const result = new Array<Signature>(signatures.length);
    for (let i = 0; i < signatures.length; i++)
      result[i] = compilerFactory.getSignature(signatures[i]);
    return result;
  }

  /**
   * Gets the constraint or throws if it doesn't exist.
   */
  getConstraintOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getConstraint(), message ?? "Expected to find a constraint.");
  }

  /**
   * Gets the constraint or returns undefined if it doesn't exist.
   */
  getConstraint() {
    const constraint = this.compilerType.getConstraint();
    return constraint == null ? undefined : this._context.compilerFactory.getType(constraint);
  }

  /**
   * Gets the base constraint or throws if it doesn't exist.
   * @param message - Optional error message.
   */
  getBaseConstraintOrThrow(message?: string | (() => string)): Type {
    return this._context.typeChecker.getBaseConstraintOfTypeOrThrow(this, message);
  }

  /**
   * Gets the base constraint or returns undefined if it doesn't exist.
   *
   * Resolves chained type parameter constraints and returns undefined for circular constraints.
   */
  getBaseConstraint(): Type | undefined {
    return this._context.typeChecker.getBaseConstraintOfType(this);
  }

  /**
   * Gets the default type or throws if it doesn't exist.
   */
  getDefaultOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getDefault(), message ?? "Expected to find a default type.");
  }

  /**
   * Gets the default type or returns undefined if it doesn't exist.
   */
  getDefault() {
    const defaultType = this.compilerType.getDefault();
    return defaultType == null ? undefined : this._context.compilerFactory.getType(defaultType);
  }

  /**
   * Gets the properties of the type.
   */
  getProperties(): Symbol[] {
    const properties = this.compilerType.getProperties();
    if (properties.length === 0)
      return [];
    const { compilerFactory } = this._context;
    const result = new Array<Symbol>(properties.length);
    for (let i = 0; i < properties.length; i++)
      result[i] = compilerFactory.getSymbol(properties[i]);
    return result;
  }

  /**
   * Gets a property or throws if it doesn't exist.
   * @param name - By a name.
   */
  getPropertyOrThrow(name: string): Symbol;
  /**
   * Gets a property or throws if it doesn't exist.
   * @param findFunction - Function for searching for a property.
   */
  getPropertyOrThrow(findFunction: (declaration: Symbol) => boolean): Symbol;
  /** @internal */
  getPropertyOrThrow(nameOrFindFunction: string | ((declaration: Symbol) => boolean)): Symbol;
  getPropertyOrThrow(nameOrFindFunction: string | ((declaration: Symbol) => boolean)): Symbol {
    const property = this.getProperty(nameOrFindFunction);
    if (property != null)
      return property;
    throw new errors.InvalidOperationError(getNotFoundErrorMessageForNameOrFindFunction("symbol property", nameOrFindFunction));
  }

  /**
   * Gets a property or returns undefined if it does not exist.
   * @param name - By a name.
   */
  getProperty(name: string): Symbol | undefined;
  /**
   * Gets a property or returns undefined if it does not exist.
   * @param findFunction - Function for searching for a property.
   */
  getProperty(findFunction: (declaration: Symbol) => boolean): Symbol | undefined;
  /** @internal */
  getProperty(nameOrFindFunction: string | ((declaration: Symbol) => boolean)): Symbol | undefined;
  getProperty(nameOrFindFunction: string | ((declaration: Symbol) => boolean)): Symbol | undefined {
    return this.#findProperty(this.compilerType.getProperties(), nameOrFindFunction);
  }

  /**
   * Gets the apparent properties of the type.
   */
  getApparentProperties(): Symbol[] {
    const properties = this.compilerType.getApparentProperties();
    if (properties.length === 0)
      return [];
    const { compilerFactory } = this._context;
    const result = new Array<Symbol>(properties.length);
    for (let i = 0; i < properties.length; i++)
      result[i] = compilerFactory.getSymbol(properties[i]);
    return result;
  }

  /**
   * Gets an apparent property or throws if it does not exist.
   * @param name - By a name.
   * @param message - Optional error message.
   */
  getApparentPropertyOrThrow(name: string, message?: string | (() => string)): Symbol;
  /**
   * Gets an apparent property or throws if it does not exist.
   * @param findFunction - Function for searching for an apparent property.
   * @param message - Optional error message.
   */
  getApparentPropertyOrThrow(findFunction: (declaration: Symbol) => boolean, message?: string | (() => string)): Symbol;
  /** @internal */
  getApparentPropertyOrThrow(nameOrFindFunction: string | ((declaration: Symbol) => boolean), message?: string | (() => string)): Symbol;
  getApparentPropertyOrThrow(nameOrFindFunction: string | ((declaration: Symbol) => boolean), message?: string | (() => string)): Symbol {
    const property = this.getApparentProperty(nameOrFindFunction);
    if (property != null)
      return property;
    throw new errors.InvalidOperationError(
      typeof message === "function"
        ? message()
        : message ?? getNotFoundErrorMessageForNameOrFindFunction("apparent symbol property", nameOrFindFunction),
    );
  }

  /**
   * Gets an apparent property.
   * @param name - By a name.
   * @param findFunction - Function for searching for an apparent property.
   */
  getApparentProperty(name: string): Symbol | undefined;
  getApparentProperty(findFunction: (declaration: Symbol) => boolean): Symbol | undefined;
  /** @internal */
  getApparentProperty(nameOrFindFunction: string | ((declaration: Symbol) => boolean)): Symbol | undefined;
  getApparentProperty(nameOrFindFunction: string | ((declaration: Symbol) => boolean)): Symbol | undefined {
    return this.#findProperty(this.compilerType.getApparentProperties(), nameOrFindFunction);
  }

  /**
   * Gets the discriminant properties of a union type.
   *
   * Returns an empty array if this is not a union type or has no discriminant properties.
   * For nullable unions (ex. `Shape | undefined`), call `getNonNullableType().getDiscriminantProperties()`
   * to inspect the non-nullable constituents.
   */
  getDiscriminantProperties(): Symbol[] {
    if (!this.isUnion() || this.isBoolean())
      return [];

    const checker = this._context.typeChecker.compilerObject;
    const constituents = getActiveUnionConstituents(checker, this.compilerType);
    if (constituents.length < 2)
      return [];

    const unionProperties = this.compilerType.getProperties();
    if (unionProperties.length === 0)
      return [];

    const internalPropCache: InternalPropertyLookupCache = {};
    const result: Symbol[] = [];
    for (const unionProp of unionProperties) {
      if (isDiscriminantProperty(checker, unionProp, constituents, internalPropCache))
        result.push(this._context.compilerFactory.getSymbol(unionProp));
    }

    return result;
  }

  /**
   * Gets if the type is possibly null or undefined.
   */
  isNullable() {
    if (!this.isUnion())
      return false;
    const types = this.compilerType.types;
    for (let i = 0; i < types.length; i++) {
      if ((types[i].flags & (TypeFlags.Null | TypeFlags.Undefined)) !== 0)
        return true;
    }
    return false;
  }

  /**
   * Gets the non-nullable type.
   */
  getNonNullableType(): Type {
    return this._context.compilerFactory.getType(this.compilerType.getNonNullableType());
  }

  /**
   * Gets the number index type.
   */
  getNumberIndexType(): Type | undefined {
    const numberIndexType = this.compilerType.getNumberIndexType();
    return numberIndexType == null ? undefined : this._context.compilerFactory.getType(numberIndexType);
  }

  /**
   * Gets the string index type.
   */
  getStringIndexType(): Type | undefined {
    const stringIndexType = this.compilerType.getStringIndexType();
    return stringIndexType == null ? undefined : this._context.compilerFactory.getType(stringIndexType);
  }

  /**
   * Gets the symbol index type.
   */
  getSymbolIndexType(): Type | undefined {
    const indexInfos = this._context.typeChecker.compilerObject.getIndexInfosOfType(this.compilerType);
    for (let i = 0; i < indexInfos.length; i++) {
      if ((indexInfos[i].keyType.flags & TypeFlags.ESSymbol) !== 0)
        return this._context.compilerFactory.getType(indexInfos[i].type);
    }
    return undefined;
  }

  /**
   * Gets the index type for the specified index kind.
   * @param kind - Index kind.
   */
  getIndexTypeOfType(kind: IndexKind): Type | undefined {
    return this._context.typeChecker.getIndexTypeOfType(this, kind);
  }

  /**
   * Gets the index type for the specified index kind or throws if it does not exist.
   * @param kind - Index kind.
   * @param message - Optional error message.
   */
  getIndexTypeOfTypeOrThrow(kind: IndexKind, message?: string | (() => string)): Type {
    return this._context.typeChecker.getIndexTypeOfTypeOrThrow(this, kind, message);
  }

  /**
   * Gets the index infos of the type.
   */
  getIndexInfos(): IndexInfo[] {
    return this._context.typeChecker.getIndexInfosOfType(this);
  }

  /**
   * Gets the index info for the specified index kind.
   * @param kind - Index kind.
   */
  getIndexInfo(kind: IndexKind): IndexInfo | undefined {
    return this._context.typeChecker.getIndexInfoOfType(this, kind);
  }

  /**
   * Gets the index info for the specified index kind or throws if it does not exist.
   * @param kind - Index kind.
   * @param message - Optional error message.
   */
  getIndexInfoOrThrow(kind: IndexKind, message?: string | (() => string)): IndexInfo {
    return this._context.typeChecker.getIndexInfoOfTypeOrThrow(this, kind, message);
  }

  /**
   * Returns the generic type when the type is a type reference, returns itself when it's
   * already a generic type, or otherwise returns undefined.
   *
   * For example:
   *
   * - Given type reference `Promise<string>` returns `Promise<T>`.
   * - Given generic type `Promise<T>` returns the same `Promise<T>`.
   * - Given `string` returns `undefined`.
   */
  getTargetType(): Type<ts.GenericType> | undefined {
    const targetType = (this.compilerType as any as ts.TypeReference).target || undefined;
    return targetType == null ? undefined : this._context.compilerFactory.getType(targetType);
  }

  /**
   * Returns the generic type when the type is a type reference, returns itself when it's
   * already a generic type, or otherwise throws an error.
   *
   * For example:
   *
   * - Given type reference `Promise<string>` returns `Promise<T>`.
   * - Given generic type `Promise<T>` returns the same `Promise<T>`.
   * - Given `string` throws an error.
   */

  getTargetTypeOrThrow(message?: string | (() => string)): Type<ts.GenericType> {
    return errors.throwIfNullOrUndefined(this.getTargetType(), message ?? "Expected to find the target type.");
  }

  /**
   * Gets type arguments.
   */
  getTypeArguments(): Type[] {
    return this._context.typeChecker.getTypeArguments(this);
  }

  /**
   * Gets the individual element types of the tuple.
   */
  getTupleElements(): Type[] {
    return this.isTuple() ? this.getTypeArguments() : [];
  }

  /**
   * Gets the flags for each element of the tuple (ex. required, optional, rest, or variadic).
   *
   * Returns an empty array if this is not a tuple type.
   */
  getTupleElementFlags(): ElementFlags[] {
    const tupleTarget = this.#getTupleTargetType();
    return tupleTarget == null ? [] : [...tupleTarget.elementFlags];
  }

  /**
   * Gets the tuple element labels, with `undefined` for unlabeled elements.
   *
   * Returns an empty array if this is not a tuple type.
   */
  getTupleElementLabels(): (string | undefined)[] {
    const tupleTarget = this.#getTupleTargetType();
    if (tupleTarget == null)
      return [];

    const declarations = tupleTarget.labeledElementDeclarations;
    const count = tupleTarget.elementFlags.length;
    const result = new Array<string | undefined>(count);
    for (let i = 0; i < count; i++) {
      const decl = declarations?.[i];
      result[i] = decl != null && ts.isIdentifier(decl.name) ? ts.idText(decl.name) : undefined;
    }
    return result;
  }

  /**
   * Gets the declarations of labeled tuple elements, with `undefined` for unlabeled elements.
   *
   * Returns an empty array if this is not a tuple type.
   */
  getTupleElementLabelDeclarations(): (NamedTupleMember | ParameterDeclaration | undefined)[] {
    const tupleTarget = this.#getTupleTargetType();
    if (tupleTarget == null)
      return [];

    const declarations = tupleTarget.labeledElementDeclarations;
    const count = tupleTarget.elementFlags.length;
    const { compilerFactory } = this._context;
    const result = new Array<NamedTupleMember | ParameterDeclaration | undefined>(count);
    for (let i = 0; i < count; i++) {
      const decl = declarations?.[i];
      if (decl == null || !ts.isIdentifier(decl.name) || (decl.flags & ts.NodeFlags.Synthesized) !== 0) {
        result[i] = undefined;
        continue;
      }
      const sourceFile = compilerFactory.getSourceFileForNode(decl);
      result[i] = sourceFile == null ? undefined : compilerFactory.getNodeFromCompilerNode(decl, sourceFile);
    }
    return result;
  }

  /**
   * Gets the union types (ex. for `T | U` it returns the array `[T, U]`).
   */
  getUnionTypes(): Type[] {
    if (!this.isUnion())
      return [];

    const types = this.compilerType.types;
    if (types.length === 0)
      return [];
    const { compilerFactory } = this._context;
    const result = new Array<Type>(types.length);
    for (let i = 0; i < types.length; i++)
      result[i] = compilerFactory.getType(types[i]);
    return result;
  }

  /**
   * Gets the intersection types (ex. for `T & U` it returns the array `[T, U]`).
   */
  getIntersectionTypes(): Type[] {
    if (!this.isIntersection())
      return [];

    const types = (this.compilerType as any as ts.IntersectionType).types;
    if (types.length === 0)
      return [];
    const { compilerFactory } = this._context;
    const result = new Array<Type>(types.length);
    for (let i = 0; i < types.length; i++)
      result[i] = compilerFactory.getType(types[i]);
    return result;
  }

  /**
   * Gets the literal text segments of a template literal type (ex. for `` `prefix-${string}-suffix` `` it returns `["prefix-", "-suffix"]`).
   *
   * Returns an empty array if this is not a template literal type.
   */
  getTemplateLiteralTexts(): string[] {
    if (!this.isTemplateLiteral())
      return [];

    return [...this.compilerType.texts];
  }

  /**
   * Gets the interpolated types of a template literal type (ex. for `` `prefix-${string}-${number}` `` it returns `[string, number]`).
   *
   * Returns an empty array if this is not a template literal type.
   */
  getTemplateLiteralTypes(): Type[] {
    if (!this.isTemplateLiteral())
      return [];

    const types = this.compilerType.types;
    if (types.length === 0)
      return [];
    const { compilerFactory } = this._context;
    const result = new Array<Type>(types.length);
    for (let i = 0; i < types.length; i++)
      result[i] = compilerFactory.getType(types[i]);
    return result;
  }

  /**
   * Gets the value of a literal or returns undefined if this is not a literal type.
   */
  getLiteralValue() {
    return (this.compilerType as any as ts.LiteralType | undefined)?.value;
  }

  /**
   * Gets the value of the literal or throws if this is not a literal type.
   */
  getLiteralValueOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getLiteralValue(), message ?? "Type was not a literal type.");
  }

  /**
   * Gets the fresh type of the literal or returns undefined if this is not a literal type.
   *
   * Note: I have no idea what this means. Please help contribute to these js docs if you know.
   */
  getLiteralFreshType() {
    const type = (this.compilerType as any as ts.LiteralType | undefined)?.freshType;
    return type == null ? undefined : this._context.compilerFactory.getType(type);
  }

  /**
   * Gets the fresh type of the literal or throws if this is not a literal type.
   *
   * Note: I have no idea what this means. Please help contribute to these js docs if you know.
   */
  getLiteralFreshTypeOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getLiteralFreshType(), message ?? "Type was not a literal type.");
  }

  /**
   * Gets the regular type of the literal or returns undefined if this is not a literal type.
   *
   * Note: I have no idea what this means. Please help contribute to these js docs if you know.
   */
  getLiteralRegularType() {
    const type = (this.compilerType as any as ts.LiteralType | undefined)?.regularType;
    return type == null ? undefined : this._context.compilerFactory.getType(type);
  }

  /**
   * Gets the regular type of the literal or throws if this is not a literal type.
   *
   * Note: I have no idea what this means. Please help contribute to these js docs if you know.
   */
  getLiteralRegularTypeOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getLiteralRegularType(), message ?? "Type was not a literal type.");
  }

  /**
   * Gets the symbol of the type.
   */
  getSymbol(): Symbol | undefined {
    const tsSymbol = this.compilerType.getSymbol();
    return tsSymbol == null ? undefined : this._context.compilerFactory.getSymbol(tsSymbol);
  }

  /**
   * Gets the symbol of the type or throws.
   */
  getSymbolOrThrow(message?: string | (() => string)): Symbol {
    return errors.throwIfNullOrUndefined(this.getSymbol(), message ?? "Expected to find a symbol.");
  }

  /**
   * Gets the widened type.
   */
  getWidenedType(): Type {
    return this._context.typeChecker.getWidenedType(this);
  }

  /**
   * Gets if the type is assignable to another type.
   */
  isAssignableTo(target: Type) {
    return this._context.typeChecker.isTypeAssignableTo(this, target);
  }

  /**
   * Gets if this is an anonymous type.
   */
  isAnonymous() {
    return this.#hasObjectFlag(ObjectFlags.Anonymous);
  }

  /**
   * Gets if this is an any type.
   */
  isAny() {
    return this.#hasTypeFlag(TypeFlags.Any);
  }

  /**
   * Gets if this is a never type.
   */
  isNever() {
    return this.#hasTypeFlag(TypeFlags.Never);
  }

  /**
   * Gets if this is an array type (`Array<T>` or `ReadonlyArray<T>`).
   */
  isArray(): boolean {
    return this._context.typeChecker.isArrayType(this);
  }

  /**
   * Gets if this is a readonly array type (`ReadonlyArray<T>`).
   */
  isReadonlyArray(): boolean {
    return this.isArray() && this.compilerType.getSymbol()?.getName() === "ReadonlyArray";
  }

  /**
   * Gets if this is an array-like type (assignable to `ReadonlyArray<any>`).
   */
  isArrayLike(): boolean {
    return this._context.typeChecker.isArrayLikeType(this);
  }

  /**
   * Gets if this is a template literal type.
   */
  isTemplateLiteral(): this is Type<ts.TemplateLiteralType> {
    return this.#hasTypeFlag(TypeFlags.TemplateLiteral);
  }

  /**
   * Gets if this is a boolean type.
   */
  isBoolean() {
    return this.#hasTypeFlag(TypeFlags.Boolean);
  }

  /**
   * Gets if this is a string type.
   */
  isString() {
    return this.#hasTypeFlag(TypeFlags.String);
  }

  /**
   * Gets if this is a number type.
   */
  isNumber() {
    return this.#hasTypeFlag(TypeFlags.Number);
  }

  /**
   * Gets if this is a BigInt.
   */
  isBigInt() {
    return this.#hasTypeFlag(TypeFlags.BigInt);
  }

  /**
   * Gets if this is the `symbol` type.
   */
  isESSymbol(): boolean {
    return this.#hasTypeFlag(TypeFlags.ESSymbol);
  }

  /**
   * Gets if this is a `unique symbol` type.
   */
  isUniqueESSymbol(): this is Type<ts.UniqueESSymbolType> {
    return this.#hasTypeFlag(TypeFlags.UniqueESSymbol);
  }

  /**
   * Gets if this is a literal type.
   */
  isLiteral() {
    // todo: remove this when https://github.com/Microsoft/TypeScript/issues/26075 is fixed
    const isBooleanLiteralForTs3_0 = this.isBooleanLiteral();
    return this.compilerType.isLiteral() || isBooleanLiteralForTs3_0;
  }

  /**
   * Gets if this is a boolean literal type.
   */
  isBooleanLiteral() {
    return this.#hasTypeFlag(TypeFlags.BooleanLiteral);
  }

  /**
   * Gets if this is a BigInt literal type.
   */
  isBigIntLiteral() {
    return this.#hasTypeFlag(TypeFlags.BigIntLiteral);
  }

  /**
   * Gets if this is an enum literal type.
   */
  isEnumLiteral() {
    return this.#hasTypeFlag(TypeFlags.EnumLiteral) && !this.isUnion();
  }

  /**
   * Gets if this is a number literal type.
   */
  isNumberLiteral(): this is Type<ts.NumberLiteralType> {
    return this.#hasTypeFlag(TypeFlags.NumberLiteral);
  }

  /**
   * Gets if this is a string literal type.
   */
  isStringLiteral(): this is Type<ts.StringLiteralType> {
    return this.compilerType.isStringLiteral();
  }

  /**
   * Gets if this is a callable type.
   */
  isCallable(): boolean {
    if (this.isAny() || this.isNull() || this.isUndefined() || this.isNever())
      return false;

    const checker = this._context.typeChecker.compilerObject;
    const apparentType = checker.getApparentType(this.compilerType);
    if ((apparentType.flags & (TypeFlags.Any | TypeFlags.Null | TypeFlags.Undefined | TypeFlags.Never)) !== 0)
      return false;

    if (apparentType.getCallSignatures().length > 0)
      return true;

    return this.#isUntypedFunctionType(apparentType);
  }

  /**
   * Gets if this is a class type.
   */
  isClass(): this is Type<ts.InterfaceType> {
    return this.compilerType.isClass();
  }

  /**
   * Gets if this is a class or interface type.
   */
  isClassOrInterface(): this is Type<ts.InterfaceType> {
    return this.compilerType.isClassOrInterface();
  }

  /**
   * Gets if this is an enum type.
   */
  isEnum() {
    const hasEnumFlag = this.#hasTypeFlag(TypeFlags.Enum);
    if (hasEnumFlag)
      return true;

    if (this.isEnumLiteral()) {
      // literal enums with a single distinct value collapse to a non-union EnumLiteral type equal to their own base type
      return this._context.typeChecker.compilerObject.getBaseTypeOfLiteralType(this.compilerType) === this.compilerType;
    }

    const symbol = this.compilerType.getSymbol();
    if (symbol == null)
      return false;

    const valueDeclaration = symbol.valueDeclaration;
    return valueDeclaration != null && ts.isEnumDeclaration(valueDeclaration);
  }

  /**
   * Gets if this is an interface type.
   */
  isInterface(): this is Type<ts.InterfaceType> {
    return this.#hasObjectFlag(ObjectFlags.Interface);
  }

  /**
   * Gets if this is an object type.
   */
  isObject(): this is Type<ts.ObjectType> {
    return this.#hasTypeFlag(TypeFlags.Object);
  }

  /**
   * Gets if this is the non-primitive `object` type.
   */
  isNonPrimitive(): boolean {
    return this.#hasTypeFlag(TypeFlags.NonPrimitive);
  }

  /**
   * Gets if this is a type parameter.
   */
  isTypeParameter(): this is TypeParameter {
    return this.compilerType.isTypeParameter();
  }

  /**
   * Gets if this is a tuple type.
   */
  isTuple(): this is Type<ts.TupleType> {
    return this._context.typeChecker.isTupleType(this);
  }

  /**
   * Gets if this is a readonly tuple type.
   */
  isReadonlyTuple(): boolean {
    const tupleTarget = this.#getTupleTargetType();
    return tupleTarget != null && tupleTarget.readonly;
  }

  /**
   * Gets if this is a tuple type with any rest (`...T[]`) or variadic (`...T`) elements.
   */
  hasTupleRestElement(): boolean {
    const tupleTarget = this.#getTupleTargetType();
    return tupleTarget != null && (tupleTarget.combinedFlags & ElementFlags.Variable) !== 0;
  }

  /**
   * Gets if this is a union type.
   */
  isUnion(): this is Type<ts.UnionType> {
    return this.compilerType.isUnion();
  }

  /**
   * Gets if this is an intersection type.
   */
  isIntersection(): this is Type<ts.IntersectionType> {
    return this.compilerType.isIntersection();
  }

  /**
   * Gets if this is a union or intersection type.
   */
  isUnionOrIntersection(): this is Type<ts.UnionOrIntersectionType> {
    return this.compilerType.isUnionOrIntersection();
  }

  /**
   * Gets if this is the unknown type.
   */
  isUnknown() {
    return this.#hasTypeFlag(TypeFlags.Unknown);
  }

  /**
   * Gets if this is the null type.
   */
  isNull() {
    return this.#hasTypeFlag(TypeFlags.Null);
  }

  /**
   * Gets if this is the undefined type.
   */
  isUndefined() {
    return this.#hasTypeFlag(TypeFlags.Undefined);
  }

  /**
   * Gets if this is the void type.
   */
  isVoid() {
    return this.#hasTypeFlag(TypeFlags.Void);
  }

  /**
   * Gets the type flags.
   */
  getFlags(): TypeFlags {
    return this.compilerType.flags;
  }

  /**
   * Gets the object flags.
   * @remarks Returns 0 for a non-object type.
   */
  getObjectFlags() {
    if (!this.isObject())
      return 0;

    return (this.compilerType as any as ts.ObjectType).objectFlags || 0;
  }

  /** @internal */
  #findProperty(properties: ts.Symbol[], nameOrFindFunction: string | ((declaration: Symbol) => boolean)): Symbol | undefined {
    const { compilerFactory } = this._context;
    if (typeof nameOrFindFunction === "string") {
      for (let i = 0; i < properties.length; i++) {
        if (properties[i].getName() === nameOrFindFunction)
          return compilerFactory.getSymbol(properties[i]);
      }
      return undefined;
    }

    for (let i = 0; i < properties.length; i++) {
      const symbol = compilerFactory.getSymbol(properties[i]);
      if (nameOrFindFunction(symbol))
        return symbol;
    }
    return undefined;
  }

  /** @internal */
  #hasTypeFlag(flag: TypeFlags) {
    return (this.compilerType.flags & flag) === flag;
  }

  /** @internal */
  #hasObjectFlag(flag: ObjectFlags) {
    return (this.getObjectFlags() & flag) === flag;
  }

  /** @internal */
  #getTupleTargetType(): ts.TupleType | undefined {
    if (!this._context.typeChecker.isTupleType(this))
      return undefined;
    return (this.compilerType as unknown as ts.TupleTypeReference).target;
  }

  /** @internal */
  #isUntypedFunctionType(apparentType: ts.Type): boolean {
    // global Function has no call signatures in lib.d.ts; mirror TypeScript's untyped call check
    const checker = this._context.typeChecker.compilerObject;
    if (
      apparentType.getConstructSignatures().length > 0
      || (apparentType.flags & TypeFlags.Union) !== 0
      || checker.isTypeAssignableTo(apparentType, checker.getNeverType())
    ) {
      return false;
    }

    const globalFunctionSymbol = checker.resolveName("Function", undefined, SymbolFlags.Type, false);
    if (globalFunctionSymbol == null)
      return false;

    const globalFunctionType = checker.getDeclaredTypeOfSymbol(globalFunctionSymbol);
    if (
      (globalFunctionType.flags & TypeFlags.Object) === 0
      || ((globalFunctionType as ts.InterfaceType).typeParameters?.length ?? 0) !== 0
    ) {
      return false;
    }

    return checker.isTypeAssignableTo(this.compilerType, globalFunctionType);
  }
}

interface InternalPropertyLookupCache {
  augmentedMaps?: (Map<ts.__String, ts.Symbol> | undefined)[];
  globalObjectMap?: Map<ts.__String, ts.Symbol>;
}

function getActiveUnionConstituents(checker: ts.TypeChecker, unionType: ts.UnionType): ts.Type[] {
  const neverType = checker.getNeverType();
  const types = unionType.types;
  const seen = types.length > 8 ? new Set<ts.Type>() : undefined;
  const constituents: ts.Type[] = [];

  for (let i = 0; i < types.length; i++) {
    const apparent = checker.getApparentType(types[i]);
    if ((apparent.flags & TypeFlags.Never) !== 0)
      continue;
    if ((apparent.flags & TypeFlags.Intersection) !== 0 && checker.isTypeAssignableTo(apparent, neverType))
      continue;
    if (seen != null) {
      if (!seen.has(apparent)) {
        seen.add(apparent);
        constituents.push(apparent);
      }
    } else if (!constituents.includes(apparent)) {
      constituents.push(apparent);
    }
  }

  return constituents;
}

function isDiscriminantProperty(
  checker: ts.TypeChecker,
  unionProp: ts.Symbol,
  constituents: readonly ts.Type[],
  internalPropCache: InternalPropertyLookupCache,
): boolean {
  const escapedName = unionProp.escapedName;
  const unescapedName = unionProp.getName();
  // checker.getPropertyOfType escapes leading underscores, so internal names (ex. unique symbols) need augmented property lookup
  const canLookupByName = ts.escapeLeadingUnderscores(unescapedName) === escapedName;

  let firstType: ts.Type | undefined;
  let hasNonUniformType = false;
  let hasLiteralType = false;
  let hasNonMethodProp = false;

  for (let i = 0; i < constituents.length; i++) {
    const prop = canLookupByName
      ? checker.getPropertyOfType(constituents[i], unescapedName)
      : getInternalConstituentProperty(checker, constituents[i], i, constituents.length, escapedName, internalPropCache);
    if (prop == null)
      continue;

    if ((prop.flags & SymbolFlags.Method) === 0)
      hasNonMethodProp = true;

    const propType = checker.getTypeOfSymbol(prop);
    if (firstType === undefined)
      firstType = propType;
    else if (!hasNonUniformType && !areSamePropertyType(propType, firstType))
      hasNonUniformType = true;

    if (!hasLiteralType && (isLiteralType(propType) || isPatternLiteralType(propType)))
      hasLiteralType = true;

    if (hasNonMethodProp && hasNonUniformType && hasLiteralType)
      break;
  }

  if (!hasNonMethodProp || !hasNonUniformType || !hasLiteralType)
    return false;

  return !isGenericType(checker, checker.getTypeOfSymbol(unionProp));
}

function getInternalConstituentProperty(
  checker: ts.TypeChecker,
  constituent: ts.Type,
  index: number,
  constituentCount: number,
  escapedName: ts.__String,
  cache: InternalPropertyLookupCache,
): ts.Symbol | undefined {
  if (cache.augmentedMaps == null)
    cache.augmentedMaps = new Array(constituentCount);

  let map = cache.augmentedMaps[index];
  if (map == null) {
    map = new Map<ts.__String, ts.Symbol>();
    for (const prop of constituent.getApparentProperties())
      map.set(prop.escapedName, prop);
    cache.augmentedMaps[index] = map;
  }

  const prop = map.get(escapedName);
  if (prop != null)
    return prop;

  if (!canInheritGlobalObjectProperty(checker, constituent))
    return undefined;

  if (cache.globalObjectMap == null)
    cache.globalObjectMap = getGlobalObjectPropertyMap(checker);
  return cache.globalObjectMap.get(escapedName);
}

function canInheritGlobalObjectProperty(checker: ts.TypeChecker, type: ts.Type, visited?: Set<ts.Type>): boolean {
  const apparent = checker.getApparentType(type);
  if ((apparent.flags & TypeFlags.Object) !== 0)
    return true;
  if ((apparent.flags & TypeFlags.UnionOrIntersection) !== 0) {
    if (visited != null) {
      if (visited.has(apparent))
        return false;
      visited.add(apparent);
    } else {
      visited = new Set([apparent]);
    }

    try {
      const subTypes = (apparent as ts.UnionOrIntersectionType).types;
      if ((apparent.flags & TypeFlags.Intersection) !== 0) {
        for (let i = 0; i < subTypes.length; i++) {
          if (canInheritGlobalObjectProperty(checker, subTypes[i], visited))
            return true;
        }
        return false;
      }
      for (let i = 0; i < subTypes.length; i++) {
        if (!canInheritGlobalObjectProperty(checker, subTypes[i], visited))
          return false;
      }
      return true;
    } finally {
      visited.delete(apparent);
    }
  }
  return false;
}

function getGlobalObjectPropertyMap(checker: ts.TypeChecker): Map<ts.__String, ts.Symbol> {
  const map = new Map<ts.__String, ts.Symbol>();
  const globalObjectSymbol = checker.resolveName("Object", undefined, SymbolFlags.Type, false);
  if (globalObjectSymbol == null)
    return map;

  const globalObjectType = checker.getDeclaredTypeOfSymbol(globalObjectSymbol);
  if (
    (globalObjectType.flags & TypeFlags.Object) === 0
    || ((globalObjectType as ts.InterfaceType).typeParameters?.length ?? 0) !== 0
  ) {
    return map;
  }

  for (const prop of checker.getPropertiesOfType(globalObjectType))
    map.set(prop.escapedName, prop);
  return map;
}

function areSamePropertyType(a: ts.Type, b: ts.Type): boolean {
  const regA = getRegularType(a);
  const regB = getRegularType(b);
  if (regA === regB)
    return true;

  // unions containing fresh literals do not pointer-equal unions of the corresponding regular literals
  if ((regA.flags & TypeFlags.Union) !== 0 && (regB.flags & TypeFlags.Union) !== 0) {
    const typesA = (regA as ts.UnionType).types;
    const typesB = (regB as ts.UnionType).types;
    if (typesA.length !== typesB.length)
      return false;

    let allMatchInOrder = true;
    for (let i = 0; i < typesA.length; i++) {
      if (getRegularType(typesA[i]) !== getRegularType(typesB[i])) {
        allMatchInOrder = false;
        break;
      }
    }
    if (allMatchInOrder)
      return true;

    const regularTypesA = new Set<ts.Type>();
    for (const type of typesA)
      regularTypesA.add(getRegularType(type));

    const regularTypesB = new Set<ts.Type>();
    for (const type of typesB) {
      const regularType = getRegularType(type);
      if (!regularTypesA.has(regularType))
        return false;
      regularTypesB.add(regularType);
    }

    return regularTypesA.size === regularTypesB.size;
  }

  return false;
}

function getRegularType(type: ts.Type): ts.Type {
  return (type as ts.FreshableType).regularType ?? type;
}

function isLiteralType(type: ts.Type): boolean {
  if ((type.flags & TypeFlags.Boolean) !== 0)
    return true;
  if ((type.flags & TypeFlags.Union) !== 0) {
    if ((type.flags & TypeFlags.EnumLiteral) !== 0)
      return true;
    return (type as ts.UnionType).types.every(isUnitType);
  }
  return isUnitType(type);
}

function isUnitType(type: ts.Type): boolean {
  return (type.flags & TypeFlags.Unit) !== 0;
}

function isPatternLiteralType(type: ts.Type): boolean {
  if ((type.flags & TypeFlags.TemplateLiteral) !== 0)
    return (type as ts.TemplateLiteralType).types.every(isPatternLiteralPlaceholderType);
  if ((type.flags & TypeFlags.StringMapping) !== 0)
    return isPatternLiteralPlaceholderType((type as ts.StringMappingType).type);
  return false;
}

function isPatternLiteralPlaceholderType(type: ts.Type): boolean {
  if ((type.flags & TypeFlags.Intersection) !== 0) {
    let seenPlaceholder = false;
    for (const t of (type as ts.IntersectionType).types) {
      if ((t.flags & (TypeFlags.Literal | TypeFlags.Undefined | TypeFlags.Null)) !== 0 || isPatternLiteralPlaceholderType(t))
        seenPlaceholder = true;
      else if ((t.flags & TypeFlags.Object) === 0)
        return false;
    }
    return seenPlaceholder;
  }
  return (type.flags & (TypeFlags.Any | TypeFlags.String | TypeFlags.Number | TypeFlags.BigInt)) !== 0
    || isPatternLiteralType(type);
}

function isGenericType(checker: ts.TypeChecker, type: ts.Type, visited?: Set<ts.Type>): boolean {
  if ((type.flags & (TypeFlags.UnionOrIntersection | TypeFlags.Substitution)) !== 0) {
    if (visited != null) {
      if (visited.has(type))
        return false;
      visited.add(type);
    } else {
      visited = new Set([type]);
    }

    if ((type.flags & TypeFlags.UnionOrIntersection) !== 0) {
      const subTypes = (type as ts.UnionOrIntersectionType).types;
      for (let i = 0; i < subTypes.length; i++) {
        if (isGenericType(checker, subTypes[i], visited))
          return true;
      }
      return false;
    }

    const substitutionType = type as ts.SubstitutionType;
    return isGenericType(checker, substitutionType.baseType, visited)
      || isGenericType(checker, substitutionType.constraint, visited);
  }
  if ((type.flags & (TypeFlags.InstantiableNonPrimitive | TypeFlags.Index)) !== 0)
    return true;
  if ((type.flags & (TypeFlags.TemplateLiteral | TypeFlags.StringMapping)) !== 0)
    return !isPatternLiteralType(type);
  if (checker.isTupleType(type))
    return (((type as ts.TupleTypeReference).target.combinedFlags & ElementFlags.Variadic) !== 0);
  if ((type.flags & TypeFlags.Object) !== 0 && ((type as ts.ObjectType).objectFlags & ObjectFlags.Mapped) !== 0) {
    // resolved mapped types expand to type literals under InTypeAlias, preserving MappedTypeNode only for generic ones
    const typeNode = checker.typeToTypeNode(
      type,
      undefined,
      ts.NodeBuilderFlags.InTypeAlias | ts.NodeBuilderFlags.IgnoreErrors | ts.NodeBuilderFlags.AllowUniqueESSymbolType,
    );
    return typeNode != null && ts.isMappedTypeNode(typeNode);
  }

  return false;
}
