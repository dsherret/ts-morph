import { StringUtils, SyntaxKind, ts } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { Node } from "../../compiler";
import { CharCodes } from "../../utils";
import { findCompilerChildIndex } from "./findCompilerChildIndex";

const SEMICOLON = ";".charCodeAt(0);
const LINE_SEPARATOR = 0x2028;
const PARAGRAPH_SEPARATOR = 0x2029;

/**
 * Gets the indentation level of a node, avoiding expensive LanguageService re-parses for common AST layouts.
 */
export function getFastIndentationLevel(node: Node): number {
  return tryGetFastIndentationLevel(node) ?? node.getIndentationLevel();
}

/**
 * Gets the child indentation level of a node, avoiding expensive LanguageService re-parses for common AST layouts.
 */
export function getFastChildIndentationLevel(node: Node): number {
  if (node.compilerNode.kind === SyntaxKind.SourceFile)
    return 0;
  const level = tryGetFastIndentationLevel(node);
  return level != null ? level + 1 : node.getChildIndentationLevel();
}

/**
 * Gets the indentation text of a node using the fast indentation calculation.
 */
export function getFastIndentationText(node: Node): string {
  const indentText = node._context.manipulationSettings.getIndentationText();
  return indentText.repeat(getFastIndentationLevel(node));
}

/**
 * Gets the child indentation text of a node using the fast indentation calculation.
 */
export function getFastChildIndentationText(node: Node): string {
  const indentText = node._context.manipulationSettings.getIndentationText();
  return indentText.repeat(getFastChildIndentationLevel(node));
}

/**
 * Gets a writer configured with the node's child indentation level.
 */
export function getWriterWithFastChildIndentation(node: Node): CodeBlockWriter {
  const writer = node._getWriter();
  writer.setIndentationLevel(getFastChildIndentationLevel(node));
  return writer;
}

function tryGetFastIndentationLevel(node: Node): number | undefined {
  const compilerNode = node.compilerNode;
  const kind = compilerNode.kind;

  if (kind === SyntaxKind.SourceFile)
    return 0;

  // subclasses with custom getIndentationLevel overrides
  if (
    kind === SyntaxKind.ImportAttributes
    || kind === SyntaxKind.ObjectBindingPattern
    || kind === SyntaxKind.ArrayBindingPattern
    || kind === SyntaxKind.CaseBlock
    || kind === SyntaxKind.CaseClause
    || kind === SyntaxKind.DefaultClause
  ) {
    return undefined;
  }

  const compilerSourceFile = node._sourceFile.compilerNode;
  const parent = compilerNode.parent;
  if (parent == null)
    return undefined;

  const text = compilerSourceFile.text;
  const indentSize = node._context.manipulationSettings.getIndentationText().length;

  // require error-free syntax so preceding nodes are guaranteed completed in SmartIndenter
  const parseDiagnostics = (compilerSourceFile as { parseDiagnostics?: ReadonlyArray<ts.Diagnostic> }).parseDiagnostics;
  if (
    parseDiagnostics == null
    || parseDiagnostics.length > 0
    || (compilerSourceFile.flags & (ts.NodeFlags.ThisNodeHasError | ts.NodeFlags.ThisNodeOrAnySubNodesHasError)) !== 0
  ) {
    return undefined;
  }

  // object literal expressions always use block indentation when a preceding token exists
  if (kind === SyntaxKind.ObjectLiteralExpression) {
    const pos = compilerNode.getStart(compilerSourceFile);
    if (pos < text.length && text.charCodeAt(pos) === CharCodes.OPEN_BRACE && parent.getStart(compilerSourceFile) < pos)
      return getLineIndentColumn(text, pos, indentSize) / indentSize;
    return undefined;
  }

  // direct top-level statement in SourceFile
  if (parent === compilerSourceFile) {
    const statements = compilerSourceFile.statements;
    const stmtIndex = findCompilerChildIndex(statements, compilerNode);
    if (stmtIndex === -1)
      return undefined;
    if (stmtIndex === 0)
      return 0;
    if (isCompletedTopLevelStatement(statements[stmtIndex - 1], text))
      return 0;
    return undefined;
  }

  // direct member of a top-level ClassDeclaration or direct statement of a top-level ModuleBlock
  if (parent.kind === SyntaxKind.ClassDeclaration && parent.parent === compilerSourceFile && ts.isClassElement(compilerNode)) {
    const classDecl = parent as ts.ClassDeclaration;
    if (classDecl.members.length === 0 || compilerNode.pos < classDecl.members.pos)
      return undefined;
    const pos = compilerNode.getStart(compilerSourceFile);
    if (pos >= text.length)
      return undefined;
    const firstCh = text.charCodeAt(pos);
    if (firstCh === CharCodes.OPEN_BRACE || firstCh === CharCodes.CLOSE_BRACE)
      return undefined;
    const classStart = parent.getStart(compilerSourceFile);
    const delta = hasNewLineBetween(text, classStart, pos) ? indentSize : 0;
    return (getLineIndentColumn(text, classStart, indentSize) + delta) / indentSize;
  }

  if (parent.kind === SyntaxKind.ModuleBlock && kind !== SyntaxKind.SyntaxList) {
    let outerModule: ts.Node = parent.parent;
    while (outerModule != null && outerModule.kind === SyntaxKind.ModuleDeclaration && outerModule.parent?.kind === SyntaxKind.ModuleDeclaration)
      outerModule = outerModule.parent;
    if (outerModule == null || outerModule.parent !== compilerSourceFile)
      return undefined;

    const moduleStatements = (parent as ts.ModuleBlock).statements;
    const stmtIndex = findCompilerChildIndex(moduleStatements, compilerNode);
    if (stmtIndex === -1)
      return undefined;
    if (stmtIndex > 0 && isControlFlowEndingStatementKind(moduleStatements[stmtIndex - 1].kind))
      return undefined;

    const pos = compilerNode.getStart(compilerSourceFile);
    if (pos >= text.length)
      return undefined;
    const firstCh = text.charCodeAt(pos);
    if (firstCh === CharCodes.OPEN_BRACE || firstCh === CharCodes.CLOSE_BRACE)
      return undefined;
    const moduleStart = outerModule.getStart(compilerSourceFile);
    const blockStart = parent.getStart(compilerSourceFile);
    if (hasNewLineBetween(text, moduleStart, blockStart))
      return undefined;
    const moduleIndentColumn = getLineIndentColumn(text, moduleStart, indentSize, /* rejectMixedSpaceTab */ true);
    if (moduleIndentColumn == null)
      return undefined;
    const delta = hasNewLineBetween(text, blockStart, pos) ? indentSize : 0;
    return (moduleIndentColumn + delta) / indentSize;
  }

  return undefined;
}

