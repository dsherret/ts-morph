import { SyntaxKind, ts } from "@ts-morph/common";
import { CodeBlockWriter } from "../codeBlockWriter";
import { CharCodes } from "./CharCodes";
import { isAsciiIdentifier } from "./namingValidator";

/** Options for writing a property name. */
export interface WritePropertyNameOptions {
  /** Whether private identifiers (ex. `#foo`) should be written unquoted. Defaults to `false`. */
  allowPrivateIdentifier?: boolean;
}

/** Utilities for code block writer. */
export class WriterUtils {
  private constructor() {
  }

  /** Gets the last characters to the specified position as a string. */
  static getLastCharactersToPos(writer: CodeBlockWriter, pos: number) {
    const writerLength = writer.getLength();
    const charCount = writerLength - pos;
    const chars: string[] = new Array(charCount);
    writer.iterateLastChars((char, i) => {
      const insertPos = i - pos;
      if (insertPos < 0)
        return true; // exit iterating
      chars[insertPos] = char;
      return undefined;
    });
    return chars.join("");
  }

  /**
   * Writes a property name, quoting it if it is not already a valid property name.
   */
  static writePropertyName(writer: CodeBlockWriter, text: string, options?: WritePropertyNameOptions) {
    if (isValidPropertyName(text, options))
      writer.write(text);
    else
      writer.quote(text);
  }

  /**
   * Gets whether the provided text is a single valid quoted string literal token.
   */
  static isValidStringLiteral(text: string): boolean {
    return isValidStringLiteralRange(text, 0, text.length);
  }

  /**
   * Writes a module export name, quoting it if it is not already a valid identifier name or string literal.
   */
  static writeModuleExportName(writer: CodeBlockWriter, text: string) {
    if (isValidModuleExportName(text))
      writer.write(text);
    else
      writer.quote(text);
  }

  /**
   * Writes an enum member name, quoting it if it is not already a valid identifier, contextual keyword, or string literal.
   */
  static writeEnumMemberName(writer: CodeBlockWriter, text: string) {
    if (isValidEnumMemberName(text))
      writer.write(text);
    else
      writer.quote(text);
  }
}

function isValidPropertyName(text: string, options?: WritePropertyNameOptions): boolean {
  if (text.length === 0)
    return false;

  if (isAsciiIdentifier(text))
    return true;

  const firstChar = text.charCodeAt(0);
  if (firstChar === CharCodes.DOUBLE_QUOTE || firstChar === CharCodes.SINGLE_QUOTE)
    return isValidStringLiteralRange(text, 0, text.length);

  if (firstChar === CharCodes.OPEN_BRACKET)
    return isValidComputedPropertyName(text);

  if (firstChar === HASH)
    return Boolean(options?.allowPrivateIdentifier) && isValidPrivateIdentifier(text);

  if ((firstChar >= DIGIT_0 && firstChar <= DIGIT_9) || firstChar === DOT)
    return isValidNumericLiteralRange(text, 0, text.length);

  return isValidIdentifierRange(text, 0, text.length);
}

function isValidModuleExportName(text: string): boolean {
  if (text.length === 0)
    return false;

  if (isAsciiIdentifier(text))
    return true;

  const firstChar = text.charCodeAt(0);
  if (firstChar === CharCodes.DOUBLE_QUOTE || firstChar === CharCodes.SINGLE_QUOTE)
    return isValidStringLiteralRange(text, 0, text.length);

  return isValidIdentifierRange(text, 0, text.length);
}

function isValidEnumMemberName(text: string): boolean {
  if (text.length === 0)
    return false;

  if (isAsciiIdentifier(text))
    return !RESERVED_WORDS.has(text);

  const firstChar = text.charCodeAt(0);
  if (firstChar === CharCodes.DOUBLE_QUOTE || firstChar === CharCodes.SINGLE_QUOTE)
    return isValidStringLiteralRange(text, 0, text.length);

  if (!isValidIdentifierRange(text, 0, text.length))
    return false;

  // only identifiers with unicode escapes can decode to an ASCII reserved word here
  return text.indexOf("\\") === -1 || !matchesReservedWordWithEscapes(text);
}

