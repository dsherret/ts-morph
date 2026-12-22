import { errors, StringUtils, SyntaxKind, ts } from "@ts-morph/common";
import { getPreviousMatchingPos, insertIntoParentTextRange, removeChildren } from "../../../manipulation";
import { WriterFunction } from "../../../types";
import { CharCodes, getTextFromStringOrWriter } from "../../../utils";
import { Node } from "../common";
import { TypeNode } from "./TypeNode";
import { TypeParameterDeclaration } from "./TypeParameterDeclaration";

export class MappedTypeNode extends TypeNode<ts.MappedTypeNode> {
  /**
   * Gets the mapped type node's name type node if any.
   */
  getNameTypeNode(): TypeNode | undefined {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.nameType);
  }

  /** Gets the mapped type node's name type node or throws if it doesn't exist. */
  getNameTypeNodeOrThrow(message?: string | (() => string)): TypeNode {
    return errors.throwIfNullOrUndefined(this.getNameTypeNode(), message ?? "Type did not exist.", this);
  }

  /**
   * Sets the mapped type node's `as` name type clause.
   * @param textOrWriterFunction - Text or writer function to set as the name type. Removes the name type if empty or whitespace.
   */
  setNameTypeNode(textOrWriterFunction: string | WriterFunction): this {
    const text = getTextFromStringOrWriter(this._getWriterWithQueuedChildIndentation(), textOrWriterFunction);
    if (StringUtils.isNullOrWhitespace(text))
      return this.removeNameTypeNode();

    const nameTypeNode = this.getNameTypeNode();
    if (nameTypeNode != null) {
      if (nameTypeNode.getText() === text)
        return this;

      insertIntoParentTextRange({
        parent: this,
        insertPos: nameTypeNode.getStart(),
        newText: text,
        replacing: {
          textLength: nameTypeNode.getWidth(),
        },
      });
      return this;
    }

    insertIntoParentTextRange({
      parent: this,
      insertPos: this.getTypeParameter().getEnd(),
      newText: ` as ${text}`,
    });
    return this;
  }

  /**
   * Removes the mapped type node's `as` name type clause.
   */
  removeNameTypeNode(): this {
    const nameTypeNode = this.getNameTypeNode();
    if (nameTypeNode == null)
      return this;

    const asKeyword = nameTypeNode.getPreviousSiblingIfKindOrThrow(SyntaxKind.AsKeyword);
    removeChildren({
      children: [asKeyword, nameTypeNode],
      customRemovalPos: getStartBeforeHorizontalSpaces(this._sourceFile.getFullText(), asKeyword.getStart()),
    });
    return this;
  }

  /** Gets the mapped type's readonly token. */
  getReadonlyToken() {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.readonlyToken);
  }

  /** Gets the mapped type's readonly token or throws if not exist. */
  getReadonlyTokenOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getReadonlyToken(), message ?? "Readonly token did not exist.", this);
  }

  /**
   * Sets the mapped type's readonly modifier (`readonly`, `+readonly`, `-readonly`, or removes it when `false`).
   * @param value - `true` for `readonly`, `"+"` for `+readonly`, `"-"` for `-readonly`, or `false` to remove.
   */
  setReadonlyToken(value: boolean | "+" | "-"): this {
    if (value === false)
      return this.removeReadonlyToken();

    const readonlyToken = this.getReadonlyToken();
    const expectedKind = value === true
      ? SyntaxKind.ReadonlyKeyword
      : value === "+"
      ? SyntaxKind.PlusToken
      : SyntaxKind.MinusToken;
    if (readonlyToken?.getKind() === expectedKind)
      return this;

    const tokenText = value === true ? "readonly" : `${value}readonly`;
    if (readonlyToken == null) {
      const openBracket = this.getFirstChildByKindOrThrow(SyntaxKind.OpenBracketToken);
      insertIntoParentTextRange({
        parent: this,
        insertPos: openBracket.getStart(),
        newText: `${tokenText} `,
      });
      return this;
    }

    const tokens = getReadonlyTokens(this);
    const start = tokens[0].getStart();
    const end = tokens[tokens.length - 1].getEnd();
    insertIntoParentTextRange({
      parent: this,
      insertPos: start,
      newText: tokenText,
      replacing: {
        textLength: end - start,
      },
    });
    return this;
  }

  /**
   * Removes the mapped type's readonly modifier (`readonly`, `+readonly`, or `-readonly`).
   */
  removeReadonlyToken(): this {
    const tokens = getReadonlyTokens(this);
    if (tokens.length === 0)
      return this;

    removeChildren({
      children: tokens,
      customRemovalPos: tokens[0].getStart(),
      removeFollowingSpaces: true,
    });
    return this;
  }

  /** Gets the mapped type's question token. */
  getQuestionToken() {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.questionToken);
  }

  /** Gets the mapped type's question token or throws if not exist. */
  getQuestionTokenOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getQuestionToken(), message ?? "Question token did not exist.", this);
  }

  /**
   * Sets the mapped type's question modifier (`?`, `+?`, `-?`, or removes it when `false`).
   * @param value - `true` for `?`, `"+"` for `+?`, `"-"` for `-?`, or `false` to remove.
   */
  setQuestionToken(value: boolean | "+" | "-"): this {
    if (value === false)
      return this.removeQuestionToken();

    const questionToken = this.getQuestionToken();
    const expectedKind = value === true
      ? SyntaxKind.QuestionToken
      : value === "+"
      ? SyntaxKind.PlusToken
      : SyntaxKind.MinusToken;
    if (questionToken?.getKind() === expectedKind)
      return this;

    const tokenText = value === true ? "?" : `${value}?`;
    if (questionToken == null) {
      const closeBracket = this.getFirstChildByKindOrThrow(SyntaxKind.CloseBracketToken);
      insertIntoParentTextRange({
        parent: this,
        insertPos: closeBracket.getEnd(),
        newText: tokenText,
      });
      return this;
    }

    const tokens = getQuestionTokens(this);
    const start = tokens[0].getStart();
    const end = tokens[tokens.length - 1].getEnd();
    insertIntoParentTextRange({
      parent: this,
      insertPos: start,
      newText: tokenText,
      replacing: {
        textLength: end - start,
      },
    });
    return this;
  }

  /**
   * Removes the mapped type's question modifier (`?`, `+?`, or `-?`).
   */
  removeQuestionToken(): this {
    const tokens = getQuestionTokens(this);
    if (tokens.length === 0)
      return this;

    removeChildren({
      children: tokens,
      customRemovalPos: tokens[0].getStart(),
    });
    return this;
  }

  /**
   * Gets the mapped type node's type parameter.
   */
  getTypeParameter(): TypeParameterDeclaration {
    return this._getNodeFromCompilerNode(this.compilerNode.typeParameter);
  }

  /** Gets the mapped type node's type node if it exists or returns undefined when not. */
  getTypeNode(): TypeNode | undefined {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.type);
  }

  /** Gets the mapped type node's type node if it exists or throws when undefined. */
  getTypeNodeOrThrow(message?: string | (() => string)): TypeNode {
    return errors.throwIfNullOrUndefined(this.getTypeNode(), message ?? "Type did not exist, but was expected to exist.", this);
  }

  /**
   * Sets the mapped type node's value type.
   * @param textOrWriterFunction - Text or writer function to set the type with. Removes the type if empty or whitespace.
   */
  setType(textOrWriterFunction: string | WriterFunction): this {
    const text = getTextFromStringOrWriter(this._getWriterWithQueuedChildIndentation(), textOrWriterFunction);
    if (StringUtils.isNullOrWhitespace(text))
      return this.removeType();

    const typeNode = this.getTypeNode();
    if (typeNode != null) {
      if (typeNode.getText() === text)
        return this;

      insertIntoParentTextRange({
        parent: this,
        insertPos: typeNode.getStart(),
        newText: text,
        replacing: {
          textLength: typeNode.getWidth(),
        },
      });
      return this;
    }

    const questionTokens = getQuestionTokens(this);
    const insertAfterNode = questionTokens.length > 0
      ? questionTokens[questionTokens.length - 1]
      : this.getFirstChildByKindOrThrow(SyntaxKind.CloseBracketToken);
    insertIntoParentTextRange({
      parent: this,
      insertPos: insertAfterNode.getEnd(),
      newText: `: ${text}`,
    });
    return this;
  }

  /**
   * Removes the mapped type node's value type.
   */
  removeType(): this {
    const typeNode = this.getTypeNode();
    if (typeNode == null)
      return this;

    const colonToken = typeNode.getPreviousSiblingIfKindOrThrow(SyntaxKind.ColonToken);
    removeChildren({
      children: [colonToken, typeNode],
      customRemovalPos: getStartBeforeHorizontalSpaces(this._sourceFile.getFullText(), colonToken.getStart()),
    });
    return this;
  }
}

function getReadonlyTokens(node: MappedTypeNode): Node[] {
  const readonlyToken = node.getReadonlyToken();
  if (readonlyToken == null)
    return [];
  if (readonlyToken.getKind() === SyntaxKind.ReadonlyKeyword)
    return [readonlyToken];
  return [readonlyToken, readonlyToken.getNextSiblingIfKindOrThrow(SyntaxKind.ReadonlyKeyword)];
}

function getQuestionTokens(node: MappedTypeNode): Node[] {
  const questionToken = node.getQuestionToken();
  if (questionToken == null)
    return [];
  if (questionToken.getKind() === SyntaxKind.QuestionToken)
    return [questionToken];
  return [questionToken, questionToken.getNextSiblingIfKindOrThrow(SyntaxKind.QuestionToken)];
}

function getStartBeforeHorizontalSpaces(fullText: string, pos: number) {
  return getPreviousMatchingPos(fullText, pos, charCode => charCode !== CharCodes.SPACE && charCode !== CharCodes.TAB);
}
