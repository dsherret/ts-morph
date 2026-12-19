import { ts } from "@ts-morph/common";
import { JSDocableNode } from "../base";
import { ExpressionedNode } from "../expression";
import { Statement } from "./Statement";

const createBase = <T extends typeof Statement>(ctor: T) => ExpressionedNode(JSDocableNode(ctor));
export const ThrowStatementBase = createBase(Statement);
export class ThrowStatement extends ThrowStatementBase<ts.ThrowStatement> {
}
