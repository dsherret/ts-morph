import { errors, ts } from "@ts-morph/common";
import { JSDocableNode } from "../base";
import { Identifier } from "../name";
import { Statement } from "./Statement";

export const ContinueStatementBase = JSDocableNode(Statement);
export class ContinueStatement extends ContinueStatementBase<ts.ContinueStatement> {
  /**
   * Gets this continue statement's label or undefined if it does not exist.
   */
  getLabel(): Identifier | undefined {
    return this.compilerNode.label == null
      ? undefined
      : this._getNodeFromCompilerNode(this.compilerNode.label);
  }

  /**
   * Gets this continue statement's label or throw if it does not exist.
   */
  getLabelOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getLabel(), message ?? "Expected to find a label.", this);
  }
}
