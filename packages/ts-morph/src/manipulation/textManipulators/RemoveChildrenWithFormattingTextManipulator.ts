import { ts } from "@ts-morph/common";
import { Node } from "../../compiler";
import { FormattingKind } from "../formatting";
import { findCompilerChildIndex } from "../helpers";
import { isBlankLineAtPosInText, isNewLineAtPos } from "../textChecks";
import { getPosAtEndOfPreviousLine, getPosAtNextNonBlankLine, getPosAtStartOfLineOrNonWhitespace, getPreviousNonWhitespacePos } from "../textSeek";
import { getSpacingBetweenNodes } from "./getSpacingBetweenNodes";
import { getTextForError } from "./getTextForError";
import { TextManipulator } from "./TextManipulator";

export interface RemoveChildrenWithFormattingTextManipulatorOptions<TNode extends Node> {
  children: Node[];
  getSiblingFormatting: (parent: TNode, sibling: Node) => FormattingKind;
  preserveBlankLines?: boolean;
  parentList?: Node;
  parentChildren?: readonly ts.Node[];
  firstIndex?: number;
}

export class RemoveChildrenWithFormattingTextManipulator<TNode extends Node> implements TextManipulator {
  readonly #opts: RemoveChildrenWithFormattingTextManipulatorOptions<TNode>;
  #removalPos: number | undefined;

  constructor(opts: RemoveChildrenWithFormattingTextManipulatorOptions<TNode>) {
    this.#opts = opts;
  }

  getNewText(inputText: string) {
    const { children, getSiblingFormatting, preserveBlankLines } = this.#opts;
    const firstChild = children[0];
    const lastChild = children[children.length - 1];
    const parent = firstChild.getParentOrThrow() as TNode;
    const sourceFile = parent._sourceFile;
    const fullText = inputText;
    const newLineKind = sourceFile._context.manipulationSettings.getNewLineKindAsString();
    const parentList = this.#opts.parentList ?? (firstChild.getParentSyntaxList() || parent);
    const parentChildren = this.#opts.parentChildren ?? parentList._getCompilerChildren();
    const firstIndex = this.#opts.firstIndex ?? findCompilerChildIndex(parentChildren, firstChild.compilerNode);
    const lastIndex = firstChild === lastChild ? firstIndex : findCompilerChildIndex(parentChildren, lastChild.compilerNode);
    const previousSibling = firstIndex > 0
      ? parentList._getNodeFromCompilerNode(parentChildren[firstIndex - 1])
      : firstIndex === -1
      ? firstChild.getPreviousSibling()
      : undefined;
    const nextSibling = lastIndex !== -1
      ? (lastIndex + 1 < parentChildren.length ? parentList._getNodeFromCompilerNode(parentChildren[lastIndex + 1]) : undefined)
      : lastChild.getNextSibling();

    const removalPos = getRemovalPos(fullText, parent, firstChild, previousSibling);
    this.#removalPos = removalPos;
    const nextSiblingFormatting = previousSibling != null && nextSibling != null ? getSiblingFormatting(parent, nextSibling) : undefined;
    const removalEnd = getRemovalEnd(fullText, parent, firstChild, lastChild, previousSibling, nextSibling, nextSiblingFormatting);

    let spacing = nextSiblingFormatting != null
      ? getSpacingFromFormattings(getSiblingFormatting(parent, previousSibling!), nextSiblingFormatting, newLineKind)
      : getSpacingBetweenNodes({
        parent,
        previousSibling,
        nextSibling,
        newLineKind,
        getSiblingFormatting,
      });
    if (
      spacing === newLineKind
      && shouldPreserveBlankLine(fullText, parent, children, previousSibling, nextSibling, removalPos, preserveBlankLines, getSiblingFormatting)
    ) {
      spacing = newLineKind + newLineKind;
    }

    return fullText.substring(0, removalPos) + spacing + fullText.substring(removalEnd);
  }

  getTextForError(newText: string) {
    return getTextForError(newText, this.#removalPos!);
  }
}

function getSpacingFromFormattings(previousSiblingFormatting: FormattingKind, nextSiblingFormatting: FormattingKind, newLineKind: string) {
  if (previousSiblingFormatting === FormattingKind.Blankline || nextSiblingFormatting === FormattingKind.Blankline)
    return newLineKind + newLineKind;
  if (previousSiblingFormatting === FormattingKind.Newline || nextSiblingFormatting === FormattingKind.Newline)
    return newLineKind;
  if (previousSiblingFormatting === FormattingKind.Space || nextSiblingFormatting === FormattingKind.Space)
    return " ";
  return "";
}

function shouldPreserveBlankLine<TNode extends Node>(
  fullText: string,
  parent: TNode,
  children: Node[],
  previousSibling: Node | undefined,
  nextSibling: Node | undefined,
  removalPos: number,
  preserveBlankLines: boolean | undefined,
  getSiblingFormatting: (parent: TNode, sibling: Node) => FormattingKind,
) {
  if (!preserveBlankLines || previousSibling == null || nextSibling == null)
    return false;
  // blank lines around a blankline-formatted node (e.g. a function body) belong to that node
  for (let i = 0; i < children.length; i++) {
    if (getSiblingFormatting(parent, children[i]) === FormattingKind.Blankline)
      return false;
  }

  if (isBlankLineAtPosInText(fullText, removalPos))
    return true;
  for (let i = 0; i < children.length; i++) {
    if (isBlankLineAtPosInText(fullText, children[i].getTrailingTriviaEnd()))
      return true;
  }
  return false;
}

function getRemovalPos(fullText: string, parent: Node, firstChild: Node, previousSibling: Node | undefined) {
  if (previousSibling != null) {
    const trailingEnd = previousSibling.getTrailingTriviaEnd();
    return isNewLineAtPos(fullText, trailingEnd) ? trailingEnd : previousSibling.getEnd();
  }

  const firstPos = getPreviousNonWhitespacePos(fullText, firstChild.getPos());
  if (parent.getPos() === firstPos)
    return firstChild.getNonWhitespaceStart(); // do not shift the parent

  return firstChild.isFirstNodeOnLine() ? firstPos : firstChild.getNonWhitespaceStart();
}

function getRemovalEnd(
  fullText: string,
  parent: Node,
  firstChild: Node,
  lastChild: Node,
  previousSibling: Node | undefined,
  nextSibling: Node | undefined,
  nextSiblingFormatting: FormattingKind | undefined,
) {
  if (previousSibling != null && nextSibling != null) {
    if (nextSiblingFormatting === FormattingKind.Blankline || nextSiblingFormatting === FormattingKind.Newline)
      return getPosAtStartOfLineOrNonWhitespace(fullText, nextSibling.getNonWhitespaceStart());

    return nextSibling.getNonWhitespaceStart();
  }

  if (parent.getEnd() === lastChild.getEnd())
    return lastChild.getEnd(); // do not shift the parent

  const triviaEnd = lastChild.getTrailingTriviaEnd();
  if (isNewLineAtPos(fullText, triviaEnd)) {
    if (previousSibling == null && firstChild.getPos() === 0)
      return getPosAtNextNonBlankLine(fullText, triviaEnd);
    return getPosAtEndOfPreviousLine(fullText, getPosAtNextNonBlankLine(fullText, triviaEnd));
  }

  if (previousSibling == null)
    return triviaEnd;
  else
    return lastChild.getEnd();
}
