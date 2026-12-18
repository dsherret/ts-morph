import { errors, ts } from "@ts-morph/common";
import { JSDocableNode } from "../base";
import { Identifier } from "../name";
import { Statement } from "./Statement";

export const BreakStatementBase = JSDocableNode(Statement);
export class BreakStatement extends BreakStatementBase<ts.BreakStatement> {
  /**
   * Gets this break statement's label or undefined if it does not exist.
   */
  getLabel(): Identifier | undefined {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.label);
  }

  /**
   * Gets this break statement's label or throw if it does not exist.
   */
  getLabelOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getLabel(), message ?? "Expected to find a label.", this);
  }
}
