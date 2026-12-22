import { errors, ts } from "@ts-morph/common";
import { endsWithSingleLineComment, insertIntoParentTextRange } from "../../../../manipulation";
import { WriterFunction } from "../../../../types";
import { CharCodes, getTextFromStringOrWriter } from "../../../../utils";
import { Node } from "../../common";
import { TypeNode } from "../TypeNode";

export type TypeNodePrecedenceContext =
  | "none"
  | "postfix"
  | "typeOperator"
  | "conditionalCheck"
  | "conditionalExtends";

export interface ReplaceTypeNodeChildOptions {
  parent: TypeNode;
  child: Node;
  textOrWriterFunction: string | WriterFunction;
  precedence: TypeNodePrecedenceContext;
  disallowLineBreakAfter?: boolean;
}

export function replaceTypeNodeChild(opts: ReplaceTypeNodeChildOptions) {
  const { parent, child, textOrWriterFunction, precedence, disallowLineBreakAfter = false } = opts;
  const text = getTextFromStringOrWriter(child._getWriterWithQueuedIndentation(), textOrWriterFunction);
  errors.throwIfWhitespaceOrNotString(text, "textOrWriterFunction");

  const effectiveDisallowLineBreakAfter = disallowLineBreakAfter
    || (child.getEnd() === parent.getEnd() && hasAncestorDisallowingLineBreakAfter(parent.compilerNode));

  const getLineIndent = () => getLineIndentation(child);
  const getNewLineWithIndent = () => parent._context.manipulationSettings.getNewLineKindAsString() + getLineIndent();

  let newText = formatTypeTextForContext(text, precedence, effectiveDisallowLineBreakAfter, getLineIndent, getNewLineWithIndent);
  if (child.getText() === newText)
    return;

  const fullText = parent._sourceFile.getFullText();
  const insertPos = child.getStart();
  const replaceEnd = child.getEnd();

  if (!effectiveDisallowLineBreakAfter && endsWithSingleLineComment(newText) && hasNonWhitespaceOnSameLineAfter(fullText, replaceEnd))
    newText += getNewLineWithIndent();

  // prevent token merging when replacing adjacent to keywords, identifiers, unicode escapes, or `?`
  if (needsTokenSeparation(fullText, insertPos, newText, 0))
    newText = " " + newText;
  if (needsTokenSeparation(newText, newText.length, fullText, replaceEnd))
    newText = newText + " ";

  insertIntoParentTextRange({
    parent,
    insertPos,
    newText,
    replacing: {
      textLength: child.getWidth(),
    },
  });
}

export function replaceEntityNameChild(parent: TypeNode, child: Node, textOrWriterFunction: string | WriterFunction, hasTypeArguments: boolean) {
  let text = getTextFromStringOrWriter(child._getWriterWithQueuedIndentation(), textOrWriterFunction);
  errors.throwIfWhitespaceOrNotString(text, "textOrWriterFunction");

  const disallowLineBreakAfter = hasTypeArguments || hasAncestorDisallowingLineBreakAfter(parent.compilerNode);
  if (disallowLineBreakAfter && (text.includes("//") || hasLineBreak(text)))
    text = sanitizeEntityNameForNoLineBreakAfter(text, parent);

  if (child.getText() === text)
    return;

  const fullText = parent._sourceFile.getFullText();
  const insertPos = child.getStart();
  const replaceEnd = child.getEnd();
  let newText = text;

  if (!disallowLineBreakAfter && endsWithSingleLineComment(newText) && hasNonWhitespaceOnSameLineAfter(fullText, replaceEnd))
    newText += parent._context.manipulationSettings.getNewLineKindAsString() + getLineIndentation(child);

  insertIntoParentTextRange({
    parent,
    insertPos,
    newText,
    replacing: {
      textLength: child.getWidth(),
    },
  });
}

export function getLineIndentation(node: Node) {
  const fullText = node._sourceFile.getFullText();
  const lineStart = node.getStartLinePos();
  let pos = lineStart;
  while (pos < fullText.length) {
    const charCode = fullText.charCodeAt(pos);
    if (charCode !== CharCodes.SPACE && charCode !== CharCodes.TAB)
      break;
    pos++;
  }
  return fullText.substring(lineStart, pos);
}

export function hasNonWhitespaceOnSameLineAfter(fullText: string, pos: number) {
  for (let i = pos; i < fullText.length; i++) {
    const charCode = fullText.charCodeAt(i);
    if (isLineBreakCharCode(charCode))
      return false;
    if (charCode !== CharCodes.SPACE && charCode !== CharCodes.TAB)
      return true;
  }
  return false;
}

