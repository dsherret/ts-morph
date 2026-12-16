import { SyntaxKind } from "@ts-morph/common";
import { CommentRange, Node } from "../../compiler";
import { FormattingKind } from "../formatting";
import { getPosAtNextNonBlankLine } from "../textSeek";
import { getSpacingBetweenNodes } from "./getSpacingBetweenNodes";
import { TextManipulator } from "./TextManipulator";

export interface ChangingChildOrderTextManipulatorOptions<TParentNode extends Node> {
  parent: TParentNode;
  oldIndex: number;
  newIndex: number;
  getSiblingFormatting: (parent: TParentNode, sibling: Node) => FormattingKind;
}

export class ChangingChildOrderTextManipulator<TParentNode extends Node> implements TextManipulator {
  readonly #opts: ChangingChildOrderTextManipulatorOptions<TParentNode>;

  constructor(opts: ChangingChildOrderTextManipulatorOptions<TParentNode>) {
    this.#opts = opts;
  }

  getNewText(inputText: string) {
    const { parent, oldIndex, newIndex, getSiblingFormatting } = this.#opts;
    const children = parent.getChildren();
    const newLineKind = parent._context.manipulationSettings.getNewLineKindAsString();
    const movingNode = children[oldIndex];
    const fullText = parent._sourceFile.getFullText();
    const movingNodeStart = getPosAtNextNonBlankLine(fullText, getBoundary(oldIndex));
    const movingNodeText = fullText.substring(movingNodeStart, getBoundary(oldIndex + 1));
    const lowerIndex = Math.min(newIndex, oldIndex);
    const upperIndex = Math.max(newIndex, oldIndex);
    const childrenInNewOrder = getChildrenInNewOrder();
    const isParentSourceFile = Node.isSourceFile(parent.getParentOrThrow());

    let finalText = "";
    fillPrefixText();
    fillTextForIndex(lowerIndex);
    fillMiddleText();
    fillTextForIndex(upperIndex);
    fillSuffixText();
    return finalText;

    // A declaration's pos can include standalone comment nodes and the previous sibling's trailing comment.
    function getBoundary(index: number) {
      if (index === 0)
        return parent.getPos();
      const previous = children[index - 1];
      const trailing = previous.getTrailingCommentRanges().at(-1);
      if (trailing == null || isCommentDirective(trailing))
        return previous.getEnd();
      return trailing.getEnd();
    }

    function isCommentDirective(comment: CommentRange) {
      if (comment.getKind() === SyntaxKind.SingleLineCommentTrivia)
        return /^\/\/\/?\s*@ts-(?:expect-error|ignore)/.test(comment.getText());

      // TypeScript only scans the last line of a block comment for a directive.
      const end = comment.getEnd();
      const { character } = parent._sourceFile.compilerNode.getLineAndCharacterOfPosition(end);
      const lastLine = fullText.slice(Math.max(comment.getPos(), end - character), end).trimStart();
      return /^[/*]*\s*@ts-(?:expect-error|ignore)/.test(lastLine);
    }

    function getChildrenInNewOrder() {
      const result = [...children];
      result.splice(oldIndex, 1);
      result.splice(newIndex, 0, movingNode);
      return result;
    }

    function fillPrefixText() {
      finalText += fullText.substring(0, getBoundary(lowerIndex));

      if (lowerIndex === 0 && !isParentSourceFile)
        finalText += newLineKind;
    }

    function fillMiddleText() {
      let startPos: number;
      let endPos: number;
      if (lowerIndex === oldIndex) {
        startPos = getPosAtNextNonBlankLine(fullText, getBoundary(lowerIndex + 1));
        endPos = getBoundary(upperIndex + 1);
      } else {
        startPos = getPosAtNextNonBlankLine(fullText, getBoundary(lowerIndex));
        endPos = getBoundary(upperIndex);
      }
      finalText += fullText.substring(startPos, endPos);
    }

    function fillSuffixText() {
      if (children.length - 1 === upperIndex && !isParentSourceFile)
        finalText += newLineKind;
      finalText += fullText.substring(getPosAtNextNonBlankLine(fullText, getBoundary(upperIndex + 1)));
    }

    function fillTextForIndex(index: number) {
      if (index === oldIndex)
        fillSpacingForRemoval();
      else {
        fillSpacingBeforeInsertion();
        finalText += movingNodeText;
        fillSpacingAfterInsertion();
      }
    }

    function fillSpacingForRemoval() {
      if (oldIndex === 0 || oldIndex === children.length - 1)
        return;

      fillSpacingCommon({
        previousSibling: childrenInNewOrder[oldIndex - 1],
        nextSibling: childrenInNewOrder[oldIndex],
      });
    }

    function fillSpacingBeforeInsertion() {
      if (newIndex === 0)
        return;

      fillSpacingCommon({
        previousSibling: childrenInNewOrder[newIndex - 1],
        nextSibling: childrenInNewOrder[newIndex],
      });
    }

    function fillSpacingAfterInsertion() {
      fillSpacingCommon({
        previousSibling: childrenInNewOrder[newIndex],
        nextSibling: childrenInNewOrder[newIndex + 1],
      });
    }

    function fillSpacingCommon(spacingOpts: { previousSibling: Node; nextSibling: Node }) {
      const spacing = getSpacingBetweenNodes({
        parent,
        getSiblingFormatting,
        newLineKind,
        previousSibling: spacingOpts.previousSibling,
        nextSibling: spacingOpts.nextSibling,
      });

      const twoNewLines = newLineKind + newLineKind;
      if (spacing === twoNewLines) {
        if (finalText.endsWith(twoNewLines))
          return;
        else if (finalText.endsWith(newLineKind))
          finalText += newLineKind;
        else
          finalText += twoNewLines;
      } else if (spacing === newLineKind) {
        if (finalText.endsWith(newLineKind))
          return;
        else
          finalText += newLineKind;
      } else if (spacing === " ") {
        if (finalText.endsWith(" "))
          return;
        else
          finalText += " ";
      } else {
        finalText += spacing;
      }
    }
  }

  getTextForError(newText: string) {
    return newText;
  }
}
