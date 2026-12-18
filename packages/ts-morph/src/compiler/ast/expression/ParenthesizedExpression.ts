import { ts } from "@ts-morph/common";
import { JSDocableNode } from "../base";
import { Expression } from "./Expression";
import { ExpressionedNode } from "./expressioned";

export const ParenthesizedExpressionBase = ExpressionedNode(JSDocableNode(Expression));
export class ParenthesizedExpression extends ParenthesizedExpressionBase<ts.ParenthesizedExpression> {
}