export function needsTokenSeparation(leftText: string, leftEnd: number, rightText: string, rightStart: number): boolean {
  if (leftEnd <= 0 || rightStart >= rightText.length)
    return false;
  if (leftText[leftEnd - 1] === "?" && rightText[rightStart] === "?")
    return true;
  return endsWithIdentifierBoundary(leftText, leftEnd) && startsWithIdentifierBoundary(rightText, rightStart);
}

export function hasLineBreak(text: string) {
  for (let i = 0; i < text.length; i++) {
    if (isLineBreakCharCode(text.charCodeAt(i)))
      return true;
  }
  return false;
}

export function isLineBreakCharCode(charCode: number) {
  return charCode === CharCodes.NEWLINE
    || charCode === CharCodes.CARRIAGE_RETURN
    || charCode === 0x2028
    || charCode === 0x2029;
}

function sanitizeEntityNameForNoLineBreakAfter(text: string, parent: TypeNode): string {
  const prefix = "type _ = typeof ";
  const sourceFile = ts.createSourceFile("", `${prefix}${text}\n;`, ts.ScriptTarget.Latest, false);
  const statement = sourceFile.statements[0];
  if (statement == null || !ts.isTypeAliasDeclaration(statement))
    return text;

  const end = statement.type.end - prefix.length;
  if (end < 0 || end > text.length)
    return text;

  const trailing = text.slice(end);
  const trimmedTrailing = trailing.trimEnd();
  if (endsWithSingleLineComment(trimmedTrailing) || hasLineBreak(trimmedTrailing)) {
    throw new errors.InvalidOperationError(
      "Cannot set an entity name with a trailing comment that requires a line break before the following token.",
      parent,
    );
  }

  return hasLineBreak(trailing) ? text.slice(0, end + trimmedTrailing.length) : text;
}

function hasAncestorDisallowingLineBreakAfter(node: ts.Node): boolean {
  let current: ts.Node = node;
  while (current.parent != null) {
    const parent = current.parent;
    if (ts.isArrayTypeNode(parent) && parent.elementType === current)
      return true;
    if (ts.isIndexedAccessTypeNode(parent) && parent.objectType === current)
      return true;
    if (ts.isOptionalTypeNode(parent) && parent.type === current)
      return true;
    if (ts.isConditionalTypeNode(parent) && parent.checkType === current)
      return true;
    if ((ts.isJSDocNullableType(parent) || ts.isJSDocNonNullableType(parent)) && isPostfixJSDocType(parent) && parent.type === current)
      return true;

    if (
      (ts.isTypeOperatorNode(parent) && parent.type === current)
      || ((ts.isJSDocNullableType(parent) || ts.isJSDocNonNullableType(parent)) && !isPostfixJSDocType(parent) && parent.type === current)
      || ((ts.isUnionTypeNode(parent) || ts.isIntersectionTypeNode(parent)) && parent.types[parent.types.length - 1] === current)
    ) {
      current = parent;
      continue;
    }

    if (ts.isTypeParameterDeclaration(parent) && parent.constraint === current && parent.parent != null && ts.isInferTypeNode(parent.parent)) {
      current = parent.parent;
      continue;
    }

    return false;
  }
  return false;
}

