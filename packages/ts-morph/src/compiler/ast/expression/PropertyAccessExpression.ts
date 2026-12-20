import { ts } from "@ts-morph/common";
import { MemberNamedNode, QuestionDotTokenableNode } from "../base";
import { LeftHandSideExpressionedNode } from "./expressioned";
import { MemberExpression } from "./MemberExpression";

const createBase = <T extends typeof MemberExpression>(ctor: T) => MemberNamedNode(QuestionDotTokenableNode(LeftHandSideExpressionedNode(ctor)));
export const PropertyAccessExpressionBase = createBase(MemberExpression);
export class PropertyAccessExpression<T extends ts.PropertyAccessExpression = ts.PropertyAccessExpression> extends PropertyAccessExpressionBase<T> {
}
