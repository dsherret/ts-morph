import { ts } from "@ts-morph/common";
import { JSDocableNode } from "../base";
import { Expression } from "./Expression";
import { ExpressionedNode } from "./expressioned";

const createBase = <T extends typeof Expression>(ctor: T) => ExpressionedNode(JSDocableNode(ctor));
export const ParenthesizedExpressionBase = createBase(Expression);
export class ParenthesizedExpression extends ParenthesizedExpressionBase<ts.ParenthesizedExpression> {
}
