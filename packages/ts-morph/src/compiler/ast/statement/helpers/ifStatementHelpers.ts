import { errors, SyntaxKind, ts } from "@ts-morph/common";
import {
  endsWithSingleLineComment,
  getPosAtEndOfPreviousLine,
  insertElseIfBeforeTrailingElse,
  insertIntoNodeRangeAllowingTrailingCommentSplit,
  insertIntoParentTextRange,
  replaceNodePreservingChild,
} from "../../../../manipulation";
import { WriterFunction } from "../../../../types";
import { CharCodes, getTextFromStringOrWriter } from "../../../../utils";
import { Node } from "../../common";
import { hasLineBreakInRange, hasNewLineInRange } from "../../general/helpers/whitespaceHelpers";
import type { IfStatement } from "../IfStatement";
import type { Statement } from "../Statement";

type ProbeWrapperKind = "none" | "module" | "function";

interface StatementTerminationInfo {
  needsSeparatorBeforeSameLineCode: boolean;
  canAbsorbFollowingSemicolon: boolean;
  canAsiContinueAcrossNewLine: boolean;
  statementEndInText: number;
}

interface ParsedStatementResult {
  statement: ts.Statement;
  termination: StatementTerminationInfo;
}

/** Gets if the node ends where the then statement of an outer if statement with an else ends (ex. `if (a) if (b) x; else y; else z;`). */
export function isFollowedByOuterElse(node: ts.Node): boolean {
  let parent = node.parent;
  while (parent != null) {
    if (ts.isIfStatement(parent) && parent.thenStatement === node && parent.elseStatement != null)
      return true;
    if (parent.end !== node.end)
      return false;
    node = parent;
    parent = node.parent;
  }
  return false;
}

export function setIfThenStatement(ifStatement: IfStatement, textOrWriterFunction: string | WriterFunction) {
  const thenStatement = ifStatement.getThenStatement();
  const thenLineIndent = getLineIndentation(thenStatement);
  const rawText = printWithQueuedIndent(ifStatement, textOrWriterFunction, thenLineIndent);
  errors.throwIfWhitespaceOrNotString(rawText, "textOrWriterFunction");

  const text = rawText.trim();
  const parsed = parseAndValidateSingleStatement(text, ifStatement);

  const elseStatement = ifStatement.getElseStatement();
  if (elseStatement != null && endsWithOpenIfStatement(parsed.statement)) {
    throw new errors.InvalidOperationError(
      "Cannot set the then statement because this if statement's else clause would belong to the new statement.",
    );
  }

  if (text === thenStatement.getText())
    return;

  const closeParen = ifStatement.getFirstChildByKindOrThrow(SyntaxKind.CloseParenToken);
  const thenStart = thenStatement.getStart();
  const thenEnd = thenStatement.getEnd();
  const needsLeadingSpace = closeParen.getEnd() === thenStart;

  const fullText = ifStatement._sourceFile.getFullText();
  const newLine = ifStatement._context.manipulationSettings.getNewLineKindAsString();
  const ifIndent = getLineIndentation(ifStatement);
  const leadingSpace = needsLeadingSpace ? " " : "";

  if (elseStatement != null) {
    const elseKeyword = elseStatement.getPreviousSiblingIfKindOrThrow(SyntaxKind.ElseKeyword);
    const { suffix, replaceEnd } = getBeforeElseSuffix(
      text,
      parsed.termination,
      fullText,
      thenEnd,
      elseKeyword,
      ifIndent,
      newLine,
      false,
    );
    insertIntoParentTextRange({
      parent: ifStatement,
      insertPos: thenStart,
      newText: `${leadingSpace}${text}${suffix}`,
      replacing: {
        textLength: replaceEnd - thenStart,
        nodes: [thenStatement],
      },
    });
    return;
  }

  const { text: finalText, trailingSep, replaceEnd } = applyTrailingTermination(text, parsed.termination, fullText, thenEnd, ifIndent, newLine);
  insertIntoIfStatement(ifStatement, thenStart, replaceEnd, `${leadingSpace}${finalText}${trailingSep}`, fullText, trailingSep.length > 0, [thenStatement]);
}