function matchesReservedWordWithEscapes(text: string): boolean {
  const firstCodePoint = text.charCodeAt(0) === BACKSLASH
    ? decodeValidIdentifierEscape(text, 0)
    : text.charCodeAt(0);
  const candidates = RESERVED_WORDS_BY_FIRST_CHAR[firstCodePoint];
  if (candidates == null)
    return false;

  for (let i = 0; i < candidates.length; i++) {
    if (matchesEscapedIdentifierWord(text, candidates[i]))
      return true;
  }
  return false;
}

function matchesEscapedIdentifierWord(text: string, word: string): boolean {
  let pos = 0;
  const len = text.length;
  for (let j = 0; j < word.length; j++) {
    if (pos >= len)
      return false;

    const ch = text.charCodeAt(pos);
    let codePoint: number;
    if (ch === BACKSLASH) {
      codePoint = decodeValidIdentifierEscape(text, pos);
      pos = text.charCodeAt(pos + 2) === CharCodes.OPEN_BRACE
        ? text.indexOf("}", pos + 3) + 1
        : pos + 6;
    } else {
      codePoint = ch;
      pos++;
    }

    if (codePoint !== word.charCodeAt(j))
      return false;
  }

  return pos === len;
}

function decodeValidIdentifierEscape(text: string, pos: number): number {
  if (text.charCodeAt(pos + 2) === CharCodes.OPEN_BRACE) {
    let i = pos + 3;
    let value = 0;
    while (text.charCodeAt(i) !== CharCodes.CLOSE_BRACE) {
      value = (value << 4) | hexDigitValue(text.charCodeAt(i));
      i++;
    }
    return value;
  }

  return (hexDigitValue(text.charCodeAt(pos + 2)) << 12)
    | (hexDigitValue(text.charCodeAt(pos + 3)) << 8)
    | (hexDigitValue(text.charCodeAt(pos + 4)) << 4)
    | hexDigitValue(text.charCodeAt(pos + 5));
}

function isValidStringLiteralRange(text: string, start: number, end: number): boolean {
  if (end - start < 2)
    return false;

  const quote = text.charCodeAt(start);
  if (quote !== CharCodes.DOUBLE_QUOTE && quote !== CharCodes.SINGLE_QUOTE)
    return false;

  const last = end - 1;
  if (text.charCodeAt(last) !== quote)
    return false;

  let i = start + 1;
  while (i < last) {
    const ch = text.charCodeAt(i);
    if (ch === quote || ch === CharCodes.NEWLINE || ch === CharCodes.CARRIAGE_RETURN)
      return false;

    if (ch === BACKSLASH) {
      i++;
      if (i >= last)
        return false;

      const escaped = text.charCodeAt(i++);
      if (escaped === DIGIT_0) {
        // \0 followed by a decimal digit is rejected as an octal escape by TypeScript
        if (i < last && isAsciiDigit(text.charCodeAt(i)))
          return false;
      } else if (escaped >= DIGIT_1 && escaped <= DIGIT_9)
        return false;
      else if (escaped === LOWER_X) {
        if (i + 2 > last || !isHexDigit(text.charCodeAt(i)) || !isHexDigit(text.charCodeAt(i + 1)))
          return false;
        i += 2;
      } else if (escaped === LOWER_U) {
        if (i < last && text.charCodeAt(i) === CharCodes.OPEN_BRACE) {
          i++;
          let value = 0;
          let hasDigit = false;
          while (i < last) {
            const digit = hexDigitValue(text.charCodeAt(i));
            if (digit < 0)
              break;
            hasDigit = true;
            if (value <= 0x10FFFF)
              value = (value << 4) | digit;
            i++;
          }
          if (!hasDigit || value > 0x10FFFF || i >= last || text.charCodeAt(i) !== CharCodes.CLOSE_BRACE)
            return false;
          i++;
        } else {
          if (
            i + 4 > last
            || !isHexDigit(text.charCodeAt(i))
            || !isHexDigit(text.charCodeAt(i + 1))
            || !isHexDigit(text.charCodeAt(i + 2))
            || !isHexDigit(text.charCodeAt(i + 3))
          ) {
            return false;
          }
          i += 4;
        }
      } else if (escaped === CharCodes.CARRIAGE_RETURN) {
        if (i < last && text.charCodeAt(i) === CharCodes.NEWLINE)
          i++;
      }
      continue;
    }

    i++;
  }

  return true;
}

