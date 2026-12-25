import { errors, ts, TypeFormatFlags } from "@ts-morph/common";
import { ProjectContext } from "../../ProjectContext";
import { toSymbolDisplayParts } from "../../utils";
import { wrapStaleHandleErrors } from "../../utils/compiler/wrapStaleHandleErrors";
import { JSDocTagInfo, Node } from "../ast";
import { SymbolDisplayPart } from "../tools/results";
import { Type, TypeParameter, TypePredicate } from "../types";
import { Symbol } from "./Symbol";

const NODE_FLAG_SYNTHESIZED = ts.NodeFlags.Synthesized;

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
    const typeParameters = this.compilerSignature.getTypeParameters();
    if (typeParameters.length === 0)
      return [];
    const { compilerFactory } = this.#context;
    const result = new Array<TypeParameter>(typeParameters.length);
    for (let i = 0; i < typeParameters.length; i++)
      result[i] = compilerFactory.getTypeParameter(typeParameters[i]);
    return result;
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
    const parameters = this.compilerSignature.getParameters();
    if (parameters.length === 0)
      return [];
    const { compilerFactory } = this.#context;
    const result = new Array<Symbol>(parameters.length);
    for (let i = 0; i < parameters.length; i++)
      result[i] = compilerFactory.getSymbol(parameters[i]);
    return result;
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
    const docs = toSymbolDisplayParts(this.compilerSignature.getDocumentationComment(this.#context.typeChecker.compilerObject));
    if (docs.length === 0)
      return [];
    const result = new Array<SymbolDisplayPart>(docs.length);
    for (let i = 0; i < docs.length; i++)
      result[i] = new SymbolDisplayPart(docs[i]);
    return result;
  }

  /**
   * Gets the JS doc tags.
   */
  getJsDocTags(): JSDocTagInfo[] {
    const tags = this.compilerSignature.getJsDocTags(this.#context.typeChecker.compilerObject);
    if (tags.length === 0)
      return [];
    const result = new Array<JSDocTagInfo>(tags.length);
    for (let i = 0; i < tags.length; i++)
      result[i] = new JSDocTagInfo(tags[i]);
    return result;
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
    if (compilerSignatureDeclaration == null || (compilerSignatureDeclaration.flags & NODE_FLAG_SYNTHESIZED) !== 0)
      return undefined;
    const existing = compilerFactory.getExistingNodeFromCompilerNode(compilerSignatureDeclaration);
    if (existing != null)
      return existing as ReturnType<typeof compilerFactory.getNodeFromCompilerNode<ts.SignatureDeclaration>>;
    const sourceFile = compilerFactory.getSourceFileForNode(compilerSignatureDeclaration);
    if (sourceFile == null)
      return undefined;
    return compilerFactory.getNodeFromCompilerNode(compilerSignatureDeclaration, sourceFile);
  }
}

// a signature is a handle into the program that produced it, and any method here can be the one that finds it stale
wrapStaleHandleErrors(Signature.prototype);
