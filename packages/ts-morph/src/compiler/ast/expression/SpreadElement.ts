import { ts } from "@ts-morph/common";
import { removeCommaSeparatedChild } from "../../../manipulation";
import { Expression } from "./Expression";
import { ExpressionedNode } from "./expressioned";

export const SpreadElementBase = ExpressionedNode(Expression);
export class SpreadElement extends SpreadElementBase<ts.SpreadElement> {
  /**
   * Removes this spread element from its array or argument list.
   */
  remove() {
    removeCommaSeparatedChild(this);
  }
}