function isValidNumericLiteralRange(text: string, start: number, end: number): boolean {
  if (start >= end)
    return false;

  const first = text.charCodeAt(start);
  let i = start;

  if (first === DIGIT_0) {
    i++;
    if (i === end)
      return true;

    const second = text.charCodeAt(i);
    if (second === LOWER_X || second === UPPER_X)
      return scanSeparatedDigits(text, i + 1, end, isHexDigit) === end;
    if (second === LOWER_B || second === UPPER_B)
      return scanSeparatedDigits(text, i + 1, end, isBinaryDigit) === end;
    if (second === LOWER_O || second === UPPER_O)
      return scanSeparatedDigits(text, i + 1, end, isOctalDigit) === end;
    // leading zero can only be followed by `.` or exponent (`e`/`E`); `00`, `01`, `08`, `0_1` are invalid
    if (second !== DOT && second !== LOWER_E && second !== UPPER_E)
      return false;
  } else if (first === DOT) {
    i = scanSeparatedDigits(text, start + 1, end, isAsciiDigit);
    if (i < 0)
      return false;
    return scanOptionalExponent(text, i, end) === end;
  } else if (first >= DIGIT_1 && first <= DIGIT_9) {
    i = scanSeparatedDigits(text, start, end, isAsciiDigit);
    if (i < 0)
      return false;
  } else {
    return false;
  }

  if (i < end && text.charCodeAt(i) === DOT) {
    i++;
    if (i < end && isAsciiDigit(text.charCodeAt(i))) {
      i = scanSeparatedDigits(text, i, end, isAsciiDigit);
      if (i < 0)
        return false;
    }
  }

  return scanOptionalExponent(text, i, end) === end;
}

function scanOptionalExponent(text: string, start: number, end: number): number {
  if (start >= end)
    return start;

  const ch = text.charCodeAt(start);
  if (ch !== LOWER_E && ch !== UPPER_E)
    return start;

  let i = start + 1;
  if (i < end) {
    const sign = text.charCodeAt(i);
    if (sign === PLUS || sign === MINUS)
      i++;
  }
  return scanSeparatedDigits(text, i, end, isAsciiDigit);
}

function scanSeparatedDigits(text: string, start: number, end: number, isDigit: (ch: number) => boolean): number {
  if (start >= end || !isDigit(text.charCodeAt(start)))
    return -1;

  let i = start + 1;
  let prevWasSeparator = false;
  while (i < end) {
    const ch = text.charCodeAt(i);
    if (ch === UNDERSCORE) {
      if (prevWasSeparator)
        return -1;
      prevWasSeparator = true;
      i++;
    } else if (isDigit(ch)) {
      prevWasSeparator = false;
      i++;
    } else {
      break;
    }
  }

  return prevWasSeparator ? -1 : i;
}

function isValidPrivateIdentifier(text: string): boolean {
  return text.length > 1 && text.charCodeAt(0) === HASH && isValidIdentifierRange(text, 1, text.length);
}

function isValidIdentifierRange(text: string, start: number, end: number): boolean {
  if (start >= end)
    return false;

  let pos = start;
  const first = text.charCodeAt(pos);
  if (first <= 0x7F) {
    if (isAsciiIdentifierStart(first))
      pos++;
    else if (first === BACKSLASH) {
      pos = scanIdentifierEscape(text, pos, end, true);
      if (pos < 0)
        return false;
    } else {
      return false;
    }
  } else {
    const cp = text.codePointAt(pos)!;
    if (!ts.isIdentifierStart(cp, ts.ScriptTarget.Latest))
      return false;
    pos += cp > 0xFFFF ? 2 : 1;
    if (pos > end)
      return false;
  }

  while (pos < end) {
    const ch = text.charCodeAt(pos);
    if (ch <= 0x7F) {
      if (isAsciiIdentifierPart(ch))
        pos++;
      else if (ch === BACKSLASH) {
        pos = scanIdentifierEscape(text, pos, end, false);
        if (pos < 0)
          return false;
      } else {
        return false;
      }
    } else {
      const cp = text.codePointAt(pos)!;
      if (!ts.isIdentifierPart(cp, ts.ScriptTarget.Latest))
        return false;
      pos += cp > 0xFFFF ? 2 : 1;
    }
  }

  return pos === end;
}