function formatTypeTextForContext(
  text: string,
  precedence: TypeNodePrecedenceContext,
  disallowLineBreakAfter: boolean,
  getLineIndent: () => string,
  getNewLineWithIndent: () => string,
) {
  const shouldCheckParens = precedence !== "none" && mightNeedParentheses(text, precedence);
  const shouldCheckTrailingBreak = disallowLineBreakAfter && (text.includes("//") || hasLineBreak(text));
  if (!shouldCheckParens && !shouldCheckTrailingBreak)
    return text;

  const prefix = "type _ = ";
  const sourceFile = ts.createSourceFile("", `${prefix}${text}\n;`, ts.ScriptTarget.Latest, false);
  const statement = sourceFile.statements[0];
  if (statement == null || !ts.isTypeAliasDeclaration(statement))
    return text;

  const typeNode = statement.type;
  const start = typeNode.getStart(sourceFile) - prefix.length;
  const end = typeNode.end - prefix.length;
  const needsParens = shouldCheckParens && typeNodeNeedsParens(typeNode, precedence);
  const trailingEndsWithLineComment = endsWithSingleLineComment(text);

  if (start < 0 || end > text.length || start >= end) {
    if (!needsParens && !(disallowLineBreakAfter && trailingEndsWithLineComment))
      return text;
    return trailingEndsWithLineComment ? `(${text}${getNewLineWithIndent()})` : `(${text})`;
  }

  const leading = text.slice(0, start);
  const trailing = text.slice(end);
  const trailingHasLineBreak = hasLineBreak(trailing);

  if (needsParens) {
    const wrappedBody = formatWrappedBody(typeNode, sourceFile, text, start, end);
    if (trailingEndsWithLineComment)
      return `${leading}(${wrappedBody}${trailing}${getNewLineWithIndent()})`;
    if (disallowLineBreakAfter && trailingHasLineBreak) {
      if (trailing.trim().length === 0)
        return `${leading}(${wrappedBody})`;
      const closingPrefix = endsWithLineBreak(trailing) ? getLineIndent() : "";
      return `${leading}(${wrappedBody}${trailing}${closingPrefix})`;
    }
    return `${leading}(${wrappedBody})${trailing}`;
  }

  if (disallowLineBreakAfter) {
    if (trailingEndsWithLineComment)
      return `${leading}(${text.slice(start)}${getNewLineWithIndent()})`;
    if (trailingHasLineBreak) {
      if (trailing.trim().length === 0)
        return text.slice(0, end);
      const closingPrefix = endsWithLineBreak(trailing) ? getLineIndent() : "";
      return `${leading}(${text.slice(start)}${closingPrefix})`;
    }
  }

  return text;
}

function mightNeedParentheses(text: string, precedence: TypeNodePrecedenceContext) {
  switch (precedence) {
    case "none":
      return false;
    case "postfix":
      return text.includes("|")
        || text.includes("&")
        || text.includes("=>")
        || text.includes("?")
        || text.includes("keyof")
        || text.includes("readonly")
        || text.includes("unique")
        || text.includes("infer")
        || text.includes("asserts")
        || text.includes("function")
        || (text.includes("this") && THIS_KEYWORD_FOLLOWED_REGEX.test(text))
        || text.includes("\\");
    case "typeOperator":
      return text.includes("|")
        || text.includes("&")
        || text.includes("=>")
        || text.includes("?")
        || text.includes("infer")
        || text.includes("asserts")
        || text.includes("function")
        || (text.includes("this") && THIS_KEYWORD_FOLLOWED_REGEX.test(text))
        || text.includes("\\");
    case "conditionalCheck":
      return text.includes("=>")
        || text.includes("?")
        || text.includes("infer")
        || text.includes("asserts")
        || text.includes("function")
        || (text.includes("this") && THIS_KEYWORD_FOLLOWED_REGEX.test(text))
        || text.includes("\\");
    case "conditionalExtends":
      return text.includes("?");
    default:
      return errors.throwNotImplementedForNeverValueError(precedence);
  }
}

function typeNodeNeedsParens(typeNode: ts.TypeNode, precedence: TypeNodePrecedenceContext): boolean {
  switch (precedence) {
    case "none":
      return false;
    case "postfix":
      return ts.isUnionTypeNode(typeNode)
        || ts.isIntersectionTypeNode(typeNode)
        || ts.isFunctionTypeNode(typeNode)
        || ts.isConstructorTypeNode(typeNode)
        || ts.isConditionalTypeNode(typeNode)
        || ts.isTypeOperatorNode(typeNode)
        || ts.isInferTypeNode(typeNode)
        || ts.isTypePredicateNode(typeNode)
        || ts.isJSDocNullableType(typeNode)
        || hasOpenEndedRightmostType(typeNode);
    case "typeOperator":
      return ts.isUnionTypeNode(typeNode)
        || ts.isIntersectionTypeNode(typeNode)
        || ts.isFunctionTypeNode(typeNode)
        || ts.isConstructorTypeNode(typeNode)
        || ts.isConditionalTypeNode(typeNode)
        || hasOpenEndedRightmostType(typeNode);
    case "conditionalCheck":
      return ts.isFunctionTypeNode(typeNode)
        || ts.isConstructorTypeNode(typeNode)
        || ts.isConditionalTypeNode(typeNode)
        || hasOpenEndedRightmostType(typeNode);
    case "conditionalExtends":
      return ts.isConditionalTypeNode(typeNode)
        || (ts.isJSDocNullableType(typeNode) && isPostfixJSDocType(typeNode));
    default:
      return errors.throwNotImplementedForNeverValueError(precedence);
  }
}

