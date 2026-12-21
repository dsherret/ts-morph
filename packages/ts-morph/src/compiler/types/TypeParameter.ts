import { errors, ts } from "@ts-morph/common";
import { Type } from "./Type";

export class TypeParameter extends Type<ts.TypeParameter> {
  /**
   * Gets the constraint or throws if it doesn't exist.
   */
  getConstraintOrThrow(message?: string | (() => string)): Type {
    return errors.throwIfNullOrUndefined(this.getConstraint(), message ?? "Expected type parameter to have a constraint.");
  }

  /**
   * Gets the constraint type.
   */
  getConstraint(): Type | undefined {
    const constraintNode = this.#getCompilerTypeParameterDeclaration()?.constraint;
    if (constraintNode == null)
      return undefined;
    return this._context.compilerFactory.getType(this._context.typeChecker.compilerObject.getTypeAtLocation(constraintNode));
  }

  /**
   * Gets the default type or throws if it doesn't exist.
   */
  getDefaultOrThrow(message?: string | (() => string)): Type {
    return errors.throwIfNullOrUndefined(this.getDefault(), message ?? "Expected type parameter to have a default type.");
  }

  /**
   * Gets the default type or undefined if it doesn't exist.
   */
  getDefault(): Type | undefined {
    const defaultNode = this.#getCompilerTypeParameterDeclaration()?.default;
    if (defaultNode == null)
      return undefined;
    return this._context.compilerFactory.getType(this._context.typeChecker.compilerObject.getTypeAtLocation(defaultNode));
  }

  /**
   * @internal
   */
  #getCompilerTypeParameterDeclaration(): ts.TypeParameterDeclaration | undefined {
    const declaration = this.compilerType.getSymbol()?.declarations?.[0];
    if (declaration == null || !ts.isTypeParameterDeclaration(declaration))
      return undefined;
    return declaration;
  }
}
