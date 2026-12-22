import { ArrayUtils, errors, SyntaxKind, ts } from "@ts-morph/common";
import { getEndIndexFromArray, getNodesToReturn, insertIntoCommaSeparatedNodes, insertIntoParentTextRange, verifyAndGetIndex } from "../../../manipulation";
import { OptionalKind, TypeParameterDeclarationStructure, TypeParameteredNodeStructure } from "../../../structures";
import { Constructor } from "../../../types";
import { getNotFoundErrorMessageForNameOrFindFunction } from "../../../utils";
import { NamedNode } from "../base";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { Node } from "../common";
import { TypeParameterDeclaration } from "../type/TypeParameterDeclaration";
import { addParensToArrowFunctionIfNecessary } from "./helpers";

export type TypeParameteredNodeExtensionType = Node<ts.Node & { typeParameters?: ts.NodeArray<ts.TypeParameterDeclaration> }>;

export interface TypeParameteredNode {
  /**
   * Gets a type parameter or undefined if it doesn't exist.
   * @param name - Name of the parameter.
   */
  getTypeParameter(name: string): TypeParameterDeclaration | undefined;
  /**
   * Gets a type parameter or undefined if it doesn't exist.
   * @param findFunction - Function to use to find the type parameter.
   */
  getTypeParameter(findFunction: (declaration: TypeParameterDeclaration) => boolean): TypeParameterDeclaration | undefined;
  /**
   * Gets a type parameter or throws if it doesn't exist.
   * @param name - Name of the parameter.
   */
  getTypeParameterOrThrow(name: string): TypeParameterDeclaration;
  /**
   * Gets a type parameter or throws if it doesn't exist.
   * @param findFunction - Function to use to find the type parameter.
   */
  getTypeParameterOrThrow(findFunction: (declaration: TypeParameterDeclaration) => boolean): TypeParameterDeclaration;
  /**
   * Gets the type parameters.
   */
  getTypeParameters(): TypeParameterDeclaration[];
  /**
   * Adds a type parameter.
   * @param structure - Structure of the type parameter.
   */
  addTypeParameter(structure: OptionalKind<TypeParameterDeclarationStructure> | string): TypeParameterDeclaration;
  /**
   * Adds type parameters.
   * @param structures - Structures of the type parameters.
   */
  addTypeParameters(structures: ReadonlyArray<OptionalKind<TypeParameterDeclarationStructure> | string>): TypeParameterDeclaration[];
  /**
   * Inserts a type parameter.
   * @param index - Child index to insert at. Specify a negative index to insert from the reverse.
   * @param structure - Structure of the type parameter.
   */
  insertTypeParameter(index: number, structure: OptionalKind<TypeParameterDeclarationStructure> | string): TypeParameterDeclaration;
  /**
   * Inserts type parameters.
   * @param index - Child index to insert at. Specify a negative index to insert from the reverse.
   * @param structures - Structures of the type parameters.
   */
  insertTypeParameters(index: number, structures: ReadonlyArray<OptionalKind<TypeParameterDeclarationStructure> | string>): TypeParameterDeclaration[];
}

