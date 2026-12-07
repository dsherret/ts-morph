import { errors, SyntaxKind, ts } from "@ts-morph/common";
import { removeStatementedNodeChildren } from "../../../manipulation";
import { ChildOrderableNode } from "../base";
import { Node } from "../common";

export const StatementBase = ChildOrderableNode(Node);
export class Statement<T extends ts.Statement = ts.Statement> extends StatementBase<T> {
  /**
   * Removes the statement.
   * @throws InvalidOperationError when the statement is an if statement's then statement, or an else statement
   * whose removal would cause an outer else to belong to its if statement.
   */
  remove() {
    const nodes: Node[] = [];
    const parent = this.getParent();
    if (Node.isIfStatement(parent)) {
      if (parent.compilerNode.thenStatement === this.compilerNode)
        throw new errors.InvalidOperationError("Cannot remove the then statement of an if statement.");
      if (isFollowedByOuterElse(parent))
        throw new errors.InvalidOperationError("Cannot remove the else statement because an outer else would then belong to this if statement.");
      // need to also remove the else keyword
      nodes.push(this.getPreviousSiblingIfKindOrThrow(SyntaxKind.ElseKeyword));
    }
    nodes.push(this);

    removeStatementedNodeChildren(nodes);
  }
}

/** Gets if the node ends where the then statement of an outer if statement with an else ends (ex. `if (a) if (b) x; else y; else z;`). */
function isFollowedByOuterElse(node: Node) {
  let parent = node.getParent();
  while (parent != null) {
    if (Node.isIfStatement(parent) && parent.compilerNode.thenStatement === node.compilerNode && parent.compilerNode.elseStatement != null)
      return true;
    if (parent.getEnd() !== node.getEnd())
      return false;
    node = parent;
    parent = node.getParent();
  }
  return false;
}
