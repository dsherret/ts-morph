import { ts } from "@ts-morph/common";
import { JSDocableNode } from "../base";
import { ExpressionableNode } from "../expression";
import { Statement } from "./Statement";

export const ReturnStatementBase = ExpressionableNode(JSDocableNode(Statement));
export class ReturnStatement extends ReturnStatementBase<ts.ReturnStatement> {
}
