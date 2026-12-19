import { ts } from "@ts-morph/common";
import { JSDocableNode } from "../base";
import { ExpressionableNode } from "../expression";
import { Statement } from "./Statement";

const createBase = <T extends typeof Statement>(ctor: T) => ExpressionableNode(JSDocableNode(ctor));
export const ReturnStatementBase = createBase(Statement);
export class ReturnStatement extends ReturnStatementBase<ts.ReturnStatement> {
}
