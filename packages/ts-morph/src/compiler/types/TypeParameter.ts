import { errors, SyntaxKind, ts } from "@ts-morph/common";
import { wrapStaleHandleErrors } from "../../utils/compiler/wrapStaleHandleErrors";
import { Type } from "./Type";

const SYNTAX_KIND_TYPE_PARAMETER = SyntaxKind.TypeParameter;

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
    return this._context.compilerFactory.getType(this._context.typeChecker.compilerObject.getTypeFromTypeNode(constraintNode));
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
    const defaultNode = this.#getCompilerTypeParameterDeclaration()?.defaultType;
    if (defaultNode == null)
      return undefined;
    return this._context.compilerFactory.getType(this._context.typeChecker.compilerObject.getTypeFromTypeNode(defaultNode));
  }

  /**
   * @internal
   */
  #getCompilerTypeParameterDeclaration(): ts.TypeParameterDeclaration | undefined {
    const handle = this.compilerType.getSymbol()?.declarations?.[0];
    if (handle == null || handle.kind !== SYNTAX_KIND_TYPE_PARAMETER)
      return undefined;
    return handle.resolve() as ts.TypeParameterDeclaration | undefined;
  }
}

// the overrides here are handles into their program too, the same as the ones on Type
wrapStaleHandleErrors(TypeParameter.prototype);
