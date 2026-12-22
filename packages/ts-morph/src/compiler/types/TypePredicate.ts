import { errors, ts, TypeFormatFlags, TypePredicateKind } from "@ts-morph/common";
import { ProjectContext } from "../../ProjectContext";
import { Node } from "../ast";
import { Type } from "./Type";

export class TypePredicate {
  /** @internal */
  readonly #context: ProjectContext;
  /** @internal */
  readonly #compilerObject: ts.TypePredicate;

  /**
   * Initializes a new instance of TypePredicate.
   * @private
   * @param context - Project context.
   * @param compilerObject - Compiler type predicate.
   */
  constructor(context: ProjectContext, compilerObject: ts.TypePredicate) {
    this.#context = context;
    this.#compilerObject = compilerObject;
  }

  /**
   * Gets the underlying compiler type predicate.
   */
  get compilerObject(): ts.TypePredicate {
    return this.#compilerObject;
  }

  /**
   * Gets the kind of the type predicate.
   */
  getKind(): TypePredicateKind {
    return this.compilerObject.kind;
  }

  /**
   * Gets the parameter name if this is an identifier type predicate.
   */
  getParameterName(): string | undefined {
    if (this.isThisTypePredicate() || this.isAssertsThisTypePredicate())
      return undefined;
    return this.compilerObject.parameterName;
  }

  /**
   * Gets the parameter name or throws if this is not an identifier type predicate.
   * @param message - Optional error message.
   */
  getParameterNameOrThrow(message?: string | (() => string)): string {
    return errors.throwIfNullOrUndefined(this.getParameterName(), message ?? "Expected type predicate to have a parameter name.");
  }

  /**
   * Gets the parameter index if this is an identifier type predicate.
   */
  getParameterIndex(): number | undefined {
    if (this.isThisTypePredicate() || this.isAssertsThisTypePredicate())
      return undefined;
    return this.compilerObject.parameterIndex;
  }

  /**
   * Gets the parameter index or throws if this is not an identifier type predicate.
   * @param message - Optional error message.
   */
  getParameterIndexOrThrow(message?: string | (() => string)): number {
    return errors.throwIfNullOrUndefined(this.getParameterIndex(), message ?? "Expected type predicate to have a parameter index.");
  }

  /**
   * Gets the narrowed type of the type predicate if it exists.
   */
  getType(): Type | undefined {
    const type = this.compilerObject.type;
    return type == null ? undefined : this.#context.compilerFactory.getType(type);
  }

  /**
   * Gets the narrowed type of the type predicate or throws if it does not exist.
   * @param message - Optional error message.
   */
  getTypeOrThrow(message?: string | (() => string)): Type {
    return errors.throwIfNullOrUndefined(this.getType(), message ?? "Expected type predicate to have a type.");
  }

  /**
   * Gets the text of the type predicate.
   * @param enclosingNode - Enclosing node.
   * @param flags - Format flags for the type predicate text.
   */
  getText(enclosingNode?: Node, flags?: TypeFormatFlags): string {
    return this.#context.typeChecker.typePredicateToString(this, enclosingNode, flags);
  }

  /**
   * Gets whether this is a `this is T` type predicate.
   */
  isThisTypePredicate(): boolean {
    return this.getKind() === TypePredicateKind.This;
  }

  /**
   * Gets whether this is an `x is T` identifier type predicate.
   */
  isIdentifierTypePredicate(): boolean {
    return this.getKind() === TypePredicateKind.Identifier;
  }

  /**
   * Gets whether this is an `asserts this` or `asserts this is T` type predicate.
   */
  isAssertsThisTypePredicate(): boolean {
    return this.getKind() === TypePredicateKind.AssertsThis;
  }

  /**
   * Gets whether this is an `asserts x` or `asserts x is T` type predicate.
   */
  isAssertsIdentifierTypePredicate(): boolean {
    return this.getKind() === TypePredicateKind.AssertsIdentifier;
  }
}
