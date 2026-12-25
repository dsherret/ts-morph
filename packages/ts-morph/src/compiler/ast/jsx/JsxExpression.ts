import { errors, StringUtils, SyntaxKind, ts } from "@ts-morph/common";
import { insertIntoParentTextRange, removeChildren, removeJsxExpression } from "../../../manipulation";
import { WriterFunction } from "../../../types";
import { CharCodes } from "../../../utils";
import { DotDotDotTokenableNode } from "../base";
import { Node } from "../common";
import { Expression, ExpressionableNode } from "../expression";
import { isWhitespaceInRange } from "../general/helpers/whitespaceHelpers";
import { getTextWithQueuedChildIndentation } from "../general/helpers/writerHelpers";

const createBase = <T extends typeof Expression>(ctor: T) => ExpressionableNode(DotDotDotTokenableNode(ctor));
export const JsxExpressionBase = createBase(Expression);
export class JsxExpression extends JsxExpressionBase<ts.JsxExpression> {
  /**
   * Gets if this JSX expression is a spread expression (e.g. `{...items}`).
   */
  isSpread(): boolean {
    return this.compilerNode.dotDotDotToken != null;
  }

  /**
   * Sets whether this JSX expression is a spread expression.
   * @param value - True to make this a spread expression, false to remove the spread operator.
   * @throws InvalidOperationError when setting to true and there is no expression or the parent is a JSX attribute.
   */
  setIsSpread(value: boolean): this {
    if (this.isSpread() === value)
      return this;

    if (value) {
      if (Node.isJsxAttribute(this.getParent()))
        throw new errors.InvalidOperationError("Cannot make a JSX attribute expression a spread expression.", this);

      const expression = this.getExpression();
      if (expression == null)
        throw new errors.InvalidOperationError("Cannot make a JSX expression a spread expression when it has no expression.", this);

      insertIntoParentTextRange({
        insertPos: expression.getStart(),
        parent: this,
        newText: "...",
      });
    } else {
      const dotDotDotToken = this.getDotDotDotTokenOrThrow();
      removeChildren({
        children: [dotDotDotToken],
        customRemovalPos: dotDotDotToken.getStart(),
        removeFollowingSpaces: true,
      });
    }

    return this;
  }

  /**
   * Sets the expression.
   * @param textOrWriterFunction - Text or writer function to set the expression with.
   */
  setExpression(textOrWriterFunction: string | WriterFunction): this {
    const text = getTextWithQueuedChildIndentation(this, textOrWriterFunction);
    if (StringUtils.isNullOrWhitespace(text)) {
      this.removeExpression();
      return this;
    }

    const expression = this.getExpression();
    if (expression != null) {
      if (!text.includes("\n"))
        expression.replaceWithText(text, this._getWriter());
      else
        expression.replaceWithText(text);
      return this;
    }

    const openBrace = this.getFirstChildByKindOrThrow(SyntaxKind.OpenBraceToken);
    const closeBrace = this.getLastChildByKindOrThrow(SyntaxKind.CloseBraceToken);
    const innerStart = openBrace.getEnd();
    const innerEnd = closeBrace.getStart();

    if (isWhitespaceInRange(this._sourceFile.getFullText(), innerStart, innerEnd)) {
      insertIntoParentTextRange({
        insertPos: innerStart,
        parent: this,
        newText: text,
        replacing: innerEnd > innerStart ? { textLength: innerEnd - innerStart } : undefined,
      });
    } else {
      insertIntoParentTextRange({
        insertPos: innerEnd,
        parent: this,
        newText: text,
      });
    }

    return this;
  }

  /**
   * Removes the expression, leaving empty braces while preserving any comments.
   */
  removeExpression(): this {
    const expression = this.getExpression();
    if (expression == null)
      return this;

    const dotDotDotToken = this.getDotDotDotToken();
    const children = dotDotDotToken != null ? [dotDotDotToken, expression] : [expression];
    const openBrace = this.getFirstChildByKindOrThrow(SyntaxKind.OpenBraceToken);
    const closeBrace = this.getLastChildByKindOrThrow(SyntaxKind.CloseBraceToken);
    const fullText = this._sourceFile.getFullText();

    const firstStart = children[0].getStart();
    const lastEnd = expression.getEnd();
    const hasLeadingComments = !isWhitespaceInRange(fullText, openBrace.getEnd(), firstStart);
    const hasTrailingComments = !isWhitespaceInRange(fullText, lastEnd, closeBrace.getStart());

    let customRemovalPos: number;
    let customRemovalEnd: number;
    if (!hasLeadingComments && !hasTrailingComments) {
      customRemovalPos = openBrace.getEnd();
      customRemovalEnd = closeBrace.getStart();
    } else if (hasLeadingComments && hasTrailingComments) {
      customRemovalPos = firstStart;
      customRemovalEnd = skipHorizontalSpacesForward(fullText, lastEnd, closeBrace.getStart());
    } else {
      customRemovalPos = skipHorizontalSpacesBackward(fullText, firstStart, openBrace.getEnd());
      customRemovalEnd = skipHorizontalSpacesForward(fullText, lastEnd, closeBrace.getStart());
    }

    removeChildren({
      children,
      customRemovalPos,
      customRemovalEnd,
    });

    return this;
  }

  /**
   * Removes this JSX expression.
   * @throws InvalidOperationError when the parent does not allow removing this node.
   */
  remove() {
    removeJsxExpression(this);
  }
}

function skipHorizontalSpacesBackward(fullText: string, pos: number, minPos: number) {
  while (pos > minPos && isHorizontalSpace(fullText.charCodeAt(pos - 1)))
    pos--;
  return pos;
}

function skipHorizontalSpacesForward(fullText: string, pos: number, maxPos: number) {
  while (pos < maxPos && isHorizontalSpace(fullText.charCodeAt(pos)))
    pos++;
  return pos;
}

function isHorizontalSpace(charCode: number) {
  return charCode === CharCodes.SPACE || charCode === CharCodes.TAB;
}
