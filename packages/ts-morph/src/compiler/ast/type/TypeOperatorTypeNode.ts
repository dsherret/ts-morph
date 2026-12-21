import { errors, SyntaxKind, ts } from "@ts-morph/common";
import { insertIntoParentTextRange } from "../../../manipulation";
import { WriterFunction } from "../../../types";
import { replaceTypeNodeChild } from "./helpers/typeNodeHelpers";
import { TypeNode } from "./TypeNode";

export class TypeOperatorTypeNode extends TypeNode<ts.TypeOperatorNode> {
  /** Gets the operator of the type node. */
  getOperator() {
    return this.compilerNode.operator;
  }

  /**
   * Sets the operator of the type node.
   * @param operator - Type operator syntax kind (`SyntaxKind.KeyOfKeyword`, `SyntaxKind.UniqueKeyword`, or `SyntaxKind.ReadonlyKeyword`).
   */
  setOperator(operator: SyntaxKind.KeyOfKeyword | SyntaxKind.UniqueKeyword | SyntaxKind.ReadonlyKeyword): this {
    const operatorText = getOperatorText(operator, this);
    const currentOperator = this.getOperator();
    if (currentOperator === operator)
      return this;

    const operatorToken = this.getFirstChildByKindOrThrow(currentOperator);
    insertIntoParentTextRange({
      parent: this,
      insertPos: operatorToken.getStart(),
      newText: operatorText,
      replacing: {
        textLength: operatorToken.getWidth(),
      },
    });
    return this;
  }

  /** Gets the node within the type operator. */
  getTypeNode(): TypeNode {
    return this._getNodeFromCompilerNode(this.compilerNode.type);
  }

  /**
   * Sets the type within the type operator.
   * @param textOrWriterFunction - Text or writer function to set the type with.
   */
  setType(textOrWriterFunction: string | WriterFunction): this {
    replaceTypeNodeChild({
      parent: this,
      child: this.getTypeNode(),
      textOrWriterFunction,
      precedence: "typeOperator",
    });
    return this;
  }
}

function getOperatorText(
  operator: SyntaxKind.KeyOfKeyword | SyntaxKind.UniqueKeyword | SyntaxKind.ReadonlyKeyword,
  node: TypeOperatorTypeNode,
): string {
  switch (operator) {
    case SyntaxKind.KeyOfKeyword:
      return "keyof";
    case SyntaxKind.UniqueKeyword:
      return "unique";
    case SyntaxKind.ReadonlyKeyword:
      return "readonly";
    default:
      throw new errors.InvalidOperationError(`Expected a valid type operator (keyof, unique, or readonly), but received: ${String(operator)}`, node);
  }
}
