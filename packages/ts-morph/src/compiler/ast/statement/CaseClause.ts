import { SyntaxKind, ts } from "@ts-morph/common";
import { removeClausedNodeChild } from "../../../manipulation";
import { CaseClauseSpecificStructure, CaseClauseStructure, ExpressionedNodeStructure, StructureKind } from "../../../structures";
import { JSDocableNode, TextInsertableNode } from "../base";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { Node } from "../common";
import { ExpressionedNode } from "../expression";
import { StatementedNode } from "./StatementedNode";

const createBase = <T extends typeof Node>(ctor: T) => JSDocableNode(ExpressionedNode(TextInsertableNode(StatementedNode(ctor))));
export const CaseClauseBase = createBase(Node);
export class CaseClause extends CaseClauseBase<ts.CaseClause> {
  /**
   * Removes this case clause.
   */
  remove() {
    removeClausedNodeChild(this);
  }

  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   */
  set(structure: Partial<CaseClauseStructure>) {
    callBaseSet(CaseClauseBase.prototype, this, structure);
    return this;
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): CaseClauseStructure {
    return callBaseGetStructure<CaseClauseSpecificStructure & ExpressionedNodeStructure>(CaseClauseBase.prototype, this, {
      kind: StructureKind.CaseClause,
      expression: this.getExpression().getText(),
    }) as any as CaseClauseStructure;
  }

  /**
   * Gets the indentation level of the current node.
   */
  override getIndentationLevel() {
    // typescript's language service indents a clause after an empty preceding clause as a child statement
    return this.getParentIfKind(SyntaxKind.CaseBlock)?.getChildIndentationLevel() ?? super.getIndentationLevel();
  }
}