function formatWrappedBody(typeNode: ts.TypeNode, sourceFile: ts.SourceFile, text: string, start: number, end: number) {
  const body = text.slice(start, end);
  if (!ts.isJSDocNullableType(typeNode) || !isPostfixJSDocType(typeNode))
    return body;
  const checkFile = ts.createSourceFile("", `type _ = (${body});`, ts.ScriptTarget.Latest, false);
  const checkStmt = checkFile.statements[0];
  if (checkStmt != null && ts.isTypeAliasDeclaration(checkStmt) && ts.isParenthesizedTypeNode(checkStmt.type))
    return body;
  // `(ident?)` parses as an optional function parameter, so wrap the inner operand before `?`
  const innerEnd = typeNode.type.end - (typeNode.getStart(sourceFile) - start);
  return `(${text.slice(start, innerEnd)})${text.slice(innerEnd, end)}`;
}

function hasOpenEndedRightmostType(typeNode: ts.TypeNode): boolean {
  let current: ts.TypeNode = typeNode;
  while (true) {
    if (ts.isInferTypeNode(current))
      return current.typeParameter.constraint != null;
    if (ts.isTypePredicateNode(current))
      return current.type != null;
    if (ts.isJSDocNullableType(current) && !isPostfixJSDocType(current))
      return true;
    if (ts.isTypeOperatorNode(current) || (ts.isJSDocNonNullableType(current) && !isPostfixJSDocType(current))) {
      current = current.type;
      continue;
    }
    if (ts.isUnionTypeNode(current) || ts.isIntersectionTypeNode(current)) {
      if (current.types.length === 0)
        return false;
      current = current.types[current.types.length - 1];
      continue;
    }
    return false;
  }
}

function isPostfixJSDocType(node: ts.JSDocNullableType | ts.JSDocNonNullableType): boolean {
  return node.type != null && node.type.end < node.end;
}

const THIS_KEYWORD_FOLLOWED_REGEX = /\bthis\b[\s/*]/;
const ID_CONTINUE_OR_DOLLAR = /[\p{ID_Continue}$]/u;

function isIdContinueOrDollarCodePoint(codePoint: number): boolean {
  if (codePoint < 0x80) {
    return (codePoint >= 0x30 && codePoint <= 0x39)
      || (codePoint >= 0x41 && codePoint <= 0x5a)
      || (codePoint >= 0x61 && codePoint <= 0x7a)
      || codePoint === 0x5f
      || codePoint === 0x24;
  }
  return ID_CONTINUE_OR_DOLLAR.test(String.fromCodePoint(codePoint));
}

function startsWithIdentifierBoundary(text: string, start: number): boolean {
  if (text.startsWith("\\u", start))
    return true;
  const codePoint = text.codePointAt(start);
  return codePoint != null && isIdContinueOrDollarCodePoint(codePoint);
}

function endsWithIdentifierBoundary(text: string, end: number): boolean {
  const lastCodeUnit = text.charCodeAt(end - 1);
  if (lastCodeUnit === CharCodes.CLOSE_BRACE && endsWithBracedUnicodeEscape(text, end))
    return true;

  let codePoint: number;
  if (lastCodeUnit >= 0xdc00 && lastCodeUnit <= 0xdfff && end >= 2) {
    const prevCodeUnit = text.charCodeAt(end - 2);
    codePoint = prevCodeUnit >= 0xd800 && prevCodeUnit <= 0xdbff
      ? text.codePointAt(end - 2)!
      : lastCodeUnit;
  } else {
    codePoint = lastCodeUnit;
  }
  return isIdContinueOrDollarCodePoint(codePoint);
}

function endsWithBracedUnicodeEscape(text: string, end: number): boolean {
  let i = end - 2;
  let hasHexDigit = false;
  while (i >= 0 && isHexDigitCharCode(text.charCodeAt(i))) {
    hasHexDigit = true;
    i--;
  }
  return hasHexDigit && i >= 2 && text.charCodeAt(i) === CharCodes.OPEN_BRACE
    && text[i - 1] === "u"
    && text[i - 2] === "\\";
}

function isHexDigitCharCode(charCode: number): boolean {
  return (charCode >= 0x30 && charCode <= 0x39)
    || (charCode >= 0x41 && charCode <= 0x46)
    || (charCode >= 0x61 && charCode <= 0x66);
}

function endsWithLineBreak(text: string) {
  return text.length > 0 && isLineBreakCharCode(text.charCodeAt(text.length - 1));
}
