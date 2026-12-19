import { ts } from "@ts-morph/common";
import { JSDocableNode } from "../base";
import { ExpressionedNode } from "../expression";
import { Statement } from "./Statement";

const createBase = <T extends typeof Statement>(ctor: T) => ExpressionedNode(JSDocableNode(ctor));
export const WithStatementBase = createBase(Statement);
export class WithStatement extends WithStatementBase<ts.WithStatement> {
  /**
   * Gets this with statement's statement.
   */
  getStatement(): Statement {
    return this._getNodeFromCompilerNode(this.compilerNode.statement);
  }
}
