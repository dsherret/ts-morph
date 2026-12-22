import { errors, StringUtils, SyntaxKind, ts } from "@ts-morph/common";
import { insertIntoParentTextRange, removeChildren } from "../../../manipulation";
import { ImportAttributeStructure, OptionalKind } from "../../../structures";
import { CharCodes } from "../../../utils";
import { EntityName } from "../aliases";
import { Node } from "../common";
import { isWhitespaceInRange } from "../general/helpers/whitespaceHelpers";
import { getWriterWithQueuedChildIndentationIfNeeded } from "../general/helpers/writerHelpers";
import { NodeWithTypeArguments, TypeNode } from "./TypeNode";

export class ImportTypeNode extends NodeWithTypeArguments<ts.ImportTypeNode> {
  /**
   * Gets if this import type has a `typeof` modifier.
   */
  isTypeOf(): boolean {
    return Boolean(this.compilerNode.isTypeOf);
  }

  /**
   * Sets if this import type has a `typeof` modifier.
   * @param value - True to add `typeof`, false to remove it.
   */
  setIsTypeOf(value: boolean) {
    if (this.isTypeOf() === value)
      return this;

    if (value) {
      const importKeyword = this.getFirstChildByKindOrThrow(SyntaxKind.ImportKeyword);
      insertIntoParentTextRange({
        insertPos: importKeyword.getStart(),
        parent: this,
        newText: "typeof ",
      });
    } else {
      const typeOfKeyword = this.getFirstChildByKindOrThrow(SyntaxKind.TypeOfKeyword);
      removeChildren({
        children: [typeOfKeyword],
        customRemovalPos: typeOfKeyword.getStart(),
        removeFollowingSpaces: true,
        removeFollowingNewLines: true,
      });
    }

    return this;
  }

  /**
   * Sets the argument text.
   * @param text - Text of the argument.
   */
  setArgument(text: string) {
    const arg = this.getArgument();
    if (Node.isLiteralTypeNode(arg)) {
      const literal = arg.getLiteral();
      if (Node.isStringLiteral(literal)) {
        literal.setLiteralValue(text);
        return this;
      }
    }

    arg.replaceWithText(writer => writer.quote(text), getWriterWithQueuedChildIndentationIfNeeded(this, text));
    return this;
  }

  /**
   * Gets the argument passed into the import type.
   */
  getArgument(): TypeNode {
    return this._getNodeFromCompilerNode(this.compilerNode.argument);
  }

  /**
   * Sets the qualifier text.
   * @param text - Text.
   */
  setQualifier(text: string) {
    const qualifier = this.getQualifier();

    if (qualifier != null)
      qualifier.replaceWithText(text, getWriterWithQueuedChildIndentationIfNeeded(this, text));
    else {
      const paren = this.getFirstChildByKindOrThrow(SyntaxKind.CloseParenToken);
      insertIntoParentTextRange({
        insertPos: paren.getEnd(),
        parent: this,
        newText: !text.includes("\n") ? `.${text}` : this._getWriterWithQueuedIndentation().write(".").write(text).toString(),
      });
    }

    return this;
  }

  /**
   * Removes the qualifier of the import type.
   */
  removeQualifier() {
    const qualifier = this.getQualifier();
    if (qualifier == null)
      return this;

    const dotToken = qualifier.getPreviousSiblingIfKindOrThrow(SyntaxKind.DotToken);
    const closeParen = dotToken.getPreviousSiblingOrThrow();
    removeChildren({
      children: [dotToken, qualifier],
      customRemovalPos: getQualifierRemovalPos(closeParen, dotToken, this.compilerNode.typeArguments != null),
    });

    return this;
  }

  /**
   * Gets the qualifier of the import type if it exists or throws
   */
  getQualifierOrThrow(message?: string | (() => string)): EntityName {
    return errors.throwIfNullOrUndefined(this.getQualifier(), message ?? (() => `Expected to find a qualifier for the import type: ${this.getText()}`), this);
  }

