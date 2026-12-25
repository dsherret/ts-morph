import { errors, ts } from "@ts-morph/common";
import { ProjectContext } from "../../ProjectContext";
import { IndexSignatureDeclaration } from "../ast";
import { Type } from "./Type";

export class IndexInfo {
  /** @internal */
  readonly #context: ProjectContext;
  /** @internal */
  readonly #compilerObject: ts.IndexInfo;

  /**
   * Initializes a new instance of IndexInfo.
   * @private
   * @param context - Project context.
   * @param compilerObject - Compiler index info.
   */
  constructor(context: ProjectContext, compilerObject: ts.IndexInfo) {
    this.#context = context;
    this.#compilerObject = compilerObject;
  }

  /**
   * Gets the underlying compiler index info.
   */
  get compilerObject(): ts.IndexInfo {
    return this.#compilerObject;
  }

  /**
   * Gets the key type of the index signature.
   */
  getKeyType(): Type {
    return this.#context.compilerFactory.getType(this.compilerObject.keyType);
  }

  /**
   * Gets the value type of the index signature.
   */
  getType(): Type {
    return this.#context.compilerFactory.getType(this.compilerObject.valueType);
  }

  /**
   * Gets whether the index signature is readonly.
   */
  isReadonly(): boolean {
    return this.compilerObject.isReadonly;
  }

  /**
   * Gets the index signature declaration if it exists.
   */
  getDeclaration(): IndexSignatureDeclaration | undefined {
    const declaration = this.compilerObject.declaration?.resolve();
    if (declaration == null)
      return undefined;
    const { compilerFactory } = this.#context;
    return (compilerFactory.getExistingNodeFromCompilerNode(declaration) as IndexSignatureDeclaration | undefined)
      ?? compilerFactory.getNodeFromCompilerNode(declaration, compilerFactory.getSourceFileForNode(declaration));
  }

  /**
   * Gets the index signature declaration or throws if it does not exist.
   */
  getDeclarationOrThrow(message?: string | (() => string)): IndexSignatureDeclaration {
    return errors.throwIfNullOrUndefined(this.getDeclaration(), message ?? "Expected to find an index signature declaration.");
  }
}