function scanIdentifierEscape(text: string, pos: number, end: number, isStart: boolean): number {
  if (pos + 2 >= end || text.charCodeAt(pos + 1) !== LOWER_U)
    return -1;

  let codePoint: number;
  let nextPos: number;

  if (text.charCodeAt(pos + 2) === CharCodes.OPEN_BRACE) {
    let i = pos + 3;
    let value = 0;
    let hasDigit = false;
    while (i < end) {
      const digit = hexDigitValue(text.charCodeAt(i));
      if (digit < 0)
        break;
      hasDigit = true;
      if (value <= 0x10FFFF)
        value = (value << 4) | digit;
      i++;
    }
    if (!hasDigit || value > 0x10FFFF || i >= end || text.charCodeAt(i) !== CharCodes.CLOSE_BRACE)
      return -1;
    codePoint = value;
    nextPos = i + 1;
  } else {
    if (pos + 6 > end)
      return -1;
    const d0 = hexDigitValue(text.charCodeAt(pos + 2));
    const d1 = hexDigitValue(text.charCodeAt(pos + 3));
    const d2 = hexDigitValue(text.charCodeAt(pos + 4));
    const d3 = hexDigitValue(text.charCodeAt(pos + 5));
    if ((d0 | d1 | d2 | d3) < 0)
      return -1;
    codePoint = (d0 << 12) | (d1 << 8) | (d2 << 4) | d3;
    nextPos = pos + 6;
  }

  const isValid = isStart
    ? ts.isIdentifierStart(codePoint, ts.ScriptTarget.Latest)
    : ts.isIdentifierPart(codePoint, ts.ScriptTarget.Latest);
  return isValid ? nextPos : -1;
}

