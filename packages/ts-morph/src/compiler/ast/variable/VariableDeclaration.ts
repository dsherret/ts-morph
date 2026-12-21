import { errors, SyntaxKind, ts } from "@ts-morph/common";
import { removeChildren, removeCommaSeparatedChild } from "../../../manipulation";
import { StructureKind, VariableDeclarationSpecificStructure, VariableDeclarationStructure } from "../../../structures";
import {
  BindingNamedNode,
  ChildOrderableNode,
  ExclamationTokenableNode,
  ExportGetableNode,
  InitializerExpressionableNode,
  JSDocableNode,
  TypedNode,
} from "../base";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { Node } from "../common";

const createBase = <T extends typeof Node>(ctor: T) =>
  ChildOrderableNode(JSDocableNode(ExportGetableNode(ExclamationTokenableNode(
    TypedNode(InitializerExpressionableNode(BindingNamedNode(ctor))),
  ))));
export const VariableDeclarationBase = createBase(Node);
export class VariableDeclaration extends VariableDeclarationBase<ts.VariableDeclaration> {
  /**
   * Removes this variable declaration.
   */
  remove() {
    const parent = this.getParentOrThrow();

    switch (parent.getKind()) {
      case SyntaxKind.VariableDeclarationList:
        removeFromDeclarationList(this);
        break;
      case SyntaxKind.CatchClause:
        removeFromCatchClause(this);
        break;
      default:
        throw new errors.NotImplementedError(`Not implemented for syntax kind: ${parent.getKindName()}`);
    }

    function removeFromDeclarationList(node: VariableDeclaration) {
      const variableStatement = parent.getParentIfKindOrThrow(SyntaxKind.VariableStatement);
      if (variableStatement.compilerNode.declarationList.declarations.length === 1)
        variableStatement.remove();
      else
        removeCommaSeparatedChild(node);
    }

    function removeFromCatchClause(node: VariableDeclaration) {
      removeChildren({
        children: [
          node.getPreviousSiblingIfKindOrThrow(SyntaxKind.OpenParenToken),
          node,
          node.getNextSiblingIfKindOrThrow(SyntaxKind.CloseParenToken),
        ],
        removePrecedingSpaces: true,
      });
    }
  }

  /**
   * Gets the corresponding variable statement if it exists. Throws for variable declarations in for statements.
   */
  getVariableStatementOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getVariableStatement(), message ?? "Expected the grandparent to be a variable statement.", this);
  }

  /**
   * Gets the corresponding variable statement if it exists. Returns undefined for variable declarations in for statements.
   */
  getVariableStatement() {
    const parent = this.compilerNode.parent;
    const grandParent = parent?.parent;
    if (grandParent == null)
      this.getParentOrThrow().getParentOrThrow();
    return ts.isVariableStatement(grandParent!) ? this._getNodeFromCompilerNode(grandParent) : undefined;
  }

  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   */
  set(structure: Partial<VariableDeclarationStructure>) {
    callBaseSet(VariableDeclarationBase.prototype, this, structure);
    return this;
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): VariableDeclarationStructure {
    return callBaseGetStructure<VariableDeclarationSpecificStructure>(VariableDeclarationBase.prototype, this, {
      kind: StructureKind.VariableDeclaration,
    }) as any as VariableDeclarationStructure;
  }
}
