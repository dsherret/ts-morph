import { ts } from "@ts-morph/common";
import { JSDocableNode, TextInsertableNode } from "../base";
import { Statement } from "./Statement";
import { StatementedNode } from "./StatementedNode";

const createBase = <T extends typeof Statement>(ctor: T) => JSDocableNode(TextInsertableNode(StatementedNode(ctor)));
export const BlockBase = createBase(Statement);
export class Block extends BlockBase<ts.Block> {
}
