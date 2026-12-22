import { ts } from "@ts-morph/common";
import { removeCommaSeparatedChild } from "../../../manipulation";
import { Expression } from "./Expression";

export const OmittedExpressionBase = Expression;
export class OmittedExpression extends OmittedExpressionBase<ts.OmittedExpression> {
  /**
   * Removes this omitted expression.
   */
  remove() {
    removeCommaSeparatedChild(this);
  }
}