export function setIfElseStatement(ifStatement: IfStatement, textOrWriterFunction: string | WriterFunction) {
  const existingElse = ifStatement.getElseStatement();
  const fullText = ifStatement._sourceFile.getFullText();
  const newLine = ifStatement._context.manipulationSettings.getNewLineKindAsString();
  const ifIndent = getLineIndentation(ifStatement);

  if (existingElse != null) {
    const elseLineIndent = getLineIndentation(existingElse);
    const rawText = printWithQueuedIndent(ifStatement, textOrWriterFunction, elseLineIndent);
    errors.throwIfWhitespaceOrNotString(rawText, "textOrWriterFunction");

    const text = rawText.trim();
    const parsed = parseAndValidateSingleStatement(text, ifStatement);

    if (isFollowedByOuterElse(ifStatement.compilerNode) && endsWithOpenIfStatement(parsed.statement)) {
      throw new errors.InvalidOperationError(
        "Cannot set the else statement because an outer else would belong to the new statement.",
      );
    }

    if (text === existingElse.getText())
      return;

    const elseKeyword = existingElse.getPreviousSiblingIfKindOrThrow(SyntaxKind.ElseKeyword);
    const elseStart = existingElse.getStart();
    const elseEnd = existingElse.getEnd();
    const leadingSpace = elseKeyword.getEnd() === elseStart ? " " : "";

    const { text: finalText, trailingSep, replaceEnd } = applyTrailingTermination(text, parsed.termination, fullText, elseEnd, ifIndent, newLine);
    insertIntoIfStatement(ifStatement, elseStart, replaceEnd, `${leadingSpace}${finalText}${trailingSep}`, fullText, trailingSep.length > 0, [existingElse]);
    return;
  }

  const thenStatement = ifStatement.getThenStatement();
  const closeParen = ifStatement.getFirstChildByKindOrThrow(SyntaxKind.CloseParenToken);
  const indentUnit = ifStatement._context.manipulationSettings.getIndentationText();
  const isThenOnNextLine = hasNewLineInRange(fullText, closeParen.getEnd(), thenStatement.getStart());
  const isNextLineUnbraced = isThenOnNextLine && !Node.isBlock(thenStatement);

  const { text, bodyPrefix, termination } = parseAndFormatBranchStatement({
    contextNode: ifStatement,
    textOrWriterFunction,
    paramName: "textOrWriterFunction",
    baseIndent: ifIndent,
    indentUnit,
    newLine,
    isNextLineUnbraced,
    allowInlineIf: true,
  });

  if (endsWithOpenIfStatement(thenStatement.compilerNode)) {
    throw new errors.InvalidOperationError(
      "Cannot add an else statement because it would belong to an inner if statement.",
    );
  }

  const { endPos: insertPos, endsWithLineComment } = getSameLineTrailingCommentInfo(thenStatement);
  const thenNeedsNewLine = getStatementTerminationInfo(thenStatement.compilerNode, fullText, 0).needsSeparatorBeforeSameLineCode;
  const putElseOnNewLine = isThenOnNextLine || endsWithLineComment || thenNeedsNewLine;
  const elsePrefix = putElseOnNewLine ? newLine + ifIndent : " ";

  const { text: finalText, trailingSep, replaceEnd } = applyTrailingTermination(text, termination, fullText, insertPos, ifIndent, newLine);
  insertIntoIfStatement(ifStatement, insertPos, replaceEnd, `${elsePrefix}else${bodyPrefix}${finalText}${trailingSep}`, fullText, trailingSep.length > 0);
}

