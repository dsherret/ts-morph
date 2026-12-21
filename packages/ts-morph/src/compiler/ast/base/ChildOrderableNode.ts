import { errors, SyntaxKind, ts } from "@ts-morph/common";
import { changeChildOrder, changeCommaSeparatedChildOrder, getGeneralFormatting } from "../../../manipulation";
import { Constructor } from "../../../types";
import { Node, SyntaxList } from "../common";

export type ChildOrderableNodeExtensionType = Node;

export interface ChildOrderableNode {
  /**
   * Gets the 0-based child order of the node within its parent syntax list (excluding separator tokens like commas).
   *
   * Matches the index accepted by `#setOrder` and unfiltered parent `insert*` methods (such as on `ObjectLiteralExpression`,
   * `EnumDeclaration`, `InterfaceDeclaration`, `ArrayBindingPattern`, `ArrayLiteralExpression`, and `StatementedNode`).
   * Note: In class declarations and expressions, `insert*` methods index `getMembersWithComments()`, which omits overload signatures
   * and semicolon class elements (`;`), so `#getOrder` can differ when those precede the node.
   */
  getOrder(): number;
  /**
   * Sets the 0-based child order of the node within its parent.
   * @param order - Zero-based order within the parent syntax list (excluding separator tokens like commas).
   */
  setOrder(order: number): this;
}

export function ChildOrderableNode<T extends Constructor<ChildOrderableNodeExtensionType>>(Base: T): Constructor<ChildOrderableNode> & T {
  return class extends Base implements ChildOrderableNode {
    getOrder() {
      const parent = this.getParentSyntaxListOrThrow();
      const children = parent._getCompilerChildren();
      if (!isCommaSeparated(this, parent, children)) {
        const index = children.indexOf(this.compilerNode);
        if (index === -1)
          throw new errors.NotImplementedError("For some reason the child's parent did not contain the child.");
        return index;
      }

      let order = 0;
      for (const child of children) {
        if (child === this.compilerNode)
          return order;
        if (child.kind !== SyntaxKind.CommaToken)
          order++;
      }

      throw new errors.NotImplementedError("For some reason the child's parent did not contain the child.");
    }

    setOrder(order: number) {
      const parent = this.getParentSyntaxListOrThrow();
      const children = parent._getCompilerChildren();
      if (isCommaSeparated(this, parent, children)) {
        let oldIndex = -1;
        let count = 0;
        for (const child of children) {
          if (child === this.compilerNode)
            oldIndex = count;
          if (child.kind !== SyntaxKind.CommaToken)
            count++;
        }

        if (oldIndex === -1)
          throw new errors.NotImplementedError("For some reason the child's parent did not contain the child.");

        errors.throwIfOutOfRange(order, [0, count - 1], "order");

        if (oldIndex === order)
          return this;

        changeCommaSeparatedChildOrder({
          parent,
          oldIndex,
          newIndex: order,
        });
        return this;
      }

      const childIndex = children.indexOf(this.compilerNode);
      if (childIndex === -1)
        throw new errors.NotImplementedError("For some reason the child's parent did not contain the child.");

      errors.throwIfOutOfRange(order, [0, children.length - 1], "order");

      if (childIndex === order)
        return this;

      changeChildOrder({
        parent,
        getSiblingFormatting: getGeneralFormatting,
        oldIndex: childIndex,
        newIndex: order,
      });
      return this;
    }
  };
}

function isCommaSeparated(node: Node, parentSyntaxList: SyntaxList, children: readonly ts.Node[]) {
  for (const child of children) {
    if (child.kind === SyntaxKind.CommaToken)
      return true;
  }

  const grandParent = parentSyntaxList.getParent();
  if (grandParent == null)
    return false;

  switch (grandParent.getKind()) {
    case SyntaxKind.ObjectLiteralExpression:
    case SyntaxKind.ArrayLiteralExpression:
    case SyntaxKind.NamedImports:
    case SyntaxKind.NamedExports:
    case SyntaxKind.ObjectBindingPattern:
    case SyntaxKind.ArrayBindingPattern:
    case SyntaxKind.VariableDeclarationList:
    case SyntaxKind.HeritageClause:
    case SyntaxKind.ImportAttributes:
      return true;
    case SyntaxKind.EnumDeclaration:
      return node.getKind() === SyntaxKind.EnumMember || Node.isCommentEnumMember(node);
    default:
      return node.getKind() === SyntaxKind.Parameter || node.getKind() === SyntaxKind.TypeParameter;
  }
}
