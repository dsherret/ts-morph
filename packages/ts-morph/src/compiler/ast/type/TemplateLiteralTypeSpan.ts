import { errors, ts } from "@ts-morph/common";
import { WriterFunction } from "../../../types";
import { getTextFromStringOrWriter } from "../../../utils";
import { TemplateMiddle, TemplateTail } from "../literal";
import { TypeNode } from "./TypeNode";

export class TemplateLiteralTypeSpan extends TypeNode<ts.TemplateLiteralTypeSpan> {
  /**
   * Gets the type node of the template literal type span.
   */
  getTypeNode(): TypeNode {
    return this._getNodeFromCompilerNode(this.compilerNode.type);
  }

  /**
   * Sets the type of the template literal type span.
   * @param textOrWriterFunction - Text or writer function to set the type with.
   */
  setType(textOrWriterFunction: string | WriterFunction) {
    const typeNode = this.getTypeNode();
    const text = getTextFromStringOrWriter(typeNode._getWriterWithQueuedIndentation(), textOrWriterFunction);
    errors.throwIfWhitespaceOrNotString(text, "textOrWriterFunction");
    if (typeNode.getText() === text)
      return this;

    typeNode.replaceWithText(text, this._getWriter());
    return this;
  }

  /**
   * Gets the template literal.
   */
  getLiteral(): TemplateMiddle | TemplateTail {
    return this._getNodeFromCompilerNode(this.compilerNode.literal);
  }
}
