import { errors } from "../errors";
import { CharCodes } from "./CharCodes";

export class StringUtils {
  private constructor() {
  }

  static isWhitespaceCharCode(charCode: number | undefined) {
    return charCode === CharCodes.SPACE
      || charCode === CharCodes.TAB
      || charCode === CharCodes.NEWLINE
      || charCode === CharCodes.CARRIAGE_RETURN
      || charCode === CharCodes.FORM_FEED
      || charCode === CharCodes.VERTICAL_TAB
      || charCode === 0x00A0
      || charCode === 0x2028
      || charCode === 0x2029;
  }

  static isSpaces(text: string) {
    if (text == null || text.length === 0)
      return false;

    for (let i = 0; i < text.length; i++) {
      if (text.charCodeAt(i) !== CharCodes.SPACE)
        return false;
    }

    return true;
  }

  static hasBom(text: string) {
    return text.charCodeAt(0) === 0xFEFF;
  }

  static stripBom(text: string) {
    if (StringUtils.hasBom(text))
      return text.slice(1);
    return text;
  }

  static stripQuotes(text: string) {
    if (StringUtils.isQuoted(text))
      return text.substring(1, text.length - 1);
    return text;
  }

  static isQuoted(text: string) {
    if (text.length === 0)
      return false;
    const first = text.charCodeAt(0);
    return (first === CharCodes.SINGLE_QUOTE || first === CharCodes.DOUBLE_QUOTE)
      && first === text.charCodeAt(text.length - 1);
  }

  static isNullOrWhitespace(str: string | undefined): str is undefined {
    return typeof str !== "string" || StringUtils.isWhitespace(str);
  }

  static isNullOrEmpty(str: string | undefined): str is undefined {
    return typeof str !== "string" || str.length === 0;
  }

  static isWhitespace(text: string | undefined) {
    if (text == null)
      return true; // might as well since text.length === 0 returns true

    for (let i = 0; i < text.length; i++) {
      if (!StringUtils.isWhitespaceCharCode(text.charCodeAt(i)))
        return false;
    }

    return true;
  }

  static startsWithNewLine(str: string | undefined) {
    if (str == null)
      return false;
    return str.charCodeAt(0) === CharCodes.NEWLINE || str.charCodeAt(0) === CharCodes.CARRIAGE_RETURN && str.charCodeAt(1) === CharCodes.NEWLINE;
  }

  static endsWithNewLine(str: string | undefined) {
    if (str == null)
      return false;
    return str.charCodeAt(str.length - 1) === CharCodes.NEWLINE;
  }

  static insertAtLastNonWhitespace(str: string, insertText: string) {
    let i = str.length;
    while (i > 0 && StringUtils.isWhitespaceCharCode(str.charCodeAt(i - 1)))
      i--;
    return str.substring(0, i) + insertText + str.substring(i);
  }

  static getLineNumberAtPos(str: string, pos: number) {
    // do not allocate a string in this method
    if (pos < 0 || pos > str.length)
      throw new errors.ArgumentOutOfRangeError("pos", pos, [0, str.length]);
    let count = 0;
    let index = str.indexOf("\n");
    while (index !== -1 && index < pos) {
      count++;
      index = str.indexOf("\n", index + 1);
    }

    return count + 1; // convert count to line number
  }

  static getLengthFromLineStartAtPos(str: string, pos: number) {
    if (pos < 0 || pos > str.length)
      throw new errors.ArgumentOutOfRangeError("pos", pos, [0, str.length]);
    return pos - StringUtils.getLineStartFromPos(str, pos);
  }

  static getLineStartFromPos(str: string, pos: number) {
    if (pos < 0 || pos > str.length)
      throw new errors.ArgumentOutOfRangeError("pos", pos, [0, str.length]);

    while (pos > 0) {
      const previousCharCode = str.charCodeAt(pos - 1);
      if (previousCharCode === CharCodes.NEWLINE || previousCharCode === CharCodes.CARRIAGE_RETURN)
        break;
      pos--;
    }

    return pos;
  }

  static getLineEndFromPos(str: string, pos: number) {
    if (pos < 0 || pos > str.length)
      throw new errors.ArgumentOutOfRangeError("pos", pos, [0, str.length]);

    while (pos < str.length) {
      const currentChar = str.charCodeAt(pos);
      if (currentChar === CharCodes.NEWLINE || currentChar === CharCodes.CARRIAGE_RETURN)
        break;
      pos++;
    }

    return pos;
  }

  static escapeForWithinString(str: string, quoteKind: "\"" | "'") {
    let quoteIdx = str.indexOf(quoteKind);
    let nlIdx = str.indexOf("\n");
    if (quoteIdx === -1 && nlIdx === -1)
      return str;

    let result = "";
    let lastIndex = 0;
    const escapedQuote = "\\" + quoteKind;

    while (quoteIdx !== -1 || nlIdx !== -1) {
      if (quoteIdx !== -1 && (nlIdx === -1 || quoteIdx < nlIdx)) {
        result += str.substring(lastIndex, quoteIdx) + escapedQuote;
        lastIndex = quoteIdx + 1;
        quoteIdx = str.indexOf(quoteKind, lastIndex);
      } else {
        if (nlIdx > lastIndex && str.charCodeAt(nlIdx - 1) === CharCodes.CARRIAGE_RETURN)
          result += str.substring(lastIndex, nlIdx - 1) + "\\\r\n";
        else
          result += str.substring(lastIndex, nlIdx) + "\\\n";
        lastIndex = nlIdx + 1;
        nlIdx = str.indexOf("\n", lastIndex);
      }
    }

    return lastIndex < str.length ? result + str.substring(lastIndex) : result;
  }

