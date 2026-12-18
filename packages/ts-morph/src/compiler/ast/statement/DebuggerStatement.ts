import { ts } from "@ts-morph/common";
import { JSDocableNode } from "../base";
import { Statement } from "./Statement";

export const DebuggerStatementBase = JSDocableNode(Statement);
export class DebuggerStatement extends DebuggerStatementBase<ts.DebuggerStatement> {
}