function isValidComputedPropertyName(text: string): boolean {
  if (text.length < 3 || text.charCodeAt(0) !== CharCodes.OPEN_BRACKET || text.charCodeAt(text.length - 1) !== CharCodes.CLOSE_BRACKET)
    return false;

  const start = skipAsciiWhitespace(text, 1, text.length - 1);
  const end = trimEndAsciiWhitespace(text, start, text.length - 1);
  if (start >= end)
    return false;

  if (isSimpleComputedPropertyExpression(text, start, end))
    return true;

  if (hasUnbalancedSimpleDelimiters(text, start, end))
    return false;

  const prefix = "({";
  const sourceFile = ts.createSourceFile("", `${prefix}${text}:0})`, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  if (hasParseError(sourceFile) || sourceFile.statements.length !== 1)
    return false;

  const statement = sourceFile.statements[0];
  if (!ts.isExpressionStatement(statement) || !ts.isParenthesizedExpression(statement.expression))
    return false;

  const objLiteral = statement.expression.expression;
  if (!ts.isObjectLiteralExpression(objLiteral) || objLiteral.properties.length !== 1)
    return false;

  const prop = objLiteral.properties[0];
  if (!ts.isPropertyAssignment(prop) || !ts.isComputedPropertyName(prop.name))
    return false;

  // comma expressions are not allowed in computed property names (TS1171)
  if (ts.isBinaryExpression(prop.name.expression) && prop.name.expression.operatorToken.kind === SyntaxKind.CommaToken)
    return false;

  return prop.name.pos === prefix.length && prop.name.end === prefix.length + text.length;
}

function isSimpleComputedPropertyExpression(text: string, start: number, end: number): boolean {
  const first = text.charCodeAt(start);
  if (first === CharCodes.DOUBLE_QUOTE || first === CharCodes.SINGLE_QUOTE)
    return isValidStringLiteralRange(text, start, end);
  if ((first >= DIGIT_0 && first <= DIGIT_9) || first === DOT)
    return isValidNumericLiteralRange(text, start, end);

  const firstEnd = scanSimpleIdentifierEnd(text, start, end);
  if (firstEnd < 0)
    return false;
  // defer reserved words (ex. `[class]`, `[this]`, `[super.a]`) to the parser
  if (isReservedWordRange(text, start, firstEnd))
    return false;

  let pos = skipAsciiWhitespace(text, firstEnd, end);
  while (pos < end) {
    if (text.charCodeAt(pos) !== DOT)
      return false;
    pos = skipAsciiWhitespace(text, pos + 1, end);
    const propEnd = scanSimpleIdentifierEnd(text, pos, end);
    if (propEnd < 0)
      return false;
    pos = skipAsciiWhitespace(text, propEnd, end);
  }

  return true;
}

function scanSimpleIdentifierEnd(text: string, start: number, end: number): number {
  if (start >= end)
    return -1;

  let pos = start;
  const first = text.charCodeAt(pos);
  if (first <= 0x7F) {
    if (!isAsciiIdentifierStart(first))
      return -1;
    pos++;
  } else {
    const cp = text.codePointAt(pos)!;
    if (!ts.isIdentifierStart(cp, ts.ScriptTarget.Latest))
      return -1;
    pos += cp > 0xFFFF ? 2 : 1;
    if (pos > end)
      return -1;
  }

  while (pos < end) {
    const ch = text.charCodeAt(pos);
    if (ch <= 0x7F) {
      if (!isAsciiIdentifierPart(ch))
        break;
      pos++;
    } else {
      const cp = text.codePointAt(pos)!;
      if (!ts.isIdentifierPart(cp, ts.ScriptTarget.Latest))
        break;
      const nextPos = pos + (cp > 0xFFFF ? 2 : 1);
      if (nextPos > end)
        break;
      pos = nextPos;
    }
  }

  return pos;
}

function hasUnbalancedSimpleDelimiters(text: string, start: number, end: number): boolean {
  let bracketDepth = 1;
  let parenDepth = 0;
  let braceDepth = 0;

  for (let i = start; i < end; i++) {
    const ch = text.charCodeAt(i);
    // quotes, templates, regexes, and comments can contain literal delimiters; let the parser handle them
    if (ch === CharCodes.DOUBLE_QUOTE || ch === CharCodes.SINGLE_QUOTE || ch === BACKTICK || ch === SLASH)
      return false;

    if (ch === CharCodes.OPEN_BRACKET)
      bracketDepth++;
    else if (ch === CharCodes.CLOSE_BRACKET) {
      bracketDepth--;
      // closing the outer `[` before the final `]` means this is not a single computed property name
      if (bracketDepth === 0)
        return true;
    } else if (ch === OPEN_PAREN)
      parenDepth++;
    else if (ch === CLOSE_PAREN) {
      if (parenDepth === 0)
        return true;
      parenDepth--;
    } else if (ch === CharCodes.OPEN_BRACE)
      braceDepth++;
    else if (ch === CharCodes.CLOSE_BRACE) {
      if (braceDepth === 0)
        return true;
      braceDepth--;
    }
  }

  return bracketDepth !== 1 || parenDepth !== 0 || braceDepth !== 0;
}

function hasParseError(sourceFile: ts.SourceFile): boolean {
  const parseDiagnostics = (sourceFile as { parseDiagnostics?: ReadonlyArray<ts.Diagnostic> }).parseDiagnostics;
  if (parseDiagnostics != null && parseDiagnostics.length > 0)
    return true;
  return hasNodeError(sourceFile);
}

function hasNodeError(node: ts.Node): boolean {
  if (node.flags & ts.NodeFlags.ThisNodeHasError)
    return true;
  return Boolean(ts.forEachChild(node, hasNodeError));
}

function isReservedWordRange(text: string, start: number, end: number): boolean {
  const len = end - start;
  if (len < 2 || len > 10)
    return false;

  const candidates = RESERVED_WORDS_BY_FIRST_CHAR[text.charCodeAt(start)];
  if (candidates == null)
    return false;

  for (let i = 0; i < candidates.length; i++) {
    const word = candidates[i];
    if (word.length === len && matchesAsciiWordAt(text, start, word))
      return true;
  }
  return false;
}

function matchesAsciiWordAt(text: string, start: number, word: string): boolean {
  for (let i = 1; i < word.length; i++) {
    if (text.charCodeAt(start + i) !== word.charCodeAt(i))
      return false;
  }
  return true;
}

function isAsciiIdentifierStart(ch: number): boolean {
  return (ch >= UPPER_A && ch <= UPPER_Z)
    || (ch >= LOWER_A && ch <= LOWER_Z)
    || ch === UNDERSCORE
    || ch === DOLLAR;
}

function isAsciiIdentifierPart(ch: number): boolean {
  return isAsciiIdentifierStart(ch) || (ch >= DIGIT_0 && ch <= DIGIT_9);
}

function isAsciiDigit(ch: number): boolean {
  return ch >= DIGIT_0 && ch <= DIGIT_9;
}

function isBinaryDigit(ch: number): boolean {
  return ch === DIGIT_0 || ch === DIGIT_1;
}

function isOctalDigit(ch: number): boolean {
  return ch >= DIGIT_0 && ch <= DIGIT_7;
}

function isHexDigit(ch: number): boolean {
  return (ch >= DIGIT_0 && ch <= DIGIT_9)
    || (ch >= LOWER_A && ch <= LOWER_F)
    || (ch >= UPPER_A && ch <= UPPER_F);
}

function hexDigitValue(ch: number): number {
  if (ch >= DIGIT_0 && ch <= DIGIT_9)
    return ch - DIGIT_0;
  if (ch >= LOWER_A && ch <= LOWER_F)
    return ch - LOWER_A + 10;
  if (ch >= UPPER_A && ch <= UPPER_F)
    return ch - UPPER_A + 10;
  return -1;
}

function isAsciiWhitespace(ch: number): boolean {
  // 9..13 covers \t, \n, \v, \f, \r
  return ch === CharCodes.SPACE || (ch >= CharCodes.TAB && ch <= CharCodes.CARRIAGE_RETURN);
}

function skipAsciiWhitespace(text: string, start: number, end: number): number {
  let i = start;
  while (i < end && isAsciiWhitespace(text.charCodeAt(i)))
    i++;
  return i;
}

function trimEndAsciiWhitespace(text: string, start: number, end: number): number {
  let i = end;
  while (i > start && isAsciiWhitespace(text.charCodeAt(i - 1)))
    i--;
  return i;
}

// reserved and future reserved words matching TypeScript's SyntaxKind.FirstKeyword..SyntaxKind.LastFutureReservedWord
const RESERVED_WORDS: ReadonlySet<string> = new Set([
  "break",
  "case",
  "catch",
  "class",
  "const",
  "continue",
  "debugger",
  "default",
  "delete",
  "do",
  "else",
  "enum",
  "export",
  "extends",
  "false",
  "finally",
  "for",
  "function",
  "if",
  "import",
  "in",
  "instanceof",
  "new",
  "null",
  "return",
  "super",
  "switch",
  "this",
  "throw",
  "true",
  "try",
  "typeof",
  "var",
  "void",
  "while",
  "with",
  "implements",
  "interface",
  "let",
  "package",
  "private",
  "protected",
  "public",
  "static",
  "yield",
]);

const RESERVED_WORDS_BY_FIRST_CHAR: Readonly<Record<number, readonly string[]>> = (() => {
  const buckets: Record<number, string[]> = Object.create(null);
  for (const word of RESERVED_WORDS) {
    const first = word.charCodeAt(0);
    (buckets[first] ??= []).push(word);
  }
  return buckets;
})();

const HASH = "#".charCodeAt(0);
const DOLLAR = "$".charCodeAt(0);
const OPEN_PAREN = "(".charCodeAt(0);
const CLOSE_PAREN = ")".charCodeAt(0);
const PLUS = "+".charCodeAt(0);
const MINUS = "-".charCodeAt(0);
const DOT = ".".charCodeAt(0);
const SLASH = "/".charCodeAt(0);
const DIGIT_0 = "0".charCodeAt(0);
const DIGIT_1 = "1".charCodeAt(0);
const DIGIT_7 = "7".charCodeAt(0);
const DIGIT_9 = "9".charCodeAt(0);
const UPPER_A = "A".charCodeAt(0);
const UPPER_B = "B".charCodeAt(0);
const UPPER_E = "E".charCodeAt(0);
const UPPER_F = "F".charCodeAt(0);
const UPPER_O = "O".charCodeAt(0);
const UPPER_X = "X".charCodeAt(0);
const UPPER_Z = "Z".charCodeAt(0);
const BACKSLASH = "\\".charCodeAt(0);
const UNDERSCORE = "_".charCodeAt(0);
const BACKTICK = "`".charCodeAt(0);
const LOWER_A = "a".charCodeAt(0);
const LOWER_B = "b".charCodeAt(0);
const LOWER_E = "e".charCodeAt(0);
const LOWER_F = "f".charCodeAt(0);
const LOWER_O = "o".charCodeAt(0);
const LOWER_U = "u".charCodeAt(0);
const LOWER_X = "x".charCodeAt(0);
const LOWER_Z = "z".charCodeAt(0);
