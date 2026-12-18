import { ts } from "@ts-morph/common";
import { JSDocableNode } from "../base";
import { Statement } from "./Statement";

export const EmptyStatementBase = JSDocableNode(Statement);
export class EmptyStatement extends EmptyStatementBase<ts.EmptyStatement> {
}
