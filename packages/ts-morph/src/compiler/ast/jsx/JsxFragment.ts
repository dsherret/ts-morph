import { ts } from "@ts-morph/common";
import { removeJsxElement } from "../../../manipulation";
import { JsxChildStructure, JsxFragmentSpecificStructure, JsxFragmentStructure, StructureKind } from "../../../structures";
import { WriterFunction } from "../../../types";
import { JsxChild } from "../aliases";
import { getBodyTextWithoutLeadingIndentation } from "../base/helpers";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { PrimaryExpression } from "../expression";
import {
  addJsxChild,
  addJsxChildren,
  getJsxChildren,
  insertJsxChild,
  insertJsxChildren,
  setJsxBodyFromStructure,
  setJsxBodyText,
  setJsxBodyTextInline,
} from "./helpers/jsxChildHelpers";
import { JsxClosingFragment } from "./JsxClosingFragment";
import { JsxOpeningFragment } from "./JsxOpeningFragment";

export const JsxFragmentBase = PrimaryExpression;
export class JsxFragment extends JsxFragmentBase<ts.JsxFragment> {
  /**
   * Gets the children of the JSX fragment.
   * @param options - Options for getting the children.
   */
  getJsxChildren(options?: { includeTriviaWhiteSpaces?: boolean }): JsxChild[] {
    return getJsxChildren(this, options);
  }

  /**
   * Adds a JSX child at the end of the fragment.
   * @param child - Child text, writer function, or structure to add.
   * @param options - Formatting options.
   * @throws InvalidOperationError when the input does not produce a non-trivia JSX child.
   */
  addJsxChild(child: JsxChildStructure, options?: { useNewLines?: boolean }): JsxChild {
    return addJsxChild(this, child, options);
  }

  /**
   * Adds JSX children at the end of the fragment.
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
   * Gets the opening fragment.
   */
  getOpeningFragment(): JsxOpeningFragment {
    return this._getNodeFromCompilerNode(this.compilerNode.openingFragment);
  }

  /**
   * Gets the closing fragment.
   */
  getClosingFragment(): JsxClosingFragment {
    return this._getNodeFromCompilerNode(this.compilerNode.closingFragment);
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
   * @param textOrWriterFunction - Text or writer function to set as the body.
   */
  setBodyTextInline(textOrWriterFunction: string | WriterFunction) {
    setJsxBodyTextInline(this, textOrWriterFunction);
    return this;
  }

  /**
   * Removes this JSX fragment.
   * @throws InvalidOperationError when the parent does not allow removing this node.
   */
  remove() {
    removeJsxElement(this);
  }

  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   */
  set(structure: Partial<JsxFragmentStructure>) {
    callBaseSet(JsxFragmentBase.prototype, this, structure);
    setJsxBodyFromStructure(this, structure);
    return this;
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): JsxFragmentStructure {
    const structure = callBaseGetStructure<JsxFragmentSpecificStructure>(JsxFragmentBase.prototype, this, {
      kind: StructureKind.JsxFragment,
      children: undefined,
      bodyText: getBodyTextWithoutLeadingIndentation(this),
    });
    delete structure.children;
    return structure;
  }
}
