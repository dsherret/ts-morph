import { SourceFile } from "../compiler";
import { CharCodes } from "../utils";

export function isBlankLineAtPos(sourceFile: SourceFile, pos: number) {
  return isBlankLineAtPosInText(sourceFile.compilerNode.text, pos);
}

export function isBlankLineAtPosInText(fullText: string, pos: number) {
  const len = fullText.length;
  let foundBlankLine = false;

  for (let i = pos; i < len; i++) {
    const ch = fullText.charCodeAt(i);

    if (ch === CharCodes.SPACE || ch === CharCodes.TAB)
      continue;
    if (ch === CharCodes.NEWLINE || (ch === CharCodes.CARRIAGE_RETURN && fullText.charCodeAt(i + 1) === CharCodes.NEWLINE)) {
      if (foundBlankLine)
        return true;
      foundBlankLine = true;

      if (ch === CharCodes.CARRIAGE_RETURN)
        i++;
      continue;
    }

    return false;
  }

  return false;
}

export function isNewLineAtPos(fullText: string, pos: number) {
  const ch = fullText.charCodeAt(pos);
  return ch === CharCodes.NEWLINE || (ch === CharCodes.CARRIAGE_RETURN && fullText.charCodeAt(pos + 1) === CharCodes.NEWLINE);
}

export function hasNewLineInRange(fullText: string, range: [number, number]) {
  const idx = fullText.indexOf("\n", range[0]);
  return idx !== -1 && idx < range[1];
}
