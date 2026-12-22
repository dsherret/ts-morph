import { CharCodes } from "../../utils";

export function getPosAtEndOfPreviousLine(fullText: string, pos: number) {
  while (pos > 0) {
    pos--;
    if (fullText.charCodeAt(pos) === CharCodes.NEWLINE) {
      if (pos > 0 && fullText.charCodeAt(pos - 1) === CharCodes.CARRIAGE_RETURN)
        return pos - 1;
      return pos;
    }
  }

  return pos;
}