export function TypeParameteredNode<T extends Constructor<TypeParameteredNodeExtensionType>>(Base: T): Constructor<TypeParameteredNode> & T {
  return class extends Base implements TypeParameteredNode {
    getTypeParameter(nameOrFindFunction: string | ((declaration: TypeParameterDeclaration) => boolean)): TypeParameterDeclaration | undefined {
      const typeParameters = this.compilerNode.typeParameters;
      if (typeParameters == null || typeParameters.length === 0)
        return undefined;

      if (typeof nameOrFindFunction === "string") {
        for (let i = 0; i < typeParameters.length; i++) {
          if (typeParameters[i].name.text === nameOrFindFunction)
            return this._getNodeFromCompilerNode(typeParameters[i]);
        }
        return undefined;
      }

      for (let i = 0; i < typeParameters.length; i++) {
        const param = this._getNodeFromCompilerNode(typeParameters[i]);
        if (nameOrFindFunction(param))
          return param;
      }
      return undefined;
    }

    getTypeParameterOrThrow(nameOrFindFunction: string | ((declaration: TypeParameterDeclaration) => boolean)): TypeParameterDeclaration {
      const typeParam = this.getTypeParameter(nameOrFindFunction);
      if (typeParam != null)
        return typeParam;
      throw new errors.InvalidOperationError(getNotFoundErrorMessageForNameOrFindFunction("type parameter", nameOrFindFunction));
    }

    getTypeParameters() {
      const typeParameters = this.compilerNode.typeParameters;
      if (typeParameters == null || typeParameters.length === 0)
        return [];
      const compilerFactory = this._context.compilerFactory;
      const sourceFile = this._sourceFile;
      const result = new Array<TypeParameterDeclaration>(typeParameters.length);
      for (let i = 0; i < typeParameters.length; i++)
        result[i] = compilerFactory.getNodeFromCompilerNode(typeParameters[i], sourceFile);
      return result;
    }

    addTypeParameter(structure: OptionalKind<TypeParameterDeclarationStructure> | string) {
      return this.addTypeParameters([structure])[0];
    }

    addTypeParameters(structures: ReadonlyArray<OptionalKind<TypeParameterDeclarationStructure> | string>) {
      return this.insertTypeParameters(getEndIndexFromArray(this.compilerNode.typeParameters), structures);
    }

    insertTypeParameter(index: number, structure: OptionalKind<TypeParameterDeclarationStructure> | string) {
      return this.insertTypeParameters(index, [structure])[0];
    }

    insertTypeParameters(index: number, structures: ReadonlyArray<OptionalKind<TypeParameterDeclarationStructure> | string>) {
      if (ArrayUtils.isNullOrEmpty(structures))
        return [];

      const typeParameters = this.getTypeParameters();
      const writer = this._getWriterWithQueuedChildIndentation();
      const structurePrinter = this._context.structurePrinterFactory.forTypeParameterDeclaration();
      index = verifyAndGetIndex(index, typeParameters.length);

      structurePrinter.printTexts(writer, structures);

      if (typeParameters.length === 0) {
        if (Node.isArrowFunction(this) && this._sourceFile.getLanguageVariant() === ts.LanguageVariant.JSX && structures.length === 1)
          writer.write(",");
        const typeParametersText = `<${writer.toString()}>`;
        if (!addParensToArrowFunctionIfNecessary(this, { getNewText: parameterText => `${typeParametersText}(${parameterText})` })) {
          insertIntoParentTextRange({
            insertPos: getInsertPos(this),
            parent: this,
            newText: typeParametersText,
          });
        }
      } else {
        insertIntoCommaSeparatedNodes({
          parent: this.getFirstChildByKindOrThrow(SyntaxKind.LessThanToken).getNextSiblingIfKindOrThrow(SyntaxKind.SyntaxList),
          currentNodes: typeParameters,
          insertIndex: index,
          newText: writer.toString(),
          useTrailingCommas: false,
        });
      }

      return getNodesToReturn(typeParameters, this.getTypeParameters(), index, false);
    }

    set(structure: Partial<TypeParameteredNodeStructure>) {
      callBaseSet(Base.prototype, this, structure);

      if (structure.typeParameters != null) {
        this.getTypeParameters().forEach(t => t.remove());
        this.addTypeParameters(structure.typeParameters);
      }

      return this;
    }

    getStructure() {
      const compilerTypeParams = this.compilerNode.typeParameters;
      const typeParameters: TypeParameterDeclarationStructure[] = compilerTypeParams == null || compilerTypeParams.length === 0
        ? []
        : new Array(compilerTypeParams.length);
      if (compilerTypeParams != null) {
        for (let i = 0; i < compilerTypeParams.length; i++)
          typeParameters[i] = this._getNodeFromCompilerNode(compilerTypeParams[i]).getStructure();
      }
      return callBaseGetStructure<TypeParameteredNodeStructure>(Base.prototype, this, {
        typeParameters,
      });
    }
  };
}

function getInsertPos(node: TypeParameteredNode & Node) {
  const namedNode = node as any as (NamedNode & Node);
  const nameNode = namedNode.getNameNode?.();
  if (nameNode != null) {
    const questionToken = Node.isQuestionTokenable(node) ? node.getQuestionTokenNode() : undefined;
    return (questionToken ?? nameNode).getEnd();
  }
  if (Node.isClassDeclaration(node) || Node.isClassExpression(node))
    return node.getFirstChildByKindOrThrow(SyntaxKind.ClassKeyword).getEnd();
  const openParenToken = node.getFirstChildByKind(SyntaxKind.OpenParenToken);
  if (openParenToken != null)
    return openParenToken.getStart();
  throw new errors.NotImplementedError(`Not implemented scenario inserting type parameters for node with kind ${node.getKindName()}.`);
}
