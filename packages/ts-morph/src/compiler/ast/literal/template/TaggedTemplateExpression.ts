import { ts } from "@ts-morph/common";
import { insertIntoParentTextRange, StraightReplacementNodeHandler } from "../../../../manipulation";
import { TemplateLiteral } from "../../aliases";
import { TypeArgumentedNode } from "../../base";
import { LeftHandSideExpression, MemberExpression } from "../../expression";
import { ExtendedParser } from "../../utils";

export const TaggedTemplateExpressionBase = TypeArgumentedNode(MemberExpression);
export class TaggedTemplateExpression extends TaggedTemplateExpressionBase<ts.TaggedTemplateExpression> {
  /**
   * Gets the tag.
   */
  getTag(): LeftHandSideExpression {
    return this._getNodeFromCompilerNode(this.compilerNode.tag);
  }

  /**
   * Gets the template literal.
   */
  getTemplate(): TemplateLiteral {
    return this._getNodeFromCompilerNode(this.compilerNode.template);
  }

  /**
   * Removes the tag from the tagged template.
   * @returns The new template expression.
   */
  removeTag(): TemplateLiteral {
    const parent = this.getParentSyntaxList() ?? this.getParentOrThrow();
    const astParent = this.getParentOrThrow();
    const index = this.getChildIndex();
    const template = this.getTemplate();
    const compilerFactory = this._context.compilerFactory;
    insertIntoParentTextRange({
      customMappings: (newParent, newSourceFile) => {
        const newTemplate = ExtendedParser.getCompilerChildren(newParent, newSourceFile)[index];
        new StraightReplacementNodeHandler(compilerFactory).handleNode(template, newTemplate, newSourceFile);
        // keep the AST parent's wrapped child count balanced before this node is forgotten and listeners fire
        astParent._wrappedChildCount++;
        compilerFactory.syncParentForgetPoint(parent, template);
        return [];
      },
      parent,
      insertPos: this.getStart(),
      newText: template.getText(),
      replacing: {
        textLength: this.getWidth(),
        nodes: [this],
      },
    });

    return template;
  }
}
