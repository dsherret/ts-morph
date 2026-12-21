import { ts } from "@ts-morph/common";
import { replaceNodeText } from "../../../manipulation";
import { TemplateHead } from "../literal";
import { TemplateLiteralTypeSpan } from "./TemplateLiteralTypeSpan";
import { TypeNode } from "./TypeNode";

export class TemplateLiteralTypeNode extends TypeNode<ts.TemplateLiteralTypeNode> {
  /**
   * Gets the template head.
   */
  getHead(): TemplateHead {
    return this._getNodeFromCompilerNode(this.compilerNode.head);
  }

  /**
   * Gets the template spans.
   */
  getTemplateSpans(): TemplateLiteralTypeSpan[] {
    return this.compilerNode.templateSpans.map(s => this._getNodeFromCompilerNode(s));
  }

  /**
   * Sets the literal value.
   *
   * Note: This could possibly replace the node if you remove all the tagged templates.
   * @param value - Value to set.
   * @returns The new node if the kind changed; the current node otherwise.
   */
  setLiteralValue(value: string) {
    const childIndex = this.getChildIndex();
    const parent = this.getParentSyntaxList() ?? this.getParentOrThrow();
    replaceNodeText({
      sourceFile: this._sourceFile,
      start: this.getStart() + 1,
      replacingLength: this.getWidth() - 2,
      newText: value,
    });

    return parent.getChildAtIndex(childIndex);
  }
}
