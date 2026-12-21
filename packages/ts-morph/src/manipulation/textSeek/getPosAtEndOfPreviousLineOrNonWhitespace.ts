import { CharCodes } from "../../utils";

export function getPosAtEndOfPreviousLineOrNonWhitespace(fullText: string, pos: number) {
  while (pos > 0) {
    pos--;

    const ch = fullText.charCodeAt(pos);
    if (ch === CharCodes.NEWLINE) {
      if (pos > 0 && fullText.charCodeAt(pos - 1) === CharCodes.CARRIAGE_RETURN)
        return pos - 1;
      return pos;
    } else if (ch !== CharCodes.SPACE && ch !== CharCodes.TAB) {
      return pos + 1;
    }
  }

  return pos;
}
