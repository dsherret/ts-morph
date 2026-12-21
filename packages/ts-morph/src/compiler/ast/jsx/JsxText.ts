import { errors, ts } from "@ts-morph/common";
import { insertIntoParentTextRange, removeJsxText } from "../../../manipulation";
import { LiteralLikeNode } from "../base";
import { Node } from "../common";
import { getJsxTextReplaceRange } from "./helpers/jsxChildHelpers";

const INVALID_JSX_TEXT_CHARS_REGEX = /[<>{}]/;

export const JsxTextBase = LiteralLikeNode(Node);
export class JsxText extends JsxTextBase<ts.JsxText> {
  /**
   * Gets if the JSX text contains only white spaces.
   */
  containsOnlyTriviaWhiteSpaces() {
    // this is necessary for typescript < 3.4
    const oldCompilerNode = this.compilerNode as { containsOnlyWhiteSpaces?: boolean };
    if (typeof oldCompilerNode.containsOnlyWhiteSpaces === "boolean")
      return oldCompilerNode.containsOnlyWhiteSpaces;

    return this.compilerNode.containsOnlyTriviaWhiteSpaces;
  }

  /**
   * Sets the literal value of the JSX text while preserving surrounding newline indentation trivia.
   * @param value - Value to set. When empty, removes this JSX text node (forgetting it).
   * @throws ArgumentError when the value contains unescaped '<', '>', '{', or '}' characters.
   */
  setLiteralValue(value: string): this {
    if (INVALID_JSX_TEXT_CHARS_REGEX.test(value))
      throw new errors.ArgumentError("value", "JSX text cannot contain unescaped '<', '>', '{', or '}'.");

    const fullText = this._sourceFile.getFullText();
    const pos = this.getPos();
    const end = this.getEnd();
    const [replaceStart, replaceEnd] = getJsxTextReplaceRange(this, fullText);

    if (value.length === 0) {
      if (replaceStart > pos || replaceEnd < end) {
        this.remove();
        return this;
      }

      insertIntoParentTextRange({
        parent: this.getParentSyntaxListOrThrow(),
        insertPos: pos,
        newText: "",
        replacing: {
          textLength: end - pos,
          nodes: [this],
        },
      });
      return this;
    }

    if (replaceEnd - replaceStart === value.length && fullText.startsWith(value, replaceStart))
      return this;

    insertIntoParentTextRange({
      parent: this.getParentSyntaxListOrThrow(),
      insertPos: replaceStart,
      newText: value,
      replacing: {
        textLength: replaceEnd - replaceStart,
      },
    });
    return this;
  }

  /**
   * Removes this JSX text node.
   * @throws InvalidOperationError when the parent does not allow removing this node.
   */
  remove() {
    removeJsxText(this);
  }
}