export function addElseIfStatement(
  ifStatement: IfStatement,
  expression: string | WriterFunction,
  thenStatement: string | WriterFunction,
): IfStatement {
  let lastIfCompilerNode = ifStatement.compilerNode;
  while (lastIfCompilerNode.elseStatement != null && ts.isIfStatement(lastIfCompilerNode.elseStatement))
    lastIfCompilerNode = lastIfCompilerNode.elseStatement;
  const lastIf = lastIfCompilerNode === ifStatement.compilerNode
    ? ifStatement
    : ifStatement._getNodeFromCompilerNode(lastIfCompilerNode);

  const fullText = ifStatement._sourceFile.getFullText();
  const newLine = ifStatement._context.manipulationSettings.getNewLineKindAsString();
  const indentUnit = ifStatement._context.manipulationSettings.getIndentationText();
  const baseIndent = getLineIndentation(lastIf);
  const lastThen = lastIf.getThenStatement();
  const lastCloseParen = lastIf.getFirstChildByKindOrThrow(SyntaxKind.CloseParenToken);
  const isThenOnNextLine = hasNewLineInRange(fullText, lastCloseParen.getEnd(), lastThen.getStart());
  const isNextLineUnbraced = isThenOnNextLine && !Node.isBlock(lastThen);

  const rawExpr = printWithQueuedIndent(ifStatement, expression, baseIndent);
  errors.throwIfWhitespaceOrNotString(rawExpr, "expression");
  let exprText = rawExpr.trim();
  if (endsWithSingleLineComment(exprText))
    exprText += newLine + baseIndent;
  validateConditionExpression(exprText, lastIf);

  const { text: thenText, bodyPrefix: thenPrefix, statement: parsedThen, termination: thenTermination } = parseAndFormatBranchStatement({
    contextNode: lastIf,
    textOrWriterFunction: thenStatement,
    paramName: "thenStatement",
    baseIndent,
    indentUnit,
    newLine,
    isNextLineUnbraced,
    allowInlineIf: false,
  });

  const trailingElse = lastIf.getElseStatement();
  const { endPos: insertPos, endsWithLineComment } = getSameLineTrailingCommentInfo(lastThen);
  const lastThenNeedsNewLine = getStatementTerminationInfo(lastThen.compilerNode, fullText, 0).needsSeparatorBeforeSameLineCode;

  if (trailingElse == null) {
    if (endsWithOpenIfStatement(lastThen.compilerNode)) {
      throw new errors.InvalidOperationError(
        "Cannot add an else-if statement because it would belong to an inner if statement.",
      );
    }

    const putElseOnNewLine = isThenOnNextLine || endsWithLineComment || lastThenNeedsNewLine;
    const elsePrefix = putElseOnNewLine ? newLine + baseIndent : " ";
    const { text: finalThenText, trailingSep, replaceEnd } = applyTrailingTermination(thenText, thenTermination, fullText, insertPos, baseIndent, newLine);
    insertIntoIfStatement(
      lastIf,
      insertPos,
      replaceEnd,
      `${elsePrefix}else if (${exprText})${thenPrefix}${finalThenText}${trailingSep}`,
      fullText,
      trailingSep.length > 0,
    );

    return lastIf.getElseStatementOrThrow() as IfStatement;
  }

  if (endsWithOpenIfStatement(parsedThen)) {
    throw new errors.InvalidOperationError(
      "Cannot add an else-if statement because the trailing else clause would belong to the new then statement.",
    );
  }

  const elseKeyword = trailingElse.getPreviousSiblingIfKindOrThrow(SyntaxKind.ElseKeyword);
  const elseOnSameLine = !hasNewLineInRange(fullText, insertPos, elseKeyword.getStart());
  const hasLeadingElseComments = elseKeyword.getLeadingCommentRanges().length > 0;
  const putElseIfOnNewLine = isThenOnNextLine
    || endsWithLineComment
    || lastThenNeedsNewLine
    || (!elseOnSameLine && !hasLeadingElseComments);
  const elsePrefix = putElseIfOnNewLine ? newLine + baseIndent : " ";

  const { suffix, replaceEnd } = getBeforeElseSuffix(
    thenText,
    thenTermination,
    fullText,
    insertPos,
    elseKeyword,
    baseIndent,
    newLine,
    true,
  );

  insertElseIfBeforeTrailingElse({
    ifStatement: lastIf,
    insertPos,
    replacingLength: replaceEnd - insertPos,
    newText: `${elsePrefix}else if (${exprText})${thenPrefix}${thenText}${suffix}`,
  });

  return lastIf.getElseStatementOrThrow() as IfStatement;
}

