import { errors, ts, TypeFormatFlags } from "@ts-morph/common";
import { ProjectContext } from "../../ProjectContext";
import { toSymbolDisplayParts } from "../../utils";
import { wrapStaleHandleErrors } from "../../utils/compiler/wrapStaleHandleErrors";
import { JSDocTagInfo, Node } from "../ast";
import { SymbolDisplayPart } from "../tools/results";
import { Type, TypePredicate } from "../types";
import { Symbol } from "./Symbol";

export class Signature {
  /** @internal */
  readonly #context: ProjectContext;
  /** @internal */
  readonly #compilerSignature: ts.Signature;

  /**
   * Initializes a new instance of Signature.
   * @private
   * @param context - Project context.
   * @param signature - Compiler signature.
   */
  constructor(context: ProjectContext, signature: ts.Signature) {
    this.#context = context;
    this.#compilerSignature = signature;
  }

  /**
   * Gets the underlying compiler signature.
   */
  get compilerSignature() {
    return this.#compilerSignature;
  }

  /**
   * Gets the type parameters.
   */
  getTypeParameters() {
    return this.compilerSignature.getTypeParameters().map(t => this.#context.compilerFactory.getTypeParameter(t));
  }

  /**
   * Gets the type arguments for a resolved signature.
   */
  getTypeArguments(): Type[] {
    return this.#context.typeChecker.getTypeArgumentsForResolvedSignature(this);
  }

  /**
   * Gets the parameters.
   */
  getParameters(): Symbol[] {
    return this.compilerSignature.getParameters().map(p => this.#context.compilerFactory.getSymbol(p));
  }

  /**
   * Gets the `this` parameter if it exists.
   */
  getThisParameter(): Symbol | undefined {
    const thisParameter = this.compilerSignature.getThisParameter();
    return thisParameter == null ? undefined : this.#context.compilerFactory.getSymbol(thisParameter);
  }

  /**
   * Gets the `this` parameter or throws if it does not exist.
   * @param message - Optional error message.
   */
  getThisParameterOrThrow(message?: string | (() => string)): Symbol {
    return errors.throwIfNullOrUndefined(this.getThisParameter(), message ?? "Expected to find a 'this' parameter.");
  }

  /**
   * Gets the signature return type.
   */
  getReturnType(): Type {
    return this.#context.compilerFactory.getType(this.compilerSignature.getReturnType());
  }

  /**
   * Gets the type predicate of the signature if it exists.
   */
  getTypePredicate(): TypePredicate | undefined {
    return this.#context.typeChecker.getTypePredicateOfSignature(this);
  }

  /**
   * Gets the type predicate of the signature or throws if it does not exist.
   * @param message - Optional error message.
   */
  getTypePredicateOrThrow(message?: string | (() => string)): TypePredicate {
    return this.#context.typeChecker.getTypePredicateOfSignatureOrThrow(this, message);
  }

  /**
   * Gets the text of the signature.
   * @param enclosingNode - Enclosing node.
   * @param flags - Format flags for the signature text.
   */
  getText(enclosingNode?: Node, flags?: TypeFormatFlags): string {
    return this.#context.typeChecker.signatureToString(this, enclosingNode, flags);
  }

  /**
   * Gets the documentation comments.
   */
  getDocumentationComments(): SymbolDisplayPart[] {
    return toSymbolDisplayParts(this.compilerSignature.getDocumentationComment(this.#context.typeChecker.compilerObject))
      .map(part => new SymbolDisplayPart(part));
  }

  /**
   * Gets the JS doc tags.
   */
  getJsDocTags(): JSDocTagInfo[] {
    return this.compilerSignature.getJsDocTags(this.#context.typeChecker.compilerObject)
      .map(info => new JSDocTagInfo(info));
  }

  /**
   * Gets the signature's declaration or throws if it does not exist.
   * @param message - Optional error message.
   */
  getDeclaration(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getDeclarationIfExists(), message ?? "Expected to find a declaration for the signature.");
  }

  /**
   * Gets the signature's declaration if it exists.
   * @skipOrThrowCheck
   */
  getDeclarationIfExists() {
    const { compilerFactory } = this.#context;
    const compilerSignatureDeclaration = this.compilerSignature.declaration?.resolve() as ts.SignatureDeclaration | undefined;
    if (compilerSignatureDeclaration == null || (compilerSignatureDeclaration.flags & ts.NodeFlags.Synthesized) !== 0)
      return undefined;
    const sourceFile = compilerFactory.getSourceFileForNode(compilerSignatureDeclaration);
    if (sourceFile == null)
      return undefined;
    return compilerFactory.getNodeFromCompilerNode(compilerSignatureDeclaration, sourceFile);
  }
}

// a signature is a handle into the program that produced it, and any method here can be the one that finds it stale
wrapStaleHandleErrors(Signature.prototype);
