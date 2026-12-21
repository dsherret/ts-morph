import { CharCodes } from "../../utils";

export function getPosAfterPreviousNonBlankLine(text: string, pos: number) {
  let newPos = pos;
  for (let i = pos - 1; i >= 0; i--) {
    const ch = text.charCodeAt(i);
    if (ch === CharCodes.SPACE || ch === CharCodes.TAB)
      continue;
    if (ch === CharCodes.NEWLINE) {
      newPos = i + 1;
      if (i > 0 && text.charCodeAt(i - 1) === CharCodes.CARRIAGE_RETURN)
        i--;
      continue;
    }

    return newPos;
  }

  return 0;
}
