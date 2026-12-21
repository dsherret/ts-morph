import { nameof, SyntaxKind, ts } from "@ts-morph/common";
import { insertIntoParentTextRange, removeChildren, removeJsxElement } from "../../../manipulation";
import { JsxSelfClosingElementSpecificStructure, JsxSelfClosingElementStructure, StructureKind } from "../../../structures";
import { CharCodes } from "../../../utils";
import { TypeArgumentedNode } from "../base";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { PrimaryExpression } from "../expression";
import { getCompilerNodeText } from "../name/helpers/compilerNodeNameHelpers";
import { JsxAttributedNode, JsxTagNamedNode } from "./base";
import type { JsxElement } from "./JsxElement";

const createBase = <T extends typeof PrimaryExpression>(ctor: T) => TypeArgumentedNode(JsxAttributedNode(JsxTagNamedNode(ctor)));
export const JsxSelfClosingElementBase = createBase(PrimaryExpression);
export class JsxSelfClosingElement extends JsxSelfClosingElementBase<ts.JsxSelfClosingElement> {
  /**
   * Converts this self-closing JSX element to an element with separate opening and closing tags.
   *
   * Note: The current node will be forgotten.
   */
  toJsxElement(): JsxElement {
    const parent = this.getParentSyntaxList() || this.getParentOrThrow();
    const childIndex = this.getChildIndex();
    const fullText = this._sourceFile.getFullText();
    const greaterThanToken = this.getLastToken();
    const slashToken = greaterThanToken.getPreviousSiblingIfKindOrThrow(SyntaxKind.SlashToken);
    const textBeforeSlash = trimTrailingInlineSpaces(fullText.slice(this.getStart(), slashToken.getStart()));
    const textAfterSlash = fullText.slice(slashToken.getEnd(), greaterThanToken.getStart());
    const tagName = this.getTagName();
    const newText = `${textBeforeSlash}${textAfterSlash}></${tagName}>`;

    insertIntoParentTextRange({
      insertPos: this.getStart(),
      newText,
      parent,
      replacing: {
        textLength: this.getWidth(),
      },
    });

    return parent.getChildAtIndexIfKindOrThrow(childIndex, SyntaxKind.JsxElement);
  }

  /**
   * Removes this JSX self-closing element.
   * @throws InvalidOperationError when the parent does not allow removing this node.
   */
  remove() {
    removeJsxElement(this);
  }

  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   */
  set(structure: Partial<JsxSelfClosingElementStructure>) {
    callBaseSet(JsxSelfClosingElementBase.prototype, this, structure);

    if (structure.typeArguments != null) {
      removeAllTypeArguments(this);
      this.addTypeArguments(structure.typeArguments);
    } else if (Object.prototype.hasOwnProperty.call(structure, nameof(structure, "typeArguments"))) {
      removeAllTypeArguments(this);
    }

    return this;
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): JsxSelfClosingElementStructure {
    const compilerTypeArgs = this.compilerNode.typeArguments;
    const sourceFile = this._sourceFile.compilerNode;
    return callBaseGetStructure<JsxSelfClosingElementSpecificStructure>(JsxSelfClosingElementBase.prototype, this, {
      kind: StructureKind.JsxSelfClosingElement,
      typeArguments: compilerTypeArgs != null && compilerTypeArgs.length > 0
        ? compilerTypeArgs.map(t => getCompilerNodeText(t, sourceFile))
        : undefined,
    });
  }
}

function removeAllTypeArguments(node: JsxSelfClosingElement) {
  const typeArgs = node.compilerNode.typeArguments;
  if (typeArgs == null || typeArgs.length === 0)
    return;
  const childSyntaxList = node._getNodeFromCompilerNode(typeArgs[0]).getParentSyntaxListOrThrow();
  removeChildren({
    children: [
      childSyntaxList.getPreviousSiblingIfKindOrThrow(SyntaxKind.LessThanToken),
      childSyntaxList,
      childSyntaxList.getNextSiblingIfKindOrThrow(SyntaxKind.GreaterThanToken),
    ],
  });
}

function trimTrailingInlineSpaces(text: string): string {
  let end = text.length;
  while (end > 0 && (text.charCodeAt(end - 1) === CharCodes.SPACE || text.charCodeAt(end - 1) === CharCodes.TAB))
    end--;
  // preserve indentation when spaces sit at the start of a line
  if (end === 0 || text.charCodeAt(end - 1) === CharCodes.NEWLINE || text.charCodeAt(end - 1) === CharCodes.CARRIAGE_RETURN)
    return text;
  return text.slice(0, end);
}
