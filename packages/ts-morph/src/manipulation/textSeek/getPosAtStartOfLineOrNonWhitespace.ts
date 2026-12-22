import { CharCodes } from "../../utils";

export function getPosAtStartOfLineOrNonWhitespace(fullText: string, pos: number) {
  while (pos > 0) {
    pos--;

    const ch = fullText.charCodeAt(pos);
    if (ch === CharCodes.NEWLINE || (ch !== CharCodes.SPACE && ch !== CharCodes.TAB))
      return pos + 1;
  }

  return pos;
}
