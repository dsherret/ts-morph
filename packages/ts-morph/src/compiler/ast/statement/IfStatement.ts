import { ts } from "@ts-morph/common";
import { JSDocableNode } from "../base";
import { ExpressionedNode } from "../expression";
import { Statement } from "./Statement";

const createBase = <T extends typeof Statement>(ctor: T) => ExpressionedNode(JSDocableNode(ctor));
export const IfStatementBase = createBase(Statement);
export class IfStatement extends IfStatementBase<ts.IfStatement> {
  /**
   * Gets this if statement's then statement.
   */
  getThenStatement(): Statement {
    return this._getNodeFromCompilerNode(this.compilerNode.thenStatement);
  }

  /**
   * Gets this if statement's else statement.
   */
  getElseStatement(): Statement | undefined {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.elseStatement);
  }
}
