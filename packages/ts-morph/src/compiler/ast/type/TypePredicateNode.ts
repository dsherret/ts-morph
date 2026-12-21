import { errors, SyntaxKind, ts } from "@ts-morph/common";
import { endsWithSingleLineComment, getNextMatchingPos, getPreviousMatchingPos, insertIntoParentTextRange, removeChildren } from "../../../manipulation";
import { WriterFunction } from "../../../types";
import { CharCodes } from "../../../utils";
import { getTextWithQueuedIndentation } from "../general/helpers/writerHelpers";
import { getLineIndentation, hasLineBreak, hasNonWhitespaceOnSameLineAfter, replaceTypeNodeChild } from "./helpers/typeNodeHelpers";
import { TypeNode } from "./TypeNode";

/**
 * A type predicate node which says the specified parameter name is a specific type if the function returns true.
 *
 * Examples:
 * * `param is string` in `declare function isString(param: unknown): param is string;`.
 * * `asserts condition` in `declare function assert(condition: any): asserts condition;`.
 */
export class TypePredicateNode extends TypeNode<ts.TypePredicateNode> {
  /**
   * Gets the parameter name node
   */
  getParameterNameNode() {
    return this._getNodeFromCompilerNode(this.compilerNode.parameterName);
  }

  /**
   * Sets the parameter name (an identifier or `"this"`).
   * @param name - Parameter name to set.
   */
  setParameterName(name: string): this {
    errors.throwIfWhitespaceOrNotString(name, "name");
    name = name.trim();
    const paramName = this.getParameterNameNode();
    if (paramName.getText() === name)
      return this;

    insertIntoParentTextRange({
      parent: this,
      insertPos: paramName.getStart(),
      newText: name,
      replacing: {
        textLength: paramName.getWidth(),
      },
    });
    return this;
  }

  /**
   * Gets if the type predicate has an `asserts` modifier (ex. `asserts condition`).
   */
  hasAssertsModifier() {
    return this.compilerNode.assertsModifier != null;
  }

  /**
   * Gets the asserts modifier if it exists.
   */
  getAssertsModifier() {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.assertsModifier);
  }

  /**
   * Gets the asserts modifier if it exists or throws otherwise.
   */
  getAssertsModifierOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getAssertsModifier(), message ?? "Expected to find an asserts modifier.", this);
  }

  /**
   * Sets whether the type predicate has an `asserts` modifier.
   * @param value - True to add `asserts`, false to remove it.
   */
  setHasAssertsModifier(value: boolean): this {
    if (this.hasAssertsModifier() === value)
      return this;

    if (value) {
      const paramName = this.getParameterNameNode();
      insertIntoParentTextRange({
        parent: this,
        insertPos: paramName.getStart(),
        newText: "asserts ",
      });
    } else {
      const typeNode = this.getTypeNode();
      if (typeNode == null)
        throw new errors.InvalidOperationError("Cannot remove the asserts modifier when no type node exists.", this);

      const assertsModifier = this.getAssertsModifierOrThrow();
      const paramName = this.getParameterNameNode();
      const isKeyword = typeNode.getPreviousSiblingIfKindOrThrow(SyntaxKind.IsKeyword);
      const fullText = this._sourceFile.getFullText();
      const betweenParamAndIs = fullText.slice(paramName.getEnd(), isKeyword.getStart());

      // non-asserts type predicates forbid a line break before `is`
      if (hasLineBreak(betweenParamAndIs)) {
        if (betweenParamAndIs.trim().length > 0) {
          throw new errors.InvalidOperationError(
            "Cannot remove the asserts modifier when a comment with a line break separates the parameter name from 'is'.",
            this,
          );
        }

        const afterAsserts = getNextMatchingPos(
          fullText,
          assertsModifier.getEnd(),
          charCode => charCode !== CharCodes.SPACE && charCode !== CharCodes.TAB,
        );
        const start = assertsModifier.getStart();
        const keptParamSegment = fullText.slice(afterAsserts, paramName.getEnd());
        insertIntoParentTextRange({
          parent: this,
          insertPos: start,
          newText: `${keptParamSegment} `,
          replacing: {
            textLength: isKeyword.getStart() - start,
          },
          customMappings: newParentNode => {
            const newParamName = (newParentNode as ts.TypePredicateNode).parameterName;
            return [{ currentNode: paramName, newNode: newParamName }];
          },
        });
      } else {
        removeChildren({
          children: [assertsModifier],
          customRemovalPos: assertsModifier.getStart(),
          removeFollowingSpaces: true,
        });
      }
    }

    return this;
  }

  /**
   * Gets the type name if it exists or returns undefined when it asserts a condition.
   */
  getTypeNode(): TypeNode | undefined {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.type);
  }

  /**
   * Gets the type name if it exists or throws when it asserts a condition.
   */
  getTypeNodeOrThrow(message?: string | (() => string)): TypeNode {
    return errors.throwIfNullOrUndefined(this.getTypeNode(), message ?? "Expected to find a type node.", this);
  }

  /**
   * Sets the type of the type predicate, adding `is <type>` if the predicate currently only asserts a condition.
   * @param textOrWriterFunction - Text or writer function to set the type with.
   */
  setType(textOrWriterFunction: string | WriterFunction): this {
    const typeNode = this.getTypeNode();
    if (typeNode != null) {
      replaceTypeNodeChild({
        parent: this,
        child: typeNode,
        textOrWriterFunction,
        precedence: "none",
      });
      return this;
    }

    let text = getTextWithQueuedIndentation(this, textOrWriterFunction);
    errors.throwIfWhitespaceOrNotString(text, "textOrWriterFunction");

    const paramName = this.getParameterNameNode();
    const insertPos = paramName.getEnd();
    const fullText = this._sourceFile.getFullText();
    if (endsWithSingleLineComment(text) && hasNonWhitespaceOnSameLineAfter(fullText, insertPos))
      text += this._context.manipulationSettings.getNewLineKindAsString() + getLineIndentation(this);

    insertIntoParentTextRange({
      parent: this,
      insertPos,
      newText: ` is ${text}`,
    });
    return this;
  }

  /**
   * Removes the `is <type>` clause from an `asserts` type predicate.
   */
  removeType(): this {
    const typeNode = this.getTypeNode();
    if (typeNode == null)
      return this;

    if (!this.hasAssertsModifier())
      throw new errors.InvalidOperationError("Cannot remove the type of a type predicate without an asserts modifier.", this);

    const isKeyword = typeNode.getPreviousSiblingIfKindOrThrow(SyntaxKind.IsKeyword);
    removeChildren({
      children: [isKeyword, typeNode],
      customRemovalPos: getStartBeforeHorizontalSpaces(this._sourceFile.getFullText(), isKeyword.getStart()),
    });
    return this;
  }
}

function getStartBeforeHorizontalSpaces(fullText: string, pos: number) {
  return getPreviousMatchingPos(fullText, pos, charCode => charCode !== CharCodes.SPACE && charCode !== CharCodes.TAB);
}
