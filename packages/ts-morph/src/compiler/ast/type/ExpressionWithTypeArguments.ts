import { ts } from "@ts-morph/common";
import { ChildOrderableNode, TypeArgumentedNode } from "../base";
import { LeftHandSideExpressionedNode, MemberExpression } from "../expression";

const createBase = <T extends typeof MemberExpression>(ctor: T) => ChildOrderableNode(TypeArgumentedNode(LeftHandSideExpressionedNode(ctor)));
export const ExpressionWithTypeArgumentsBase = createBase(MemberExpression);
export class ExpressionWithTypeArguments extends ExpressionWithTypeArgumentsBase<ts.ExpressionWithTypeArguments> {
}
