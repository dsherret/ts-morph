import { SyntaxKind, ts } from "@ts-morph/common";
import { Node } from "../../compiler";
import { FormattingKind } from "../formatting";
import { hasPotentialTrailingComment } from "../helpers";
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
    const compilerSourceFile = parent._sourceFile.compilerNode;
    const compilerChildren = parent._getCompilerChildren();
    const childCount = compilerChildren.length;
    const newLineKind = parent._context.manipulationSettings.getNewLineKindAsString();
    const twoNewLines = newLineKind + newLineKind;
    const fullText = inputText;
    const isParentSourceFile = parent.compilerNode.parent?.kind === SyntaxKind.SourceFile;
    const lowerIndex = Math.min(newIndex, oldIndex);
    const upperIndex = Math.max(newIndex, oldIndex);
    const lowerBoundary = getBoundary(lowerIndex);
    const upperEndBoundary = getBoundary(upperIndex + 1);
    const oldStartBoundary = oldIndex === lowerIndex ? lowerBoundary : getBoundary(oldIndex);
    const oldEndBoundary = oldIndex === upperIndex ? upperEndBoundary : getBoundary(oldIndex + 1);
    const movingNodeStart = getPosAtNextNonBlankLine(fullText, oldStartBoundary);
    const movingNodeText = fullText.substring(movingNodeStart, oldEndBoundary);

    let finalText = "";
    fillPrefixText();
    fillTextForIndex(lowerIndex);
    fillMiddleText();
    fillTextForIndex(upperIndex);
    fillSuffixText();
    return finalText;

    // a declaration's pos can include preceding standalone comments and trailing comments on the previous line
    function getBoundary(index: number) {
      const basePos = index === 0 ? parent.getPos() : compilerChildren[index - 1].end;
      if ((index === 0 && isParentSourceFile) || !hasPotentialTrailingComment(fullText, basePos))
        return basePos;

      const trailingComments = ts.getTrailingCommentRanges(fullText, basePos);
      if (trailingComments == null || trailingComments.length === 0)
        return basePos;

      // exclude comments already owned by the next child (ex. JSDoc on the same line after a standalone comment)
      const nextChild = compilerChildren[index];
      const maxPos = nextChild != null ? nextChild.getStart(compilerSourceFile, true) : undefined;
      let end = basePos;
      for (let i = 0; i < trailingComments.length; i++) {
        const comment = trailingComments[i];
        if (maxPos != null && comment.end > maxPos)
          break;
        end = comment.end;
      }
      return end;
    }

    function getReorderedChild(index: number) {
      if (index < 0 || index >= childCount)
        return undefined;
      return parent._getNodeFromCompilerNode(compilerChildren[getReorderedIndex(index, oldIndex, newIndex)]);
    }

    function fillPrefixText() {
      finalText += fullText.substring(0, lowerBoundary);

      if (lowerIndex === 0 && !isParentSourceFile)
        finalText += newLineKind;
    }

    function fillMiddleText() {
      let startPos: number;
      let endPos: number;
      if (lowerIndex === oldIndex) {
        startPos = getPosAtNextNonBlankLine(fullText, oldEndBoundary);
        endPos = upperEndBoundary;
      } else {
        startPos = getPosAtNextNonBlankLine(fullText, lowerBoundary);
        endPos = oldStartBoundary;
      }
      finalText += fullText.substring(startPos, endPos);
    }

    function fillSuffixText() {
      if (childCount - 1 === upperIndex && !isParentSourceFile)
        finalText += newLineKind;
      finalText += fullText.substring(getPosAtNextNonBlankLine(fullText, upperEndBoundary));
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
      if (oldIndex === 0 || oldIndex === childCount - 1)
        return;

      fillSpacingCommon(getReorderedChild(oldIndex - 1), getReorderedChild(oldIndex));
    }

    function fillSpacingBeforeInsertion() {
      if (newIndex === 0)
        return;

      fillSpacingCommon(getReorderedChild(newIndex - 1), getReorderedChild(newIndex));
    }

    function fillSpacingAfterInsertion() {
      fillSpacingCommon(getReorderedChild(newIndex), getReorderedChild(newIndex + 1));
    }

    function fillSpacingCommon(previousSibling: Node | undefined, nextSibling: Node | undefined) {
      const spacing = getSpacingBetweenNodes({
        parent,
        getSiblingFormatting,
        newLineKind,
        previousSibling,
        nextSibling,
      });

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

function getReorderedIndex(index: number, oldIndex: number, newIndex: number) {
  if (index === newIndex)
    return oldIndex;
  if (oldIndex < newIndex)
    return index >= oldIndex && index < newIndex ? index + 1 : index;
  if (oldIndex > newIndex)
    return index > newIndex && index <= oldIndex ? index - 1 : index;
  return index;
}
