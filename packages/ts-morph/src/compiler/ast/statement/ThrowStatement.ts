import { ts } from "@ts-morph/common";
import { JSDocableNode } from "../base";
import { ExpressionedNode } from "../expression";
import { Statement } from "./Statement";

export const ThrowStatementBase = ExpressionedNode(JSDocableNode(Statement));
export class ThrowStatement extends ThrowStatementBase<ts.ThrowStatement> {
}
