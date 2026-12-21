import { ts } from "@ts-morph/common";
import { CharCodes } from "../../utils";

const COMMA = ",".charCodeAt(0);
const SLASH = "/".charCodeAt(0);
const HASH = "#".charCodeAt(0);
const VERTICAL_TAB = 0x0B;
const FORM_FEED = 0x0C;

const scanner = ts.createScanner(ts.ScriptTarget.Latest, true);
const triviaScanner = ts.createScanner(ts.ScriptTarget.Latest, false);
// A stack to track nested template literals and their inner brace expressions
// otherwise, the scanner will interpret text in template literals as actual tokens,
// e.g. the /* in `${p}/*` will be interpreted as a comment, not inside the template literal
const templateStack: ts.SyntaxKind[] = [];

/**
 * Appends a comma to the text taking into account the various language aspects.
 */
export function appendCommaToText(text: string) {
  const pos = getAppendCommaPos(text);
  if (pos === -1)
    return text;

  return text.substring(0, pos) + "," + text.substring(pos);
}

/**
 * Gets the position in the text that a comma could be appended.
 * @param text - Text to search.
 * @returns The position to append. -1 otherwise.
 */
export function getAppendCommaPos(text: string) {
  const len = text.length;
  if (len === 0)
    return -1;

  // fast path when text has no comments and doesn't start with a shebang
  if (!text.includes("//") && !text.includes("/*") && text.charCodeAt(0) !== HASH) {
    const lastCh = text.charCodeAt(len - 1);
    if (lastCh > CharCodes.SPACE && lastCh < 127)
      return lastCh === COMMA ? -1 : len;

    if (!text.includes("\"") && !text.includes("'") && !text.includes("`")) {
      let i = len - 1;
      while (i >= 0 && isAsciiWhitespace(text.charCodeAt(i)))
        i--;
      if (i < 0)
        return -1;
      const ch = text.charCodeAt(i);
      if (ch < 127)
        return ch === COMMA ? -1 : i + 1;
    }
  }

  scanner.setText(text);

  try {
    let token = scanner.scan();

    if (token === ts.SyntaxKind.EndOfFileToken)
      return -1;

    while (token !== ts.SyntaxKind.EndOfFileToken) {
      switch (token) {
        case ts.SyntaxKind.TemplateHead:
          templateStack.push(token);
          break;
        case ts.SyntaxKind.OpenBraceToken:
          if (templateStack.length > 0)
            templateStack.push(token);
          break;
        case ts.SyntaxKind.CloseBraceToken: {
          if (templateStack.length > 0) {
            const lastTemplateStackToken = templateStack[templateStack.length - 1];
            if (lastTemplateStackToken === ts.SyntaxKind.TemplateHead) {
              // Re-scan the template token to skip the inner text
              token = scanner.reScanTemplateToken(false);
              // Only pop for TemplateTail, not for TemplateMiddle
              if (token === ts.SyntaxKind.TemplateTail)
                templateStack.pop();
            } else {
              templateStack.pop();
            }
          }
          break;
        }
      }
      token = scanner.scan();
    }

    const pos = scanner.getTokenFullStart();
    return text.charCodeAt(pos - 1) === COMMA ? -1 : pos;
  } finally {
    // ensure the scanner doesn't hold onto the text so the string
    // gets garbage collected
    scanner.setText(undefined);
    templateStack.length = 0;
  }
}

/**
 * Gets whether the text contains only whitespace and comments (no syntax tokens).
 */
export function isOnlyTrivia(text: string) {
  const len = text.length;
  let i = 0;
  while (i < len && isAsciiWhitespace(text.charCodeAt(i)))
    i++;
  if (i === len)
    return true;
  const ch = text.charCodeAt(i);
  if (ch !== SLASH && ch !== HASH && ch < 127)
    return false;

  scanner.setText(text);
  try {
    return scanner.scan() === ts.SyntaxKind.EndOfFileToken;
  } finally {
    scanner.setText(undefined);
  }
}

/**
 * Gets whether the text ends with a single-line comment not terminated by a newline.
 */
export function endsWithSingleLineComment(text: string) {
  const len = text.length;
  if (len < 2)
    return false;
  const lastCh = text.charCodeAt(len - 1);
  if (lastCh === CharCodes.NEWLINE || lastCh === CharCodes.CARRIAGE_RETURN || !text.includes("//"))
    return false;

  triviaScanner.setText(text);

  try {
    let token = triviaScanner.scan();
    let lastToken = token;

    while (token !== ts.SyntaxKind.EndOfFileToken) {
      switch (token) {
        case ts.SyntaxKind.TemplateHead:
          templateStack.push(token);
          break;
        case ts.SyntaxKind.OpenBraceToken:
          if (templateStack.length > 0)
            templateStack.push(token);
          break;
        case ts.SyntaxKind.CloseBraceToken: {
          if (templateStack.length > 0) {
            const lastTemplateStackToken = templateStack[templateStack.length - 1];
            if (lastTemplateStackToken === ts.SyntaxKind.TemplateHead) {
              token = triviaScanner.reScanTemplateToken(false);
              if (token === ts.SyntaxKind.TemplateTail)
                templateStack.pop();
            } else {
              templateStack.pop();
            }
          }
          break;
        }
      }
      lastToken = token;
      token = triviaScanner.scan();
    }

    return lastToken === ts.SyntaxKind.SingleLineCommentTrivia;
  } finally {
    triviaScanner.setText(undefined);
    templateStack.length = 0;
  }
}

/**
 * Checks whether `ts.getTrailingCommentRanges(text, pos)` could possibly find a comment.
 */
export function hasPotentialTrailingComment(text: string, pos: number) {
  const len = text.length;
  while (pos < len) {
    const ch = text.charCodeAt(pos);
    if (ch === CharCodes.SPACE || ch === CharCodes.TAB || ch === VERTICAL_TAB || ch === FORM_FEED) {
      pos++;
      continue;
    }
    return ch === SLASH || ch > 127;
  }
  return false;
}

function isAsciiWhitespace(ch: number) {
  return ch === CharCodes.SPACE
    || ch === CharCodes.TAB
    || ch === CharCodes.NEWLINE
    || ch === CharCodes.CARRIAGE_RETURN
    || ch === VERTICAL_TAB
    || ch === FORM_FEED;
}