export function removeIfStatementBlock(ifStatement: IfStatement): Statement | undefined {
  const elseStatement = ifStatement.getElseStatement();
  if (elseStatement == null) {
    ifStatement.remove();
    return undefined;
  }

  const sourceFile = ifStatement._sourceFile;
  const fullText = sourceFile.getFullText();

  if (ifStatement.isElseIf()) {
    const parentIf = ifStatement.getParentOrThrow() as IfStatement;
    const parentThen = parentIf.getThenStatement();
    const parentElseKeyword = ifStatement.getPreviousSiblingIfKindOrThrow(SyntaxKind.ElseKeyword);
    const thisThen = ifStatement.getThenStatement();
    const thisElseKeyword = elseStatement.getPreviousSiblingIfKindOrThrow(SyntaxKind.ElseKeyword);
    const parentIndent = getLineIndentation(parentIf);
    const thisElseIndent = getLineIndentation(thisElseKeyword);
    const needsDedent = thisElseIndent.length > parentIndent.length && thisElseIndent.startsWith(parentIndent);
    const extraIndent = needsDedent ? thisElseIndent.slice(parentIndent.length) : "";

    const parentElseLeading = parentElseKeyword.getLeadingCommentRanges();
    const thisElseLeading = thisElseKeyword.getLeadingCommentRanges();
    const newLine = ifStatement._context.manipulationSettings.getNewLineKindAsString();

    let start: number;
    let end: number;
    let newText: string;

    if (thisElseLeading.length > 0) {
      start = getSameLineTrailingCommentInfo(parentThen).endPos;
      const commentLineBreakPos = getPosAtEndOfPreviousLine(fullText, thisElseLeading[0].getPos());
      if (needsDedent) {
        end = elseStatement.getEnd();
        newText = dedentSubsequentLines(fullText.substring(commentLineBreakPos, end), extraIndent, sourceFile, commentLineBreakPos);
      } else {
        end = commentLineBreakPos;
        newText = "";
      }
    } else if (parentElseLeading.length > 0) {
      const { endPos, endsWithLineComment } = getSameLineTrailingCommentInfo(parentThen);
      start = endPos;
      const parentCloseParen = parentIf.getFirstChildByKindOrThrow(SyntaxKind.CloseParenToken);
      const parentThenNeedsNewLine = getStatementTerminationInfo(parentThen.compilerNode, fullText, 0).needsSeparatorBeforeSameLineCode;
      const putElseOnNewLine = endsWithLineComment
        || hasNewLineInRange(fullText, parentCloseParen.getEnd(), parentThen.getStart())
        || parentThenNeedsNewLine
        || hasNewLineInRange(fullText, thisThen.getEnd(), thisElseKeyword.getStart());
      const separator = putElseOnNewLine ? newLine + parentIndent : " ";

      if (needsDedent) {
        end = elseStatement.getEnd();
        newText = separator + dedentSubsequentLines(
          fullText.substring(thisElseKeyword.getStart(), end),
          extraIndent,
          sourceFile,
          thisElseKeyword.getStart(),
        );
      } else {
        end = thisElseKeyword.getStart();
        newText = separator;
      }
    } else if (needsDedent) {
      start = parentElseKeyword.getStart();
      end = elseStatement.getEnd();
      newText = dedentSubsequentLines(
        fullText.substring(thisElseKeyword.getStart(), end),
        extraIndent,
        sourceFile,
        thisElseKeyword.getStart(),
      );
    } else {
      start = parentElseKeyword.getStart();
      end = thisElseKeyword.getStart();
      newText = "";
    }

    return replaceNodePreservingChild({
      node: ifStatement,
      childToPreserve: elseStatement,
      start,
      end,
      newText,
      discardPreservedLeadingJsDocs: false,
    }) as Statement;
  }

  const thisIndent = getLineIndentation(ifStatement);
  const elseIndent = getLineIndentation(elseStatement);
  const elseStart = elseStatement.getStart();
  let promotedText = fullText.substring(elseStart, elseStatement.getEnd());

  if (
    hasNewLineInRange(fullText, ifStatement.getStart(), elseStart)
    && elseIndent.length > thisIndent.length
    && elseIndent.startsWith(thisIndent)
  ) {
    const extraIndent = elseIndent.slice(thisIndent.length);
    promotedText = dedentSubsequentLines(promotedText, extraIndent, sourceFile, elseStart);
  }

  return replaceNodePreservingChild({
    node: ifStatement,
    childToPreserve: elseStatement,
    start: ifStatement.getStart(),
    end: ifStatement.getEnd(),
    newText: promotedText,
    discardPreservedLeadingJsDocs: true,
  }) as Statement;
}

