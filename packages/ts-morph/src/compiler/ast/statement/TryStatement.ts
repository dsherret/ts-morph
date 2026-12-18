import { errors, ts } from "@ts-morph/common";
import { JSDocableNode } from "../base";
import { Block } from "./Block";
import { CatchClause } from "./CatchClause";
import { Statement } from "./Statement";

export const TryStatementBase = JSDocableNode(Statement);
export class TryStatement extends TryStatementBase<ts.TryStatement> {
  /**
   * Gets this try statement's try block.
   */
  getTryBlock(): Block {
    return this._getNodeFromCompilerNode(this.compilerNode.tryBlock);
  }

  /**
   * Gets this try statement's catch clause or undefined if none exists.
   */
  getCatchClause(): CatchClause | undefined {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.catchClause);
  }

  /**
   * Gets this try statement's catch clause or throws if none exists.
   */
  getCatchClauseOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getCatchClause(), message ?? "Expected to find a catch clause.", this);
  }

  /**
   * Gets this try statement's finally block or undefined if none exists.
   */
  getFinallyBlock(): Block | undefined {
    if (this.compilerNode.finallyBlock == null || this.compilerNode.finallyBlock.getFullWidth() === 0)
      return undefined;

    return this._getNodeFromCompilerNode(this.compilerNode.finallyBlock);
  }

  /**
   * Gets this try statement's finally block or throws if none exists.
   */
  getFinallyBlockOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getFinallyBlock(), message ?? "Expected to find a finally block.", this);
  }
}
