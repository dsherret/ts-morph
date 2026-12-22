import { ts } from "@ts-morph/common";
import { CaseClauseStructure, CaseOrDefaultClauseStructures, DefaultClauseStructure, OptionalKind } from "../../../structures";
import { WriterFunction } from "../../../types";
import { CaseOrDefaultClause } from "../aliases";
import { JSDocableNode } from "../base";
import { ExpressionedNode } from "../expression";
import { CaseBlock } from "./CaseBlock";
import { CaseClause } from "./CaseClause";
import { DefaultClause } from "./DefaultClause";
import { Statement } from "./Statement";

const createBase = <T extends typeof Statement>(ctor: T) => ExpressionedNode(JSDocableNode(ctor));
export const SwitchStatementBase = createBase(Statement);
export class SwitchStatement extends SwitchStatementBase<ts.SwitchStatement> {
  /**
   * Gets this switch statement's case block.
   */
  getCaseBlock(): CaseBlock {
    return this._getNodeFromCompilerNode(this.compilerNode.caseBlock);
  }

  /**
   * Gets the switch statement's case block's clauses.
   */
  getClauses(): CaseOrDefaultClause[] {
    const clauses = this.compilerNode.caseBlock.clauses;
    if (clauses == null || clauses.length === 0)
      return [];
    return clauses.map(s => this._getNodeFromCompilerNode(s));
  }

  /**
   * Adds a clause to the switch statement's case block.
   * @param structure - Structure, text, or writer function of the clause to add.
   */
  addClause(structure: string | WriterFunction | CaseOrDefaultClauseStructures): CaseOrDefaultClause {
    return this.getCaseBlock().addClause(structure);
  }

  /**
   * Adds clauses to the switch statement's case block.
   * @param structures - Structures, text, or writer function of the clauses to add.
   */
  addClauses(
    structures: string | WriterFunction | ReadonlyArray<string | WriterFunction | CaseOrDefaultClauseStructures>,
  ): CaseOrDefaultClause[] {
    return this.getCaseBlock().addClauses(structures);
  }

  /**
   * Inserts a clause at the specified index in the switch statement's case block.
   * @param index - Child index to insert at.
   * @param structure - Structure, text, or writer function of the clause to insert.
   */
  insertClause(index: number, structure: string | WriterFunction | CaseOrDefaultClauseStructures): CaseOrDefaultClause {
    return this.getCaseBlock().insertClause(index, structure);
  }

  /**
   * Inserts clauses at the specified index in the switch statement's case block.
   * @param index - Child index to insert at.
   * @param structures - Structures, text, or writer function of the clauses to insert.
   */
  insertClauses(
    index: number,
    structures: string | WriterFunction | ReadonlyArray<string | WriterFunction | CaseOrDefaultClauseStructures>,
  ): CaseOrDefaultClause[] {
    return this.getCaseBlock().insertClauses(index, structures);
  }

  /**
   * Adds a case clause to the switch statement's case block.
   * @param structure - Structure of the case clause to add.
   */
  addCaseClause(structure: OptionalKind<CaseClauseStructure>): CaseClause {
    return this.getCaseBlock().addCaseClause(structure);
  }

  /**
   * Adds case clauses to the switch statement's case block.
   * @param structures - Structures of the case clauses to add.
   */
  addCaseClauses(structures: ReadonlyArray<OptionalKind<CaseClauseStructure>>): CaseClause[] {
    return this.getCaseBlock().addCaseClauses(structures);
  }

  /**
   * Inserts a case clause at the specified index in the switch statement's case block.
   * @param index - Child index to insert at.
   * @param structure - Structure of the case clause to insert.
   */
  insertCaseClause(index: number, structure: OptionalKind<CaseClauseStructure>): CaseClause {
    return this.getCaseBlock().insertCaseClause(index, structure);
  }

  /**
   * Inserts case clauses at the specified index in the switch statement's case block.
   * @param index - Child index to insert at.
   * @param structures - Structures of the case clauses to insert.
   */
  insertCaseClauses(index: number, structures: ReadonlyArray<OptionalKind<CaseClauseStructure>>): CaseClause[] {
    return this.getCaseBlock().insertCaseClauses(index, structures);
  }

  /**
   * Adds a default clause to the switch statement's case block.
   * @param structure - Structure of the default clause to add.
   */
  addDefaultClause(structure?: OptionalKind<DefaultClauseStructure>): DefaultClause {
    return this.getCaseBlock().addDefaultClause(structure);
  }

  /**
   * Inserts a default clause at the specified index in the switch statement's case block.
   * @param index - Child index to insert at.
   * @param structure - Structure of the default clause to insert.
   */
  insertDefaultClause(index: number, structure?: OptionalKind<DefaultClauseStructure>): DefaultClause {
    return this.getCaseBlock().insertDefaultClause(index, structure);
  }

  /**
   * Removes the specified clause based on the provided index.
   * @param index - Index.
   */
  removeClause(index: number) {
    return this.getCaseBlock().removeClause(index);
  }

  /**
   * Removes the specified clauses based on the provided index range.
   * @param indexRange - Index range.
   */
  removeClauses(indexRange: [number, number]) {
    return this.getCaseBlock().removeClauses(indexRange);
  }
}
