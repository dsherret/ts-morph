import { CharCodes } from "../../utils";

export function getPosAtNextNonBlankLine(text: string, pos: number) {
  const len = text.length;
  let newPos = pos;
  for (let i = pos; i < len; i++) {
    const ch = text.charCodeAt(i);
    if (ch === CharCodes.SPACE || ch === CharCodes.TAB)
      continue;
    if (ch === CharCodes.NEWLINE || (ch === CharCodes.CARRIAGE_RETURN && text.charCodeAt(i + 1) === CharCodes.NEWLINE)) {
      newPos = i + 1;
      if (ch === CharCodes.CARRIAGE_RETURN) {
        i++;
        newPos++;
      }
      continue;
    }

    return newPos;
  }

  return newPos;
}
