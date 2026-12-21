import { ts } from "@ts-morph/common";
import { removeCommaSeparatedChild } from "../../../manipulation";
import { ChildOrderableNode } from "../base";
import { Expression } from "./Expression";

export const OmittedExpressionBase = ChildOrderableNode(Expression);
export class OmittedExpression extends OmittedExpressionBase<ts.OmittedExpression> {
  /**
   * Removes this omitted expression.
   */
  remove() {
    removeCommaSeparatedChild(this);
  }
}