  /**
   * Escapes all the occurrences of the char in the string.
   */
  static escapeChar(str: string, char: string) {
    if (char.length !== 1)
      throw new errors.InvalidOperationError(`Specified char must be one character long.`);

    const charCode = char.charCodeAt(0);
    // lone surrogates need code-point iteration so surrogate pairs are not split
    if (charCode >= 0xD800 && charCode <= 0xDFFF) {
      let result = "";
      for (const currentChar of str) {
        if (currentChar === char)
          result += "\\";
        result += currentChar;
      }
      return result;
    }

    let index = str.indexOf(char);
    if (index === -1)
      return str;

    let result = "";
    let lastIndex = 0;
    while (index !== -1) {
      result += str.substring(lastIndex, index) + "\\" + char;
      lastIndex = index + 1;
      index = str.indexOf(char, lastIndex);
    }
    return lastIndex < str.length ? result + str.substring(lastIndex) : result;
  }

  static removeIndentation(str: string, opts: { isInStringAtPos: (pos: number) => boolean; indentSizeInSpaces: number }) {
    const { isInStringAtPos, indentSizeInSpaces } = opts;
    // flat pairs of [startPosition, endPosition] to avoid per-line tuple allocations
    const positions: number[] = [];
    let minIndentWidth: number | undefined;
    let isAtStartOfLine = str.charCodeAt(0) === CharCodes.SPACE || str.charCodeAt(0) === CharCodes.TAB;

    for (let i = 0; i < str.length; i++) {
      if (!isAtStartOfLine) {
        const nextNewLine = str.indexOf("\n", i);
        if (nextNewLine === -1)
          break;
        i = nextNewLine;
        if (!isInStringAtPos(i + 1))
          isAtStartOfLine = true;
        continue;
      }

      let startPosition = i;
      let spacesCount = 0;
      let tabsCount = 0;

      while (true) {
        const charCode = str.charCodeAt(i);
        if (charCode === CharCodes.SPACE)
          spacesCount++;
        else if (charCode === CharCodes.TAB)
          tabsCount++;
        else if (charCode === CharCodes.NEWLINE || charCode === CharCodes.CARRIAGE_RETURN && str.charCodeAt(i + 1) === CharCodes.NEWLINE) {
          spacesCount = 0;
          tabsCount = 0;
          positions.push(startPosition, i);
          if (charCode === CharCodes.CARRIAGE_RETURN) {
            startPosition = i + 2;
            i++;
          } else {
            startPosition = i + 1;
          }
        } else {
          // indentation for spaces rounds up to the nearest tab size multiple
          const indentWidth = Math.ceil(spacesCount / indentSizeInSpaces) * indentSizeInSpaces + tabsCount * indentSizeInSpaces;
          if (minIndentWidth == null || indentWidth < minIndentWidth)
            minIndentWidth = indentWidth;

          positions.push(startPosition, i);
          isAtStartOfLine = false;
          break;
        }

        i++;
      }
    }

    if (positions.length === 0 || minIndentWidth == null || minIndentWidth === 0)
      return str;

    const deindentWidth = minIndentWidth;
    let result = str.substring(0, positions[0]);

    for (let i = 0; i < positions.length; i += 2) {
      const startPosition = positions[i];
      const endPosition = positions[i + 1];
      let indentCount = 0;
      let pos: number;
      for (pos = startPosition; pos < endPosition; pos++) {
        if (indentCount >= deindentWidth)
          break;
        const charCode = str.charCodeAt(pos);
        if (charCode === CharCodes.SPACE)
          indentCount++;
        else if (charCode === CharCodes.TAB)
          indentCount += indentSizeInSpaces;
      }

      result += str.substring(pos, i + 2 < positions.length ? positions[i + 2] : str.length);
    }

    return result;
  }

  static indent(str: string, times: number, options: { indentText: string; indentSizeInSpaces: number; isInStringAtPos: (pos: number) => boolean }) {
    if (times === 0)
      return str;

    // this assumes that the indentText and indentSizeInSpaces are proportional
    const { indentText, indentSizeInSpaces, isInStringAtPos } = options;
    const fullIndentationText = times > 0 ? indentText.repeat(times) : undefined;
    const totalIndentSpaces = Math.abs(times * indentSizeInSpaces);
    let result = "";

    for (let i = 0; i < str.length; i++) {
      const lineStart = i;
      const nextNewLine = str.indexOf("\n", i);
      const lineEnd = nextNewLine === -1 ? str.length : nextNewLine + 1;
      i = lineEnd - 1;

      if (isInStringAtPos(lineStart))
        result += str.substring(lineStart, lineEnd);
      else if (times > 0)
        result += fullIndentationText + str.substring(lineStart, lineEnd);
      else { // negative times
        let start = lineStart;
        let indentSpaces = 0;
        for (start = lineStart; start < str.length; start++) {
          if (indentSpaces >= totalIndentSpaces)
            break;

          const charCode = str.charCodeAt(start);
          if (charCode === CharCodes.SPACE)
            indentSpaces++;
          else if (charCode === CharCodes.TAB)
            indentSpaces += indentSizeInSpaces;
          else
            break;
        }
        result += str.substring(start, lineEnd);
      }
    }

    return result;
  }
}