function parseAndFormatBranchStatement(opts: {
  contextNode: Node;
  textOrWriterFunction: string | WriterFunction;
  paramName: string;
  baseIndent: string;
  indentUnit: string;
  newLine: string;
  isNextLineUnbraced: boolean;
  allowInlineIf: boolean;
}): { text: string; bodyPrefix: string; statement: ts.Statement; termination: StatementTerminationInfo } {
  const { contextNode, textOrWriterFunction, paramName, baseIndent, indentUnit, newLine, isNextLineUnbraced, allowInlineIf } = opts;
  if (isNextLineUnbraced) {
    const rawUnindented = getTextFromStringOrWriter(contextNode._getWriter(), textOrWriterFunction);
    errors.throwIfWhitespaceOrNotString(rawUnindented, paramName);

    const unindentedText = rawUnindented.trim();
    const initialParsed = parseAndValidateSingleStatement(unindentedText, contextNode);
    const keepInline = ts.isBlock(initialParsed.statement) || (allowInlineIf && ts.isIfStatement(initialParsed.statement));
    const targetIndent = keepInline ? baseIndent : baseIndent + indentUnit;
    const text = reindentText(contextNode, unindentedText, targetIndent);
    const parsed = text === unindentedText ? initialParsed : parseAndValidateSingleStatement(text, contextNode);
    return {
      text,
      bodyPrefix: keepInline ? " " : newLine + targetIndent,
      statement: parsed.statement,
      termination: parsed.termination,
    };
  }

  const rawText = printWithQueuedIndent(contextNode, textOrWriterFunction, baseIndent);
  errors.throwIfWhitespaceOrNotString(rawText, paramName);
  const text = rawText.trim();
  const parsed = parseAndValidateSingleStatement(text, contextNode);
  return {
    text,
    bodyPrefix: " ",
    statement: parsed.statement,
    termination: parsed.termination,
  };
}

function parseAndValidateSingleStatement(text: string, contextNode: Node): ParsedStatementResult {
  const { kind, prefix, suffix } = getStatementProbeWrapper(contextNode);
  const scriptKind = contextNode._sourceFile.getScriptKind();
  const probeText = `${prefix}${text}${suffix}`;
  const sourceFile = ts.createSourceFile("", probeText, ts.ScriptTarget.Latest, false, scriptKind);
  const statements = getProbeStatements(sourceFile, kind);

  if (statements.length === 0)
    throw new errors.InvalidOperationError("Expected a single statement.");
  if (statements.length > 1)
    throw new errors.InvalidOperationError("Expected a single statement. Wrap multiple statements in a block.");
  if (getParseDiagnosticCount(sourceFile) > 0)
    throw new errors.InvalidOperationError("Expected a valid single statement.");

  const statement = statements[0];
  return {
    statement,
    termination: getStatementTerminationInfo(statement, probeText, prefix.length),
  };
}

function validateConditionExpression(exprText: string, contextNode: Node) {
  const { kind, prefix, suffix } = getStatementProbeWrapper(contextNode);
  const scriptKind = contextNode._sourceFile.getScriptKind();
  const sourceFile = ts.createSourceFile("", `${prefix}if (${exprText}) ;${suffix}`, ts.ScriptTarget.Latest, false, scriptKind);
  const statements = getProbeStatements(sourceFile, kind);

  if (
    getParseDiagnosticCount(sourceFile) > 0
    || statements.length !== 1
    || !ts.isIfStatement(statements[0])
    || statements[0].elseStatement != null
    || !ts.isEmptyStatement(statements[0].thenStatement)
  ) {
    throw new errors.InvalidOperationError("Expected a valid condition expression.");
  }
}

function endsWithOpenIfStatement(statement: ts.Statement): boolean {
  let current: ts.Statement = statement;
  while (true) {
    if (ts.isIfStatement(current)) {
      if (current.elseStatement == null)
        return true;
      current = current.elseStatement;
      continue;
    }
    if (
      ts.isWhileStatement(current)
      || ts.isForStatement(current)
      || ts.isForInStatement(current)
      || ts.isForOfStatement(current)
      || ts.isWithStatement(current)
      || ts.isLabeledStatement(current)
    ) {
      current = current.statement;
      continue;
    }
    return false;
  }
}