function isCompletedTopLevelStatement(stmt: ts.Statement, text: string): boolean {
  if (stmt.end <= stmt.pos)
    return false;
  const lastCh = text.charCodeAt(stmt.end - 1);
  if (lastCh === CharCodes.CLOSE_BRACE) {
    switch (stmt.kind) {
      case SyntaxKind.ClassDeclaration:
      case SyntaxKind.InterfaceDeclaration:
      case SyntaxKind.EnumDeclaration:
      case SyntaxKind.Block:
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.ModuleDeclaration:
        return true;
      default:
        return false;
    }
  }
  if (lastCh === SEMICOLON) {
    switch (stmt.kind) {
      case SyntaxKind.VariableStatement:
      case SyntaxKind.TypeAliasDeclaration:
      case SyntaxKind.ImportDeclaration:
      case SyntaxKind.ExportDeclaration:
      case SyntaxKind.ExpressionStatement:
      case SyntaxKind.EmptyStatement:
      case SyntaxKind.ImportEqualsDeclaration:
      case SyntaxKind.ExportAssignment:
        return true;
      default:
        return false;
    }
  }
  return false;
}

function isControlFlowEndingStatementKind(kind: SyntaxKind): boolean {
  return kind === SyntaxKind.ThrowStatement
    || kind === SyntaxKind.ReturnStatement
    || kind === SyntaxKind.BreakStatement
    || kind === SyntaxKind.ContinueStatement;
}

function getLineIndentColumn(text: string, pos: number, tabSize: number, rejectMixedSpaceTab?: false): number;
function getLineIndentColumn(text: string, pos: number, tabSize: number, rejectMixedSpaceTab: true): number | undefined;
function getLineIndentColumn(text: string, pos: number, tabSize: number, rejectMixedSpaceTab = false): number | undefined {
  let lineStart = pos;
  while (lineStart > 0) {
    const ch = text.charCodeAt(lineStart - 1);
    if (ch === CharCodes.NEWLINE || ch === CharCodes.CARRIAGE_RETURN || ch === LINE_SEPARATOR || ch === PARAGRAPH_SEPARATOR)
      break;
    lineStart--;
  }

  let column = 0;
  for (let i = lineStart; i < pos; i++) {
    const ch = text.charCodeAt(i);
    if (ch === CharCodes.SPACE || ch === 0x0B || ch === 0x0C)
      column++;
    else if (ch === CharCodes.TAB) {
      if (rejectMixedSpaceTab && column % tabSize !== 0)
        return undefined;
      column += tabSize + (column % tabSize);
    } else if (ch > 127 && StringUtils.isWhitespaceCharCode(ch))
      column++;
    else
      break;
  }
  return column;
}

function hasNewLineBetween(text: string, start: number, end: number): boolean {
  for (let i = start; i < end; i++) {
    const ch = text.charCodeAt(i);
    if (ch === CharCodes.NEWLINE || ch === CharCodes.CARRIAGE_RETURN || ch === LINE_SEPARATOR || ch === PARAGRAPH_SEPARATOR)
      return true;
  }
  return false;
}
