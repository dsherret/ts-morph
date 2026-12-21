import { ts } from "@ts-morph/common";
import { ChildOrderableNode } from "../base";
import { LeftHandSideExpressionedNode } from "../expression";
import { NodeWithTypeArguments } from "./TypeNode";

const createBase = <T extends typeof NodeWithTypeArguments>(ctor: T) => ChildOrderableNode(LeftHandSideExpressionedNode(ctor));
export const ExpressionWithTypeArgumentsBase = createBase(NodeWithTypeArguments);
export class ExpressionWithTypeArguments extends ExpressionWithTypeArgumentsBase<ts.ExpressionWithTypeArguments> {
}
