import { ts } from "@ts-morph/common";
import { JSDocableNode } from "../base";
import { Statement } from "./Statement";

export const IterationStatementBase = JSDocableNode(Statement);
export class IterationStatement<T extends ts.IterationStatement = ts.IterationStatement> extends IterationStatementBase<T> {
  /**
   * Gets this iteration statement's statement.
   */
  getStatement(): Statement {
    return this._getNodeFromCompilerNode(this.compilerNode.statement);
  }
}