function getStatementTerminationInfo(statement: ts.Statement, sourceText: string, textOffset: number): StatementTerminationInfo {
  const leaf = getTrailingLeafStatement(statement);
  const statementEndInText = statement.end - textOffset;

  if (isSelfDelimitedStatement(leaf)) {
    return {
      needsSeparatorBeforeSameLineCode: false,
      canAbsorbFollowingSemicolon: false,
      canAsiContinueAcrossNewLine: false,
      statementEndInText,
    };
  }

  const hasExplicitSemicolon = leaf.end > 0 && sourceText[leaf.end - 1] === ";";
  if (hasExplicitSemicolon) {
    return {
      needsSeparatorBeforeSameLineCode: false,
      canAbsorbFollowingSemicolon: false,
      canAsiContinueAcrossNewLine: false,
      statementEndInText,
    };
  }

  if (ts.isDoStatement(leaf)) {
    return {
      needsSeparatorBeforeSameLineCode: false,
      canAbsorbFollowingSemicolon: true,
      canAsiContinueAcrossNewLine: false,
      statementEndInText,
    };
  }

  const canAsiContinueAcrossNewLine = !ts.isBreakStatement(leaf)
    && !ts.isContinueStatement(leaf)
    && !ts.isDebuggerStatement(leaf)
    && !(ts.isReturnStatement(leaf) && leaf.expression == null);

  return {
    needsSeparatorBeforeSameLineCode: true,
    canAbsorbFollowingSemicolon: true,
    canAsiContinueAcrossNewLine,
    statementEndInText,
  };
}

function getTrailingLeafStatement(statement: ts.Statement): ts.Statement {
  let current = statement;
  while (true) {
    if (ts.isIfStatement(current)) {
      current = current.elseStatement ?? current.thenStatement;
      continue;
    }
    if (
      ts.isWhileStatement(current)
      || ts.isForStatement(current)
      || ts.isForInStatement(current)
      || ts.isForOfStatement(current)
      || ts.isWithStatement(current)
      || ts.isLabeledStatement(current)
    ) {
      current = current.statement;
      continue;
    }
    return current;
  }
}

function isSelfDelimitedStatement(statement: ts.Statement): boolean {
  if (
    ts.isBlock(statement)
    || ts.isEmptyStatement(statement)
    || ts.isSwitchStatement(statement)
    || ts.isTryStatement(statement)
    || ts.isClassDeclaration(statement)
    || ts.isEnumDeclaration(statement)
    || ts.isInterfaceDeclaration(statement)
  ) {
    return true;
  }

  if (ts.isFunctionDeclaration(statement))
    return statement.body != null;

  if (ts.isModuleDeclaration(statement)) {
    let body: ts.ModuleBody | ts.JSDocNamespaceDeclaration | undefined = statement.body;
    while (body != null && ts.isModuleDeclaration(body))
      body = body.body;
    return body != null && ts.isModuleBlock(body);
  }

  return false;
}

function getBeforeElseSuffix(
  text: string,
  termination: StatementTerminationInfo,
  fullText: string,
  insertPos: number,
  elseKeyword: Node,
  indent: string,
  newLine: string,
  addSpaceWhenTightToElse: boolean,
): { suffix: string; replaceEnd: number } {
  const elseStart = elseKeyword.getStart();
  const elseOnSameLine = !hasNewLineInRange(fullText, insertPos, elseStart);
  if (elseOnSameLine) {
    if (endsWithSingleLineComment(text) || termination.needsSeparatorBeforeSameLineCode) {
      return {
        suffix: newLine + indent,
        replaceEnd: skipHorizontalSpacesForward(fullText, insertPos, elseStart),
      };
    }
    if (addSpaceWhenTightToElse && insertPos === elseStart)
      return { suffix: " ", replaceEnd: insertPos };
    return { suffix: "", replaceEnd: insertPos };
  }

  if (endsWithSingleLineComment(text) && hasNonLineCommentTokenOnSameLineAfter(fullText, insertPos)) {
    return {
      suffix: newLine + indent,
      replaceEnd: skipHorizontalSpacesForward(fullText, insertPos, fullText.length),
    };
  }

  return { suffix: "", replaceEnd: insertPos };
}

