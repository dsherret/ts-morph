import { ArrayUtils, errors, SyntaxKind, ts } from "@ts-morph/common";
import { getEndIndexFromArray, getNodesToReturn, insertIntoCommaSeparatedNodes, verifyAndGetIndex } from "../../../manipulation";
import { OptionalKind, ParameterDeclarationStructure, ParameteredNodeStructure } from "../../../structures";
import { Constructor } from "../../../types";
import { getNotFoundErrorMessageForNameOrFindFunction } from "../../../utils";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { Node } from "../common";
import { ParameterDeclaration } from "../function/ParameterDeclaration";
import { addParensToArrowFunctionIfNecessary } from "./helpers";

export type ParameteredNodeExtensionType = Node<ts.Node & { parameters: ts.NodeArray<ts.ParameterDeclaration> }>;

export interface ParameteredNode {
  /**
   * Gets a parameter or undefined if it doesn't exist.
   * @param name - Name of the parameter.
   */
  getParameter(name: string): ParameterDeclaration | undefined;
  /**
   * Gets a parameter or undefined if it doesn't exist.
   * @param findFunction - Function to use to find the parameter.
   */
  getParameter(findFunction: (declaration: ParameterDeclaration) => boolean): ParameterDeclaration | undefined;
  /**
   * Gets a parameter or throws if it doesn't exist.
   * @param name - Name of the parameter.
   */
  getParameterOrThrow(name: string): ParameterDeclaration;
  /**
   * Gets a parameter or throws if it doesn't exist.
   * @param findFunction - Function to use to find the parameter.
   */
  getParameterOrThrow(findFunction: (declaration: ParameterDeclaration) => boolean): ParameterDeclaration;
  /**
   * Gets all the parameters of the node.
   */
  getParameters(): ParameterDeclaration[];
  /**
   * Adds a parameter.
   * @param structure - Structure of the parameter.
   */
  addParameter(structure: OptionalKind<ParameterDeclarationStructure>): ParameterDeclaration;
  /**
   * Adds parameters.
   * @param structures - Structures of the parameters.
   */
  addParameters(structures: ReadonlyArray<OptionalKind<ParameterDeclarationStructure>>): ParameterDeclaration[];
  /**
   * Inserts parameters.
   * @param index - Child index to insert at.
   * @param structures - Parameters to insert.
   */
  insertParameters(index: number, structures: ReadonlyArray<OptionalKind<ParameterDeclarationStructure>>): ParameterDeclaration[];
  /**
   * Inserts a parameter.
   * @param index - Child index to insert at.
   * @param structures - Parameter to insert.
   */
  insertParameter(index: number, structure: OptionalKind<ParameterDeclarationStructure>): ParameterDeclaration;
}

export function ParameteredNode<T extends Constructor<ParameteredNodeExtensionType>>(Base: T): Constructor<ParameteredNode> & T {
  return class extends Base implements ParameteredNode {
    getParameter(nameOrFindFunction: string | ((declaration: ParameterDeclaration) => boolean)): ParameterDeclaration | undefined {
      const parameters = this.compilerNode.parameters;
      if (parameters.length === 0)
        return undefined;

      if (typeof nameOrFindFunction === "string") {
        for (let i = 0; i < parameters.length; i++) {
          if (bindingNameHasName(parameters[i].name, nameOrFindFunction))
            return this._getNodeFromCompilerNode(parameters[i]);
        }
        return undefined;
      }

      for (let i = 0; i < parameters.length; i++) {
        const param = this._getNodeFromCompilerNode(parameters[i]);
        if (nameOrFindFunction(param))
          return param;
      }
      return undefined;
    }

    getParameterOrThrow(nameOrFindFunction: string | ((declaration: ParameterDeclaration) => boolean)): ParameterDeclaration {
      const param = this.getParameter(nameOrFindFunction);
      if (param != null)
        return param;
      throw new errors.InvalidOperationError(getNotFoundErrorMessageForNameOrFindFunction("parameter", nameOrFindFunction));
    }

    getParameters() {
      const parameters = this.compilerNode.parameters;
      if (parameters.length === 0)
        return [];
      const compilerFactory = this._context.compilerFactory;
      const sourceFile = this._sourceFile;
      const result = new Array<ParameterDeclaration>(parameters.length);
      for (let i = 0; i < parameters.length; i++)
        result[i] = compilerFactory.getNodeFromCompilerNode(parameters[i], sourceFile);
      return result;
    }

    addParameter(structure: OptionalKind<ParameterDeclarationStructure>) {
      return this.addParameters([structure])[0];
    }

    addParameters(structures: ReadonlyArray<OptionalKind<ParameterDeclarationStructure>>) {
      return this.insertParameters(getEndIndexFromArray(this.compilerNode.parameters), structures);
    }

    insertParameter(index: number, structure: OptionalKind<ParameterDeclarationStructure>) {
      return this.insertParameters(index, [structure])[0];
    }

    insertParameters(index: number, structures: ReadonlyArray<OptionalKind<ParameterDeclarationStructure>>) {
      if (ArrayUtils.isNullOrEmpty(structures))
        return [];

      const parameters = this.getParameters();
      index = verifyAndGetIndex(index, parameters.length);

      const writer = this._getWriterWithQueuedChildIndentation();
      const structurePrinter = this._context.structurePrinterFactory.forParameterDeclaration();

      structurePrinter.printTexts(writer, structures);

      const newText = writer.toString();
      const addedParens = addParensToArrowFunctionIfNecessary(this, {
        getNewText: parameterText => index === 0 ? `(${newText}, ${parameterText})` : `(${parameterText}, ${newText})`,
        isLastParameter: index === 0,
      });

      if (!addedParens) {
        insertIntoCommaSeparatedNodes({
          parent: this.getFirstChildByKindOrThrow(SyntaxKind.OpenParenToken).getNextSiblingIfKindOrThrow(SyntaxKind.SyntaxList),
          currentNodes: parameters,
          insertIndex: index,
          newText,
          useTrailingCommas: false,
        });
      }

      return getNodesToReturn(parameters, this.getParameters(), index, false);
    }

    set(structure: Partial<ParameteredNodeStructure>) {
      callBaseSet(Base.prototype, this, structure);

      if (structure.parameters != null) {
        this.getParameters().forEach(p => p.remove());
        this.addParameters(structure.parameters);
      }

      return this;
    }

    getStructure() {
      const compilerParameters = this.compilerNode.parameters;
      const parameters: ParameterDeclarationStructure[] = compilerParameters.length === 0
        ? []
        : new Array(compilerParameters.length);
      for (let i = 0; i < compilerParameters.length; i++)
        parameters[i] = this._getNodeFromCompilerNode(compilerParameters[i]).getStructure();
      return callBaseGetStructure<ParameteredNodeStructure>(Base.prototype, this, {
        parameters,
      });
    }
  };
}

function bindingNameHasName(nameNode: ts.BindingName, name: string): boolean {
  if (ts.isArrayBindingPattern(nameNode) || ts.isObjectBindingPattern(nameNode)) {
    const elements = nameNode.elements;
    for (let i = 0; i < elements.length; i++) {
      const element = elements[i];
      if (!ts.isOmittedExpression(element) && element.name != null && bindingNameHasName(element.name, name))
        return true;
    }
    return false;
  }
  return nameNode.text === name;
}
