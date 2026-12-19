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
    if (text.length < 2)
      return false;
    const firstChar = text.charCodeAt(0);
    if (firstChar !== CharCodes.DOUBLE_QUOTE && firstChar !== CharCodes.SINGLE_QUOTE)
      return false;

    return scanSingleToken(text) === SyntaxKind.StringLiteral;
  }
}

let hasScannerError = false;
const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.Standard, undefined, () => {
  hasScannerError = true;
});

function isValidPropertyName(text: string, options?: WritePropertyNameOptions): boolean {
  if (text.length === 0)
    return false;

  if (isAsciiIdentifier(text))
    return true;

  if (text.charCodeAt(0) === CharCodes.OPEN_BRACKET)
    return isValidComputedPropertyName(text);

  const token = scanSingleToken(text);
  if (token == null)
    return false;

  if (
    token === SyntaxKind.Identifier
    || (token >= SyntaxKind.FirstKeyword && token <= SyntaxKind.LastKeyword)
    || token === SyntaxKind.StringLiteral
    || token === SyntaxKind.NumericLiteral
  ) {
    return true;
  }

  if (token === SyntaxKind.PrivateIdentifier)
    return Boolean(options?.allowPrivateIdentifier) && text.length > 1;

  return false;
}

function scanSingleToken(text: string): SyntaxKind | undefined {
  hasScannerError = false;
  scanner.setText(text);
  try {
    const token = scanner.scan();
    if (hasScannerError || scanner.isUnterminated())
      return undefined;
    // verify exact span because the scanner skips characters like \u0085, \u2028, and \u2029 even when skipTrivia is false
    if (scanner.getTokenStart() !== 0 || scanner.getTokenEnd() !== text.length)
      return undefined;
    return token;
  } finally {
    // release the string reference so it can be garbage collected
    scanner.setText(undefined);
  }
}

function isValidComputedPropertyName(text: string): boolean {
  if (text.length < 3 || text.charCodeAt(0) !== CharCodes.OPEN_BRACKET || text.charCodeAt(text.length - 1) !== CharCodes.CLOSE_BRACKET)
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
