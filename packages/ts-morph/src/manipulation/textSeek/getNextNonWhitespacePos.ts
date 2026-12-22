import { StringUtils } from "@ts-morph/common";

export function getNextNonWhitespacePos(text: string, pos: number) {
  const len = text.length;
  while (pos < len && StringUtils.isWhitespaceCharCode(text.charCodeAt(pos)))
    pos++;
  return pos;
}

export function getPreviousNonWhitespacePos(text: string, pos: number) {
  while (pos > 0 && StringUtils.isWhitespaceCharCode(text.charCodeAt(pos - 1)))
    pos--;
  return pos;
}
