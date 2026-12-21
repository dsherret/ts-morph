import { errors, nameof, SyntaxKind, ts } from "@ts-morph/common";
import { insertIntoParentTextRange, removeChildren, removeJsxElement, replaceJsxElementTagName } from "../../../manipulation";
import { JsxChildStructure, JsxElementSpecificStructure, JsxElementStructure, StructureKind } from "../../../structures";
import { WriterFunction } from "../../../types";
import { CharCodes } from "../../../utils";
import { JsxChild } from "../aliases";
import { getBodyTextWithoutLeadingIndentation } from "../base/helpers";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { PrimaryExpression } from "../expression";
import { compilerNodeTextEquals, getCompilerNodeText } from "../name/helpers/compilerNodeNameHelpers";
import {
  addJsxChild,
  addJsxChildren,
  getJsxChildren,
  insertJsxChild,
  insertJsxChildren,
  removeJsxChild,
  setJsxBodyFromStructure,
  setJsxBodyText,
  setJsxBodyTextInline,
} from "./helpers/jsxChildHelpers";
import { JsxClosingElement } from "./JsxClosingElement";
import type { JsxFragment } from "./JsxFragment";
import { JsxOpeningElement } from "./JsxOpeningElement";
import type { JsxSelfClosingElement } from "./JsxSelfClosingElement";

export const JsxElementBase = PrimaryExpression;
export class JsxElement extends JsxElementBase<ts.JsxElement> {
  /**
   * Gets the tag name of the JSX element.
   */
  getTagName(): string {
    return getCompilerNodeText(this.compilerNode.openingElement.tagName, this._sourceFile.compilerNode);
  }

  /**
   * Sets the tag name on both the opening and closing elements.
   * @param name - New tag name.
   */
  setTagName(name: string): this {
    errors.throwIfWhitespaceOrNotString(name, "name");
    const sourceFile = this._sourceFile.compilerNode;
    if (
      compilerNodeTextEquals(this.compilerNode.openingElement.tagName, name, sourceFile)
      && compilerNodeTextEquals(this.compilerNode.closingElement.tagName, name, sourceFile)
    ) {
      return this;
    }
    replaceJsxElementTagName(this, name);
    return this;
  }

  /**
   * Gets the children of the JSX element.
   * @param options - Options for getting the children.
   */
  getJsxChildren(options?: { includeTriviaWhiteSpaces?: boolean }): JsxChild[] {
    return getJsxChildren(this, options);
  }

  /**
   * Adds a JSX child at the end of the element.
   * @param child - Child text, writer function, or structure to add.
   * @param options - Formatting options.
   * @throws InvalidOperationError when the input does not produce a non-trivia JSX child.
   */
  addJsxChild(child: JsxChildStructure, options?: { useNewLines?: boolean }): JsxChild {
    return addJsxChild(this, child, options);
  }

  /**
   * Adds JSX children at the end of the element.
   * @param children - Child texts, writer functions, or structures to add.
   * @param options - Formatting options.
   */
  addJsxChildren(children: ReadonlyArray<JsxChildStructure>, options?: { useNewLines?: boolean }): JsxChild[] {
    return addJsxChildren(this, children, options);
  }

  /**
   * Inserts a JSX child at the specified index among non-trivia-whitespace children.
   * @param index - Zero-based index among non-trivia-whitespace children (`getJsxChildren({ includeTriviaWhiteSpaces: false })`).
   * @param child - Child text, writer function, or structure to insert.
   * @param options - Formatting options.
   * @throws InvalidOperationError when the input does not produce a non-trivia JSX child.
   */
  insertJsxChild(index: number, child: JsxChildStructure, options?: { useNewLines?: boolean }): JsxChild {
    return insertJsxChild(this, index, child, options);
  }

  /**
   * Inserts JSX children at the specified index among non-trivia-whitespace children.
   * @param index - Zero-based index among non-trivia-whitespace children (`getJsxChildren({ includeTriviaWhiteSpaces: false })`).
   * @param children - Child texts, writer functions, or structures to insert.
   * @param options - Formatting options.
   */
  insertJsxChildren(index: number, children: ReadonlyArray<JsxChildStructure>, options?: { useNewLines?: boolean }): JsxChild[] {
    return insertJsxChildren(this, index, children, options);
  }

  /**
   * Removes a JSX child at the specified index among non-trivia-whitespace children.
   * @param index - Zero-based index among non-trivia-whitespace children (`getJsxChildren({ includeTriviaWhiteSpaces: false })`).
   */
  removeJsxChild(index: number): this;
  /**
   * Removes the specified JSX child from this element.
   * @param child - Child node to remove.
   */
  removeJsxChild(child: JsxChild): this;
  removeJsxChild(childOrIndex: JsxChild | number): this {
    removeJsxChild(this, childOrIndex);
    return this;
  }

  /**
   * Gets the opening element.
   */
  getOpeningElement(): JsxOpeningElement {
    return this._getNodeFromCompilerNode(this.compilerNode.openingElement);
  }

  /**
   * Gets the closing element.
   */
  getClosingElement(): JsxClosingElement {
    return this._getNodeFromCompilerNode(this.compilerNode.closingElement);
  }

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
  setBodyText(textOrWriterFunction: string | WriterFunction) {
    setJsxBodyText(this, textOrWriterFunction);
    return this;
  }