function applyTrailingTermination(
  text: string,
  termination: StatementTerminationInfo,
  fullText: string,
  pos: number,
  indent: string,
  newLine: string,
): { text: string; trailingSep: string; replaceEnd: number } {
  const nextToken = getNextTokenAfterPos(fullText, pos);
  let terminatedWithSemicolon = false;

  if (nextToken != null) {
    const needsSemicolon = (nextToken.char === ";" && termination.canAbsorbFollowingSemicolon)
      || (isAsiContinuationToken(nextToken.char, nextToken.nextChar) && termination.canAsiContinueAcrossNewLine);
    if (needsSemicolon) {
      text = `${text.slice(0, termination.statementEndInText)};${text.slice(termination.statementEndInText)}`;
      terminatedWithSemicolon = true;
    }
  }

  let trailingSep = "";
  if (endsWithSingleLineComment(text)) {
    if (hasNonLineCommentTokenOnSameLineAfter(fullText, pos))
      trailingSep = newLine + indent;
  } else if (!terminatedWithSemicolon && termination.needsSeparatorBeforeSameLineCode) {
    if (nextToken != null && nextToken.onSameLine && nextToken.char !== "}")
      trailingSep = newLine + indent;
  }

  const replaceEnd = trailingSep.length > 0 ? skipHorizontalSpacesForward(fullText, pos, fullText.length) : pos;
  return { text, trailingSep, replaceEnd };
}

function insertIntoIfStatement(
  parent: IfStatement,
  insertPos: number,
  replaceEnd: number,
  newText: string,
  fullText: string,
  hasTrailingNewLine: boolean,
  replacingNodes?: Node[],
) {
  const maySplitTrailingComment = hasTrailingNewLine && fullText[replaceEnd] === "/" && fullText[replaceEnd + 1] === "*";
  const insertFn = maySplitTrailingComment ? insertIntoNodeRangeAllowingTrailingCommentSplit : insertIntoParentTextRange;
  insertFn({
    parent,
    insertPos,
    newText,
    replacing: replaceEnd > insertPos || replacingNodes != null
      ? { textLength: replaceEnd - insertPos, nodes: replacingNodes }
      : undefined,
  });
}

function getStatementProbeWrapper(contextNode: Node): { kind: ProbeWrapperKind; prefix: string; suffix: string } {
  let current: ts.Node | undefined = contextNode.compilerNode.parent;
  while (current != null) {
    if (ts.isClassStaticBlockDeclaration(current) || ts.isModuleDeclaration(current))
      return { kind: "none", prefix: "", suffix: "" };
    if (ts.isFunctionLike(current)) {
      const isAsync = (ts.getCombinedModifierFlags(current) & ts.ModifierFlags.Async) !== 0;
      const isGenerator = "asteriskToken" in current && current.asteriskToken != null;
      if (isAsync && isGenerator)
        return { kind: "function", prefix: "async function* _() {\n", suffix: "\n}" };
      if (isAsync)
        return { kind: "function", prefix: "async function _() {\n", suffix: "\n}" };
      if (isGenerator)
        return { kind: "function", prefix: "function* _() {\n", suffix: "\n}" };
      return { kind: "none", prefix: "", suffix: "" };
    }
    current = current.parent;
  }

  if (ts.isExternalModule(contextNode._sourceFile.compilerNode))
    return { kind: "module", prefix: "export {};\n", suffix: "" };

  return { kind: "none", prefix: "", suffix: "" };
}

function getProbeStatements(sourceFile: ts.SourceFile, kind: ProbeWrapperKind): readonly ts.Statement[] {
  if (kind === "none")
    return sourceFile.statements;
  if (kind === "module")
    return sourceFile.statements.slice(1);
  if (sourceFile.statements.length !== 1)
    return [];
  const fn = sourceFile.statements[0];
  if (!ts.isFunctionDeclaration(fn) || fn.body == null)
    return [];
  return fn.body.statements;
}

function getParseDiagnosticCount(sourceFile: ts.SourceFile): number {
  const parseDiagnostics = (sourceFile as { parseDiagnostics?: ReadonlyArray<ts.Diagnostic> }).parseDiagnostics;
  return parseDiagnostics?.length ?? 0;
}

function printWithQueuedIndent(node: Node, textOrWriterFunction: string | WriterFunction, indent: string): string {
  if (typeof textOrWriterFunction === "string" && !textOrWriterFunction.includes("\n"))
    return textOrWriterFunction;
  const writer = node._getWriter();
  writer.queueIndentationLevel(indent);
  return getTextFromStringOrWriter(writer, textOrWriterFunction);
}

function reindentText(node: Node, text: string, indent: string): string {
  if (indent.length === 0 || !text.includes("\n"))
    return text;
  const writer = node._getWriter();
  writer.queueIndentationLevel(indent);
  writer.write(text);
  return writer.toString();
}

