import { ts } from "@ts-morph/common";
import { JSDocableNode } from "../base";
import { ExpressionedNode } from "../expression";
import { Statement } from "./Statement";

export const WithStatementBase = ExpressionedNode(JSDocableNode(Statement));
export class WithStatement extends WithStatementBase<ts.WithStatement> {
  /**
   * Gets this with statement's statement.
   */
  getStatement(): Statement {
    return this._getNodeFromCompilerNode(this.compilerNode.statement);
  }
}
