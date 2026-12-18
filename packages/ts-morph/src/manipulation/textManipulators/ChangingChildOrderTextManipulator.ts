import { ts } from "@ts-morph/common";
import { Node } from "../../compiler";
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
    const isParentSourceFile = Node.isSourceFile(parent.getParentOrThrow());
    const movingNodeStart = getPosAtNextNonBlankLine(fullText, getBoundary(oldIndex));
    const movingNodeText = fullText.substring(movingNodeStart, getBoundary(oldIndex + 1));
    const lowerIndex = Math.min(newIndex, oldIndex);
    const upperIndex = Math.max(newIndex, oldIndex);
    const childrenInNewOrder = getChildrenInNewOrder();

    let finalText = "";
    fillPrefixText();
    fillTextForIndex(lowerIndex);
    fillMiddleText();
    fillTextForIndex(upperIndex);
    fillSuffixText();
    return finalText;

    // a declaration's pos can include preceding standalone comments and trailing comments on the previous line
    function getBoundary(index: number) {
      const basePos = index === 0 ? parent.getPos() : children[index - 1].getEnd();
      if (index === 0 && isParentSourceFile)
        return basePos;

      const trailingComments = ts.getTrailingCommentRanges(fullText, basePos);
      if (trailingComments == null || trailingComments.length === 0)
        return basePos;

      // exclude comments already owned by the next child (ex. JSDoc on the same line after a standalone comment)
      const maxPos = children[index]?.getStart(true);
      let end = basePos;
      for (const comment of trailingComments) {
        if (maxPos != null && comment.end > maxPos)
          break;
        end = comment.end;
      }
      return end;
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
