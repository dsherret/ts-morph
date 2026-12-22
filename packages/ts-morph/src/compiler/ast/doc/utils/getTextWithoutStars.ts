import { StringUtils } from "@ts-morph/common";
import { CharCodes } from "../../../../utils";
import { isWhitespaceCharCode } from "../../general/helpers/whitespaceHelpers";

const SLASH_CHAR_CODE = 47;

export function getTextWithoutStars(inputText: string, startPos = 0, endPos = inputText.length) {
  let start = startPos;
  let end = endPos;

  // strip leading `/**` followed by non-newline whitespace and an optional `\n`
  if (
    end - start >= 3
    && inputText.charCodeAt(start) === SLASH_CHAR_CODE
    && inputText.charCodeAt(start + 1) === CharCodes.ASTERISK
    && inputText.charCodeAt(start + 2) === CharCodes.ASTERISK
  ) {
    start += 3;
    while (start < end && isNonNewlineWhitespace(inputText.charCodeAt(start)))
      start++;
    if (start < end && inputText.charCodeAt(start) === CharCodes.NEWLINE)
      start++;
  }

  // strip trailing optional `\r?\n`, non-newline whitespace, and `*/`
  if (
    end - start >= 2
    && inputText.charCodeAt(end - 2) === CharCodes.ASTERISK
    && inputText.charCodeAt(end - 1) === SLASH_CHAR_CODE
  ) {
    let candidateEnd = end - 2;
    while (candidateEnd > start && isNonNewlineWhitespace(inputText.charCodeAt(candidateEnd - 1)))
      candidateEnd--;
    if (candidateEnd > start && inputText.charCodeAt(candidateEnd - 1) === CharCodes.NEWLINE) {
      candidateEnd--;
      if (candidateEnd > start && inputText.charCodeAt(candidateEnd - 1) === CharCodes.CARRIAGE_RETURN)
        candidateEnd--;
    }
    end = candidateEnd;
  }

  const firstNewLine = inputText.indexOf("\n", start);
  if (firstNewLine === -1 || firstNewLine >= end) {
    const starPos = getStarPosIfFirstNonWhitespaceChar(inputText, start, end);
    if (starPos === -1)
      return start === 0 && end === inputText.length ? inputText : inputText.substring(start, end);
    const subStart = starPos + 1 < end && inputText.charCodeAt(starPos + 1) === CharCodes.SPACE ? starPos + 2 : starPos + 1;
    return inputText.substring(subStart, end);
  }

  let result = "";
  let lineStart = start;
  let isFirstLine = true;
  while (true) {
    const nlPos = inputText.indexOf("\n", lineStart);
    const isLastLine = nlPos === -1 || nlPos >= end;
    const lineEnd = isLastLine ? end : nlPos;

    if (!isFirstLine)
      result += "\n";
    isFirstLine = false;

    const starPos = getStarPosIfFirstNonWhitespaceChar(inputText, lineStart, lineEnd);
    const subStart = starPos === -1
      ? lineStart
      : (starPos + 1 < lineEnd && inputText.charCodeAt(starPos + 1) === CharCodes.SPACE ? starPos + 2 : starPos + 1);
    if (subStart < lineEnd)
      result += inputText.substring(subStart, lineEnd);

    if (isLastLine)
      break;
    lineStart = nlPos + 1;
  }

  return result;
}

function isNonNewlineWhitespace(charCode: number) {
  return charCode !== CharCodes.NEWLINE && isWhitespaceCharCode(charCode);
}

function getStarPosIfFirstNonWhitespaceChar(text: string, start: number, end: number) {
  for (let i = start; i < end; i++) {
    const charCode = text.charCodeAt(i);
    if (charCode === CharCodes.ASTERISK)
      return i;
    else if (!StringUtils.isWhitespaceCharCode(charCode))
      break;
  }

  return -1;
}
