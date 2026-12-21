import { Node } from "../../compiler";
import { CharCodes } from "../../utils";
import { getNextMatchingPos, getPreviousMatchingPos } from "../textSeek";
import { getTextForError } from "./getTextForError";
import { TextManipulator } from "./TextManipulator";

export interface RemoveChildrenTextManipulatorOptions {
  children: Node[];
  removePrecedingSpaces?: boolean;
  removeFollowingSpaces?: boolean;
  removePrecedingNewLines?: boolean;
  removeFollowingNewLines?: boolean;
  customRemovalPos?: number;
  customRemovalEnd?: number;
  replaceTrivia?: string;
}

export class RemoveChildrenTextManipulator implements TextManipulator {
  readonly #opts: RemoveChildrenTextManipulatorOptions;
  #removalPos: number | undefined;

  constructor(opts: RemoveChildrenTextManipulatorOptions) {
    this.#opts = opts;
  }

  getNewText(inputText: string) {
    const opts = this.#opts;
    const {
      children,
      removePrecedingSpaces = false,
      removeFollowingSpaces = false,
      removePrecedingNewLines = false,
      removeFollowingNewLines = false,
      replaceTrivia = "",
    } = opts;
    const fullText = inputText;
    const removalPos = opts.customRemovalPos != null
      ? opts.customRemovalPos
      : getRemovalPos(fullText, children[0], removePrecedingSpaces, removePrecedingNewLines);
    this.#removalPos = removalPos;

    const removalEnd = opts.customRemovalEnd != null
      ? opts.customRemovalEnd
      : getRemovalEnd(fullText, children[children.length - 1], removeFollowingSpaces, removeFollowingNewLines);

    return fullText.substring(0, removalPos) + replaceTrivia + fullText.substring(removalEnd);
  }

  getTextForError(newText: string) {
    return getTextForError(newText, this.#removalPos!);
  }
}

function getRemovalPos(fullText: string, firstChild: Node, removeSpaces: boolean, removeNewLines: boolean) {
  const pos = firstChild.getNonWhitespaceStart();
  if (removeSpaces || removeNewLines)
    return getPreviousMatchingPos(fullText, pos, getCharRemovalPredicate(removeSpaces, removeNewLines));
  return pos;
}

function getRemovalEnd(fullText: string, lastChild: Node, removeSpaces: boolean, removeNewLines: boolean) {
  const end = lastChild.getEnd();
  if (removeSpaces || removeNewLines)
    return getNextMatchingPos(fullText, end, getCharRemovalPredicate(removeSpaces, removeNewLines));
  return end;
}

function getCharRemovalPredicate(removeSpaces: boolean, removeNewLines: boolean) {
  if (removeSpaces && removeNewLines)
    return isNotSpaceTabOrNewLine;
  return removeNewLines ? isNotNewLine : isNotSpaceOrTab;
}

function isNotSpaceOrTab(charCode: number) {
  return charCode !== CharCodes.SPACE && charCode !== CharCodes.TAB;
}

function isNotNewLine(charCode: number) {
  return charCode !== CharCodes.CARRIAGE_RETURN && charCode !== CharCodes.NEWLINE;
}

function isNotSpaceTabOrNewLine(charCode: number) {
  return charCode !== CharCodes.SPACE
    && charCode !== CharCodes.TAB
    && charCode !== CharCodes.CARRIAGE_RETURN
    && charCode !== CharCodes.NEWLINE;
}
