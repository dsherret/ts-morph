import { ts } from "@ts-morph/common";
import { WriterFunction } from "../../../types";
import { JSDocableNode, TextInsertableNode } from "../base";
import { getBodyTextWithoutLeadingIndentation, setBodyTextForNode } from "../base/helpers";
import { Statement } from "./Statement";
import { StatementedNode } from "./StatementedNode";

const createBase = <T extends typeof Statement>(ctor: T) => JSDocableNode(TextInsertableNode(StatementedNode(ctor)));
export const BlockBase = createBase(Statement);
export class Block extends BlockBase<ts.Block> {
  /**
   * Gets the body text without leading whitespace, leading indentation, or trailing whitespace.
   */
  getBodyText(): string {
    return getBodyTextWithoutLeadingIndentation(this);
  }

  /**
   * Sets the body text.
   * @param textOrWriterFunction - Text or writer function to set as the body.
   */
  setBodyText(textOrWriterFunction: string | WriterFunction): this {
    setBodyTextForNode(this, textOrWriterFunction);
    return this;
  }
}