function getLineIndentation(node: Node): string {
  const fullText = node._sourceFile.getFullText();
  const lineStart = node.getStartLinePos();
  return fullText.substring(lineStart, skipHorizontalSpacesForward(fullText, lineStart, fullText.length));
}

function getSameLineTrailingCommentInfo(node: Node): { endPos: number; endsWithLineComment: boolean } {
  const fullText = node._sourceFile.getFullText();
  const nodeEnd = node.getEnd();
  const trailingComments = ts.getTrailingCommentRanges(fullText, nodeEnd);
  let lastComment: ts.CommentRange | undefined;
  if (trailingComments != null) {
    for (let i = 0; i < trailingComments.length; i++) {
      const comment = trailingComments[i];
      if (hasLineBreakInRange(fullText, nodeEnd, comment.pos))
        break;
      lastComment = comment;
    }
  }
  return {
    endPos: lastComment?.end ?? nodeEnd,
    endsWithLineComment: lastComment?.kind === SyntaxKind.SingleLineCommentTrivia,
  };
}

function skipHorizontalSpacesForward(fullText: string, pos: number, maxPos: number): number {
  while (pos < maxPos) {
    const charCode = fullText.charCodeAt(pos);
    if (charCode !== CharCodes.SPACE && charCode !== CharCodes.TAB)
      break;
    pos++;
  }
  return pos;
}

function hasNonLineCommentTokenOnSameLineAfter(fullText: string, pos: number): boolean {
  const nextPos = skipHorizontalSpacesForward(fullText, pos, fullText.length);
  if (nextPos >= fullText.length)
    return false;
  const charCode = fullText.charCodeAt(nextPos);
  if (charCode === CharCodes.NEWLINE || charCode === CharCodes.CARRIAGE_RETURN)
    return false;
  if (fullText[nextPos] === "/" && fullText[nextPos + 1] === "/")
    return false;
  return true;
}

function getNextTokenAfterPos(fullText: string, pos: number): { char: string; nextChar: string; onSameLine: boolean } | undefined {
  let i = pos;
  let onSameLine = true;

  while (i < fullText.length) {
    const charCode = fullText.charCodeAt(i);
    if (charCode === CharCodes.SPACE || charCode === CharCodes.TAB) {
      i++;
      continue;
    }
    if (charCode === CharCodes.NEWLINE || charCode === CharCodes.CARRIAGE_RETURN) {
      onSameLine = false;
      i++;
      continue;
    }
    if (fullText[i] === "/") {
      const next = fullText[i + 1];
      if (next === "/") {
        i += 2;
        while (i < fullText.length && fullText.charCodeAt(i) !== CharCodes.NEWLINE && fullText.charCodeAt(i) !== CharCodes.CARRIAGE_RETURN)
          i++;
        continue;
      }
      if (next === "*") {
        const closeIndex = fullText.indexOf("*/", i + 2);
        if (closeIndex === -1)
          return undefined;
        for (let j = i + 2; j < closeIndex; j++) {
          const innerCode = fullText.charCodeAt(j);
          if (innerCode === CharCodes.NEWLINE || innerCode === CharCodes.CARRIAGE_RETURN) {
            onSameLine = false;
            break;
          }
        }
        i = closeIndex + 2;
        continue;
      }
    }
    return { char: fullText[i], nextChar: fullText[i + 1] ?? "", onSameLine };
  }

  return undefined;
}

function isAsiContinuationToken(char: string, nextChar: string): boolean {
  return char === "("
    || char === "["
    || char === "`"
    || char === "/"
    || char === "<"
    || (char === "+" && nextChar !== "+")
    || (char === "-" && nextChar !== "-");
}

function dedentSubsequentLines(text: string, extraIndent: string, sourceFile: Node["_sourceFile"], startPos: number): string {
  let result = "";
  let pos = 0;
  let isFirstLine = true;

  while (pos <= text.length) {
    const nlIndex = text.indexOf("\n", pos);
    const lineEnd = nlIndex === -1 ? text.length : nlIndex + 1;
    const subStart = !isFirstLine && text.startsWith(extraIndent, pos) && !sourceFile.isInStringAtPos(startPos + pos)
      ? pos + extraIndent.length
      : pos;
    result += text.substring(subStart, lineEnd);
    if (nlIndex === -1)
      break;
    pos = lineEnd;
    isFirstLine = false;
  }

  return result;
}
