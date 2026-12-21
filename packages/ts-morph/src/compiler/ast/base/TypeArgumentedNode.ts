import { ArrayUtils, errors, SyntaxKind, ts } from "@ts-morph/common";
import {
  getNodesToReturn,
  insertIntoCommaSeparatedNodes,
  insertIntoParentTextRange,
  removeChildren,
  removeCommaSeparatedChild,
  verifyAndGetIndex,
} from "../../../manipulation";
import { Constructor } from "../../../types";
import { Node } from "../common";
import { TypeNode } from "../type";

export type TypeArgumentedNodeExtensionType = Node<ts.Node & { typeArguments?: ts.NodeArray<ts.TypeNode> }>;

export interface TypeArgumentedNode {
  /**
   * Gets all the type arguments of the node.
   */
  getTypeArguments(): TypeNode[];
  /**
   * Adds a type argument.
   * @param argumentText - Argument text to add.
   */
  addTypeArgument(argumentText: string): TypeNode;
  /**
   * Adds type arguments.
   * @param argumentTexts - Argument texts to add.
   */
  addTypeArguments(argumentTexts: ReadonlyArray<string>): TypeNode[];
  /**
   * Inserts a type argument.
   * @param index - Child index to insert at.
   * @param argumentText - Argument text to insert.
   */
  insertTypeArgument(index: number, argumentText: string): TypeNode;
  /**
   * Inserts type arguments.
   * @param index - Child index to insert at.
   * @param argumentTexts - Argument texts to insert.
   */
  insertTypeArguments(index: number, argumentTexts: ReadonlyArray<string>): TypeNode[];
  /**
   * Removes a type argument.
   * @param typeArg - Type argument to remove.
   */
  removeTypeArgument(typeArg: Node): this;
  /**
   * Removes a type argument.
   * @param index - Index to remove.
   */
  removeTypeArgument(index: number): this;
  /**
   * Removes a type argument.
   * @internal
   * @param typeArgOrIndex - Type argument of index to remove.
   */
  removeTypeArgument(typeArgOrIndex: Node | number): this;
}

export function TypeArgumentedNode<T extends Constructor<TypeArgumentedNodeExtensionType>>(Base: T): Constructor<TypeArgumentedNode> & T {
  return class extends Base implements TypeArgumentedNode {
    getTypeArguments() {
      const typeArguments = this.compilerNode.typeArguments;
      if (typeArguments == null || typeArguments.length === 0)
        return [];
      const compilerFactory = this._context.compilerFactory;
      const sourceFile = this._sourceFile;
      const result = new Array<TypeNode>(typeArguments.length);
      for (let i = 0; i < typeArguments.length; i++)
        result[i] = compilerFactory.getNodeFromCompilerNode(typeArguments[i], sourceFile);
      return result;
    }

    addTypeArgument(argumentText: string) {
      return this.addTypeArguments([argumentText])[0];
    }

    addTypeArguments(argumentTexts: ReadonlyArray<string>) {
      return this.insertTypeArguments(this.compilerNode.typeArguments?.length ?? 0, argumentTexts);
    }

    insertTypeArgument(index: number, argumentText: string) {
      return this.insertTypeArguments(index, [argumentText])[0];
    }

    insertTypeArguments(index: number, argumentTexts: ReadonlyArray<string>) {
      if (ArrayUtils.isNullOrEmpty(argumentTexts))
        return [];

      const typeArguments = this.getTypeArguments();
      index = verifyAndGetIndex(index, typeArguments.length);

      if (typeArguments.length === 0) {
        insertIntoParentTextRange({
          insertPos: getInsertPos(this),
          parent: this,
          newText: `<${argumentTexts.join(", ")}>`,
        });
      } else {
        insertIntoCommaSeparatedNodes({
          parent: typeArguments[0].getParentSyntaxListOrThrow(),
          currentNodes: typeArguments,
          insertIndex: index,
          newText: argumentTexts.join(", "),
          useTrailingCommas: false,
        });
      }

      return getNodesToReturn(typeArguments, this.getTypeArguments(), index, false);
    }

    removeTypeArgument(typeArg: Node): this;
    removeTypeArgument(index: number): this;
    removeTypeArgument(typeArgOrIndex: Node | number) {
      const compilerTypeArgs = this.compilerNode.typeArguments;
      if (compilerTypeArgs == null || compilerTypeArgs.length === 0)
        throw new errors.InvalidOperationError("Cannot remove a type argument when none exist.");
      const typeArgToRemove = typeof typeArgOrIndex === "number"
        ? this._getNodeFromCompilerNode(compilerTypeArgs[verifyAndGetIndex(typeArgOrIndex, compilerTypeArgs.length - 1)])
        : typeArgOrIndex;

      if (compilerTypeArgs.length === 1) {
        const childSyntaxList = typeArgToRemove.getParentSyntaxListOrThrow();
        removeChildren({
          children: [
            childSyntaxList.getPreviousSiblingIfKindOrThrow(SyntaxKind.LessThanToken),
            childSyntaxList,
            childSyntaxList.getNextSiblingIfKindOrThrow(SyntaxKind.GreaterThanToken),
          ],
        });
      } else {
        removeCommaSeparatedChild(typeArgToRemove);
      }

      return this;
    }
  };
}

function getInsertPos(node: TypeArgumentedNode & Node) {
  if (Node.isCallExpression(node))
    return (node.getQuestionDotTokenNode() ?? node.getExpression()).getEnd();
  if (Node.isNewExpression(node) || Node.isExpressionWithTypeArguments(node))
    return node.getExpression().getEnd();
  if (Node.isTypeReference(node))
    return node.getTypeName().getEnd();
  if (Node.isTypeQuery(node))
    return node.getExprName().getEnd();
  if (Node.isImportTypeNode(node))
    return (node.getQualifier() ?? node.getFirstChildByKindOrThrow(SyntaxKind.CloseParenToken)).getEnd();
  if (Node.isJsxOpeningElement(node) || Node.isJsxSelfClosingElement(node))
    return node.getTagNameNode().getEnd();
  if (Node.isTaggedTemplateExpression(node))
    return node.getTag().getEnd();
  return errors.throwNotImplementedForSyntaxKindError(node.compilerNode.kind, node);
}