  /**
   * Sets the body text without surrounding new lines.
   * @param textOrWriterFunction - Text to set as the body.
   */
  setBodyTextInline(textOrWriterFunction: string | WriterFunction) {
    setJsxBodyTextInline(this, textOrWriterFunction);
    return this;
  }

  /**
   * Converts this JSX element to a self-closing element, removing any children.
   *
   * Note: The current node will be forgotten.
   */
  toJsxSelfClosingElement(): JsxSelfClosingElement {
    const parent = this.getParentSyntaxList() || this.getParentOrThrow();
    const childIndex = this.getChildIndex();
    const openingElement = this.getOpeningElement();
    const greaterThanToken = openingElement.getLastToken();
    const textBeforeGt = this._sourceFile.getFullText().slice(openingElement.getStart(), greaterThanToken.getStart());
    const endsWithWhitespace = textBeforeGt.length > 0 && isJsxWhitespace(textBeforeGt.charCodeAt(textBeforeGt.length - 1));
    const newText = textBeforeGt + (endsWithWhitespace ? "/>" : " />");

    insertIntoParentTextRange({
      insertPos: this.getStart(),
      newText,
      parent,
      replacing: {
        textLength: this.getWidth(),
      },
    });

    return parent.getChildAtIndexIfKindOrThrow(childIndex, SyntaxKind.JsxSelfClosingElement);
  }

  /**
   * Converts this JSX element to a JSX fragment, preserving its children and removing its tag name, type arguments, and attributes.
   *
   * Note: The current node will be forgotten.
   */
  toJsxFragment(): JsxFragment {
    const parent = this.getParentSyntaxList() || this.getParentOrThrow();
    const childIndex = this.getChildIndex();
    const bodyText = this._sourceFile.getFullText().slice(this.getOpeningElement().getEnd(), this.getClosingElement().getStart());

    insertIntoParentTextRange({
      insertPos: this.getStart(),
      newText: `<>${bodyText}</>`,
      parent,
      replacing: {
        textLength: this.getWidth(),
      },
    });

    return parent.getChildAtIndexIfKindOrThrow(childIndex, SyntaxKind.JsxFragment);
  }

  /**
   * Removes this JSX element.
   * @throws InvalidOperationError when the parent does not allow removing this node.
   */
  remove() {
    removeJsxElement(this);
  }

  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   */
  set(structure: Partial<JsxElementStructure>) {
    callBaseSet(JsxElementBase.prototype, this, structure);

    if (structure.attributes != null) {
      const openingElement = this.getOpeningElement();
      const existingAttributes = openingElement.getAttributes();
      if (existingAttributes.length === 1)
        existingAttributes[0].remove();
      else if (existingAttributes.length > 1) {
        const firstStart = existingAttributes[0].getStart();
        const lastEnd = existingAttributes[existingAttributes.length - 1].getEnd();
        const slashIdx = this._sourceFile.compilerNode.text.indexOf("/", firstStart);
        if (slashIdx !== -1 && slashIdx < lastEnd) {
          for (const attr of existingAttributes)
            attr.remove();
        } else {
          removeChildren({
            children: existingAttributes,
            removePrecedingNewLines: true,
            removePrecedingSpaces: true,
          });
        }
      }
      openingElement.addAttributes(structure.attributes);
    }

    if (structure.typeArguments != null) {
      const openingElement = this.getOpeningElement();
      removeAllTypeArguments(openingElement);
      openingElement.addTypeArguments(structure.typeArguments);
    } else if (Object.prototype.hasOwnProperty.call(structure, nameof(structure, "typeArguments"))) {
      removeAllTypeArguments(this.getOpeningElement());
    }

    setJsxBodyFromStructure(this, structure);

    if (structure.name != null)
      this.setTagName(structure.name);

    return this;
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): JsxElementStructure {
    const compilerOpening = this.compilerNode.openingElement;
    const sourceFile = this._sourceFile.compilerNode;
    const compilerTypeArgs = compilerOpening.typeArguments;
    const structure = callBaseGetStructure<JsxElementSpecificStructure>(JsxElementBase.prototype, this, {
      kind: StructureKind.JsxElement,
      name: getCompilerNodeText(compilerOpening.tagName, sourceFile),
      typeArguments: compilerTypeArgs != null && compilerTypeArgs.length > 0
        ? compilerTypeArgs.map(t => getCompilerNodeText(t, sourceFile))
        : undefined,
      attributes: compilerOpening.attributes.properties.map(a => this._getNodeFromCompilerNode(a).getStructure()),
      children: undefined,
      bodyText: this.getBodyText(),
    });
    delete structure.children;
    return structure;
  }
}

function removeAllTypeArguments(openingElement: JsxOpeningElement) {
  const typeArgs = openingElement.compilerNode.typeArguments;
  if (typeArgs == null || typeArgs.length === 0)
    return;
  const childSyntaxList = openingElement._getNodeFromCompilerNode(typeArgs[0]).getParentSyntaxListOrThrow();
  removeChildren({
    children: [
      childSyntaxList.getPreviousSiblingIfKindOrThrow(SyntaxKind.LessThanToken),
      childSyntaxList,
      childSyntaxList.getNextSiblingIfKindOrThrow(SyntaxKind.GreaterThanToken),
    ],
  });
}

function isJsxWhitespace(charCode: number) {
  return charCode === CharCodes.SPACE
    || charCode === CharCodes.TAB
    || charCode === CharCodes.NEWLINE
    || charCode === CharCodes.CARRIAGE_RETURN;
}