  /**
   * Gets the qualifier of the import type if it exists or returns undefined.
   */
  getQualifier(): EntityName | undefined {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.qualifier);
  }

  /**
   * Sets the import attributes.
   * @param elements - Import attribute structures to set, or undefined to remove the attributes.
   */
  setAttributes(elements: ReadonlyArray<OptionalKind<ImportAttributeStructure>> | undefined) {
    if (elements == null)
      return this.removeAttributes();

    const attributes = this.getAttributes();
    if (attributes != null && attributes.getWidth() > 0)
      attributes.setElements(elements);
    else {
      const printer = this._context.structurePrinterFactory.forImportAttribute();
      const writer = this._getWriterWithQueuedIndentation();
      writer.write(", ");
      printer.printImportTypeAttributes(writer, elements);
      const newText = writer.toString();

      if (attributes != null) {
        const argument = this.getArgument();
        const closeParen = this.getFirstChildByKind(SyntaxKind.CloseParenToken);
        const children = this.getChildren();
        const startIndex = children.indexOf(argument) + 1;
        const endIndex = closeParen != null ? children.indexOf(closeParen) : children.length;
        const childrenToReplace = children.slice(startIndex, endIndex);
        const insertPos = getRemovalPosBeforeToken(argument, childrenToReplace[0]);
        let replaceEnd = childrenToReplace[childrenToReplace.length - 1].getEnd();
        if (closeParen != null && isHorizontalWhitespace(this._sourceFile.getFullText(), replaceEnd, closeParen.getStart()))
          replaceEnd = closeParen.getStart();
        insertIntoParentTextRange({
          insertPos,
          parent: this,
          newText,
          replacing: {
            textLength: replaceEnd - insertPos,
          },
          customMappings: newParentNode => {
            const newAttributes = (newParentNode as ts.ImportTypeNode).attributes;
            if (newAttributes == null)
              return [];
            attributes.forgetDescendants();
            return [{ currentNode: attributes, newNode: newAttributes }];
          },
        });
      } else {
        insertIntoParentTextRange({
          insertPos: this.getArgument().getEnd(),
          parent: this,
          newText,
        });
      }
    }

    return this;
  }

  /**
   * Removes the import attributes.
   */
  removeAttributes() {
    const attributes = this.getAttributes();
    if (attributes == null)
      return this;

    const argument = this.getArgument();
    const closeParen = this.getFirstChildByKindOrThrow(SyntaxKind.CloseParenToken);
    const children = this.getChildren();
    const startIndex = children.indexOf(argument) + 1;
    const endIndex = children.indexOf(closeParen);
    const childrenToRemove = children.slice(startIndex, endIndex);
    const customRemovalPos = getRemovalPosBeforeToken(argument, childrenToRemove[0]);
    const lastRemovedEnd = childrenToRemove[childrenToRemove.length - 1].getEnd();
    const customRemovalEnd = getAttributesRemovalEnd(this._sourceFile.getFullText(), customRemovalPos, lastRemovedEnd, closeParen.getStart());

    removeChildren({
      children: childrenToRemove,
      customRemovalPos,
      customRemovalEnd,
    });

    return this;
  }

  /** Gets the import attributes container if it exists. */
  getAttributes() {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.attributes);
  }

  /** Gets the import attributes container if it exists or throws. */
  getAttributesOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(
      this._getNodeFromCompilerNodeIfExists(this.compilerNode.attributes),
      message ?? "Could not find import type assertion container.",
      this,
    );
  }
}

function getQualifierRemovalPos(closeParen: Node, dotToken: Node, hasTypeArguments: boolean): number {
  if (!hasTypeArguments)
    return getRemovalPosBeforeToken(closeParen, dotToken);

  const fullText = dotToken._sourceFile.getFullText();
  const prevEnd = closeParen.getEnd();
  const tokenStart = dotToken.getStart();
  let pos = tokenStart;
  while (pos > prevEnd && StringUtils.isWhitespaceCharCode(fullText.charCodeAt(pos - 1)))
    pos--;

  if (pos === prevEnd)
    return prevEnd;

  // a line break between `)` and `<TypeArguments>` is a syntax error, so drop comments that cannot stay on the same line
  if (hasLineTerminator(fullText, prevEnd, pos))
    return prevEnd;

  const trailingComments = ts.getTrailingCommentRanges(fullText, prevEnd);
  if (trailingComments?.some(range => range.kind === SyntaxKind.SingleLineCommentTrivia))
    return prevEnd;

  return pos;
}

function getRemovalPosBeforeToken(previousNode: Node, token: Node): number {
  const fullText = token._sourceFile.getFullText();
  const prevEnd = previousNode.getEnd();
  const tokenStart = token.getStart();
  // remove all whitespace when there are no comments between the nodes; otherwise keep comments and newlines intact
  if (isWhitespaceInRange(fullText, prevEnd, tokenStart))
    return prevEnd;

  let pos = tokenStart;
  while (pos > prevEnd && isHorizontalSpaceCharCode(fullText.charCodeAt(pos - 1)))
    pos--;
  return pos;
}

function getAttributesRemovalEnd(fullText: string, removalPos: number, lastRemovedEnd: number, closeParenStart: number): number {
  if (removalPos === 0 || !isLineBreakCharCode(fullText.charCodeAt(removalPos - 1)))
    return lastRemovedEnd;

  let pos = lastRemovedEnd;
  while (pos < closeParenStart && isHorizontalSpaceCharCode(fullText.charCodeAt(pos)))
    pos++;

  if (pos >= closeParenStart)
    return lastRemovedEnd;

  const charCode = fullText.charCodeAt(pos);
  if (charCode === CharCodes.CARRIAGE_RETURN) {
    if (pos + 1 < closeParenStart && fullText.charCodeAt(pos + 1) === CharCodes.NEWLINE)
      return pos + 2;
    return pos + 1;
  }
  if (isLineBreakCharCode(charCode))
    return pos + 1;

  return lastRemovedEnd;
}

function isHorizontalWhitespace(text: string, start: number, end: number): boolean {
  if (start >= end)
    return false;
  for (let i = start; i < end; i++) {
    if (!isHorizontalSpaceCharCode(text.charCodeAt(i)))
      return false;
  }
  return true;
}

function isHorizontalSpaceCharCode(charCode: number): boolean {
  return charCode === CharCodes.SPACE || charCode === CharCodes.TAB;
}

function isLineBreakCharCode(charCode: number): boolean {
  return charCode === CharCodes.NEWLINE
    || charCode === CharCodes.CARRIAGE_RETURN
    || charCode === 0x2028
    || charCode === 0x2029;
}

function hasLineTerminator(text: string, start: number, end: number): boolean {
  for (let i = start; i < end; i++) {
    if (isLineBreakCharCode(text.charCodeAt(i)))
      return true;
  }
  return false;
}
