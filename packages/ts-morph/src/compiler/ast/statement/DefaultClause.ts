import { SyntaxKind, ts } from "@ts-morph/common";
import { removeClausedNodeChild } from "../../../manipulation";
import { DefaultClauseSpecificStructure, DefaultClauseStructure, StructureKind } from "../../../structures";
import { TextInsertableNode } from "../base";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { Node } from "../common";
import { StatementedNode } from "./StatementedNode";

const createBase = <T extends typeof Node>(ctor: T) => TextInsertableNode(StatementedNode(ctor));
export const DefaultClauseBase = createBase(Node);
export class DefaultClause extends DefaultClauseBase<ts.DefaultClause> {
  /**
   * Removes the default clause.
   */
  remove() {
    removeClausedNodeChild(this);
  }

  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   */
  set(structure: Partial<DefaultClauseStructure>) {
    callBaseSet(DefaultClauseBase.prototype, this, structure);
    return this;
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): DefaultClauseStructure {
    return callBaseGetStructure<DefaultClauseSpecificStructure>(DefaultClauseBase.prototype, this, {
      kind: StructureKind.DefaultClause,
    }) as any as DefaultClauseStructure;
  }

  /**
   * Gets the indentation level of the current node.
   */
  override getIndentationLevel() {
    // typescript's language service indents a clause after an empty preceding clause as a child statement
    return this.getParentIfKind(SyntaxKind.CaseBlock)?.getChildIndentationLevel() ?? super.getIndentationLevel();
  }
}
