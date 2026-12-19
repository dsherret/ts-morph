import { ts } from "@ts-morph/common";
import { Node } from "../common";

/**
 * JS doc text node.
 */
export class JSDocText extends Node<ts.JSDocText> {
  /**
   * Gets the text of the JS doc text node.
   */
  getCommentText() {
    return this.compilerNode.text;
  }
}
