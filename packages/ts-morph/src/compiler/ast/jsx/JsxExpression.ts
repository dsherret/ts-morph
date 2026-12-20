import { ts } from "@ts-morph/common";
import { removeJsxExpression } from "../../../manipulation";
import { DotDotDotTokenableNode } from "../base";
import { Expression, ExpressionableNode } from "../expression";

export const JsxExpressionBase = ExpressionableNode(DotDotDotTokenableNode(Expression));
export class JsxExpression extends JsxExpressionBase<ts.JsxExpression> {
  /**
   * Removes this JSX expression.
   * @throws InvalidOperationError when the parent does not allow removing this node.
   */
  remove() {
    removeJsxExpression(this);
  }
}
