import { errors, SyntaxKind, ts } from "@ts-morph/common";
import { changeChildOrder, changeCommaSeparatedChildOrder, getGeneralFormatting } from "../../../manipulation";
import { Constructor } from "../../../types";
import { getParentSyntaxList } from "../../../utils";
import { Node } from "../common";
import { CommentNodeParser, ExtendedParser, isComment } from "../utils";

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
      const compilerNode = this.compilerNode;
      const sourceFile = this._sourceFile.compilerNode;
      const parent = isComment(compilerNode)
        ? this.getParentSyntaxListOrThrow().compilerNode
        : getParentSyntaxList(compilerNode, sourceFile) ?? this.getParentSyntaxListOrThrow().compilerNode;
      const children = ExtendedParser.getCompilerChildren(parent, sourceFile);
      if (!isCommaSeparated(compilerNode, parent, children)) {
        const index = children.indexOf(compilerNode);
        if (index === -1)
          throw new errors.NotImplementedError("For some reason the child's parent did not contain the child.");
        return index;
      }

      let order = 0;
      for (let i = 0; i < children.length; i++) {
        const child = children[i];
        if (child === compilerNode)
          return order;
        if (child.kind !== SyntaxKind.CommaToken)
          order++;
      }

      throw new errors.NotImplementedError("For some reason the child's parent did not contain the child.");
    }

    setOrder(order: number) {
      const compilerNode = this.compilerNode;
      const parent = this.getParentSyntaxListOrThrow();
      const children = parent._getCompilerChildren();
      if (isCommaSeparated(compilerNode, parent.compilerNode, children)) {
        let oldIndex = -1;
        let count = 0;
        for (let i = 0; i < children.length; i++) {
          const child = children[i];
          if (child === compilerNode)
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

      const childIndex = children.indexOf(compilerNode);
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

function isCommaSeparated(node: ts.Node, parentSyntaxList: ts.SyntaxList, children: readonly ts.Node[]) {
  const grandParent = parentSyntaxList.parent;
  if (grandParent != null) {
    switch (grandParent.kind) {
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
        if (node.kind === SyntaxKind.EnumMember || CommentNodeParser.isCommentEnumMember(node))
          return true;
        break;
      default:
        if (node.kind === SyntaxKind.Parameter || node.kind === SyntaxKind.TypeParameter)
          return true;
        break;
    }
  }

  for (let i = 0; i < children.length; i++) {
    if (children[i].kind === SyntaxKind.CommaToken)
      return true;
  }

  return false;
}
