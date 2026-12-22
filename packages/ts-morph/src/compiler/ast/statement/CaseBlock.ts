import { ArrayUtils, errors, StringUtils, SyntaxKind, ts } from "@ts-morph/common";
import { CodeBlockWriter } from "../../../codeBlockWriter";
import {
  getNodesToReturn,
  getPosAtStartOfLineOrNonWhitespace,
  getPreviousNonWhitespacePos,
  getRangeWithoutCommentsFromArray,
  insertIntoCaseBlock,
  insertIntoParentTextRange,
  removeClausedNodeChildren,
  verifyAndGetIndex,
} from "../../../manipulation";
import { CaseClauseStructure, CaseOrDefaultClauseStructures, DefaultClauseStructure, OptionalKind } from "../../../structures";
import { WriterFunction } from "../../../types";
import { CharCodes } from "../../../utils";
import { CaseOrDefaultClause } from "../aliases";
import { TextInsertableNode } from "../base";
import { Node } from "../common";
import { getWriterWithIndentationLevel } from "../general/helpers/writerHelpers";
import { CaseClause } from "./CaseClause";
import { DefaultClause } from "./DefaultClause";

export const CaseBlockBase = TextInsertableNode(Node);
export class CaseBlock extends CaseBlockBase<ts.CaseBlock> {
  /**
   * Gets the clauses.
   */
  getClauses(): CaseOrDefaultClause[] {
    const clauses = this.compilerNode.clauses;
    if (clauses == null || clauses.length === 0)
      return [];
    return clauses.map(s => this._getNodeFromCompilerNode(s));
  }

  /**
   * Adds a clause to the case block.
   * @param structure - Structure, text, or writer function of the clause to add.
   */
  addClause(structure: string | WriterFunction | CaseOrDefaultClauseStructures): CaseOrDefaultClause {
    return this.insertClause(this.compilerNode.clauses?.length ?? 0, structure);
  }

  /**
   * Adds clauses to the case block.
   * @param structures - Structures, text, or writer function of the clauses to add.
   */
  addClauses(
    structures: string | WriterFunction | ReadonlyArray<string | WriterFunction | CaseOrDefaultClauseStructures>,
  ): CaseOrDefaultClause[] {
    return this.insertClauses(this.compilerNode.clauses?.length ?? 0, structures);
  }

  /**
   * Inserts a clause at the specified index.
   * @param index - Child index to insert at.
   * @param structure - Structure, text, or writer function of the clause to insert.
   */
  insertClause(index: number, structure: string | WriterFunction | CaseOrDefaultClauseStructures): CaseOrDefaultClause {
    return this.insertClauses(index, [structure])[0];
  }

  /**
   * Inserts clauses at the specified index.
   * @param index - Child index to insert at.
   * @param structures - Structures, text, or writer function of the clauses to insert.
   */
  insertClauses(
    index: number,
    structures: string | WriterFunction | ReadonlyArray<string | WriterFunction | CaseOrDefaultClauseStructures>,
  ): CaseOrDefaultClause[] {
    if (ArrayUtils.isReadonlyArray(structures) && structures.length === 0)
      return [];

    const clauses = this.getClauses();
    index = verifyAndGetIndex(index, clauses.length);

    const indentLevel = this.getIndentationLevel();
    const writer = getWriterWithIndentationLevel(this, indentLevel + 1);
    this._context.structurePrinterFactory.forCaseOrDefaultClause().printTexts(writer, structures);

    if (!this.#insertClauseText(index, clauses, writer, indentLevel))
      return [];

    return getNodesToReturn(clauses, this.getClauses(), index, false);
  }

  /**
   * Adds a case clause to the case block.
   * @param structure - Structure of the case clause to add.
   */
  addCaseClause(structure: OptionalKind<CaseClauseStructure>): CaseClause {
    return this.addCaseClauses([structure])[0];
  }

  /**
   * Adds case clauses to the case block.
   * @param structures - Structures of the case clauses to add.
   */
  addCaseClauses(structures: ReadonlyArray<OptionalKind<CaseClauseStructure>>): CaseClause[] {
    return this.insertCaseClauses(this.compilerNode.clauses?.length ?? 0, structures);
  }

  /**
   * Inserts a case clause at the specified index.
   * @param index - Child index to insert at.
   * @param structure - Structure of the case clause to insert.
   */
  insertCaseClause(index: number, structure: OptionalKind<CaseClauseStructure>): CaseClause {
    return this.insertCaseClauses(index, [structure])[0];
  }

  /**
   * Inserts case clauses at the specified index.
   * @param index - Child index to insert at.
   * @param structures - Structures of the case clauses to insert.
   */
  insertCaseClauses(index: number, structures: ReadonlyArray<OptionalKind<CaseClauseStructure>>): CaseClause[] {
    if (structures.length === 0)
      return [];

    const clauses = this.getClauses();
    index = verifyAndGetIndex(index, clauses.length);

    const indentLevel = this.getIndentationLevel();
    const writer = getWriterWithIndentationLevel(this, indentLevel + 1);
    this._context.structurePrinterFactory.forCaseClause().printTexts(writer, structures);

    this.#insertClauseText(index, clauses, writer, indentLevel);

    return getRangeWithoutCommentsFromArray<CaseClause>(this.getClauses(), index, structures.length, SyntaxKind.CaseClause);
  }

  /**
   * Adds a default clause to the case block.
   * @param structure - Structure of the default clause to add.
   */
  addDefaultClause(structure: OptionalKind<DefaultClauseStructure> = {}): DefaultClause {
    return this.insertDefaultClause(this.compilerNode.clauses?.length ?? 0, structure);
  }

  /**
   * Inserts a default clause at the specified index.
   * @param index - Child index to insert at.
   * @param structure - Structure of the default clause to insert.
   */
  insertDefaultClause(index: number, structure: OptionalKind<DefaultClauseStructure> = {}): DefaultClause {
    const clauses = this.getClauses();
    index = verifyAndGetIndex(index, clauses.length);

    const indentLevel = this.getIndentationLevel();
    const writer = getWriterWithIndentationLevel(this, indentLevel + 1);
    this._context.structurePrinterFactory.forDefaultClause().printText(writer, structure);

    this.#insertClauseText(index, clauses, writer, indentLevel);

    return getRangeWithoutCommentsFromArray<DefaultClause>(this.getClauses(), index, 1, SyntaxKind.DefaultClause)[0];
  }

  /**
   * Removes the clause at the specified index.
   * @param index - Index.
   */
  removeClause(index: number) {
    index = verifyAndGetIndex(index, (this.compilerNode.clauses?.length ?? 0) - 1);
    return this.removeClauses([index, index]);
  }

  /**
   * Removes the clauses in the specified range.
   * @param indexRange - Index range.
   */
  removeClauses(indexRange: [number, number]) {
    const compilerClauses = this.compilerNode.clauses;
    const length = compilerClauses?.length ?? 0;
    errors.throwIfRangeOutOfRange(indexRange, [0, length], "indexRange");

    const endIndex = Math.min(indexRange[1], length - 1);
    const clausesToRemove: CaseOrDefaultClause[] = [];
    for (let i = indexRange[0]; i <= endIndex; i++)
      clausesToRemove.push(this._getNodeFromCompilerNode(compilerClauses[i]));

    removeClausedNodeChildren(clausesToRemove);

    return this;
  }

  /**
   * Gets the indentation level of the current node.
   */
  override getIndentationLevel() {
    // typescript's language service returns one level less at a CaseBlock's opening brace
    return this.getParentIfKind(SyntaxKind.SwitchStatement)?.getIndentationLevel() ?? super.getIndentationLevel();
  }

  #insertClauseText(index: number, clauses: ReadonlyArray<CaseOrDefaultClause>, writer: CodeBlockWriter, indentLevel: number) {
    let clausesText = writer.toString();
    if (clausesText.length > 0 && clausesText.charCodeAt(clausesText.length - 1) === CharCodes.NEWLINE) {
      const stripLen = clausesText.length > 1 && clausesText.charCodeAt(clausesText.length - 2) === CharCodes.CARRIAGE_RETURN ? 2 : 1;
      clausesText = clausesText.slice(0, -stripLen);
    }
    if (StringUtils.isNullOrWhitespace(clausesText))
      return false;

    const fullText = this._sourceFile.getFullText();
    const newLine = this._context.manipulationSettings.getNewLineKindAsString();
    const indentUnit = this._context.manipulationSettings.getIndentationText();
    let insertPos: number;
    let endPos: number;
    let newText: string;

    if (index === clauses.length) {
      const closeBrace = this.getLastChildByKind(SyntaxKind.CloseBraceToken);
      endPos = closeBrace?.getStart() ?? this.getEnd();
      insertPos = getPreviousNonWhitespacePos(fullText, endPos);
      newText = newLine + clausesText + newLine + indentUnit.repeat(indentLevel);
    } else {
      const nextStart = getClauseStartWithLeadingComments(clauses[index]);
      const lineStartOrNonWs = getPosAtStartOfLineOrNonWhitespace(fullText, nextStart);
      insertPos = getPreviousNonWhitespacePos(fullText, lineStartOrNonWs);
      const isNextOnNewLine = lineStartOrNonWs > 0 && (fullText[lineStartOrNonWs - 1] === "\n" || fullText[lineStartOrNonWs - 1] === "\r");

      if (isNextOnNewLine) {
        endPos = lineStartOrNonWs;
        newText = newLine + clausesText + newLine;
      } else {
        endPos = nextStart;
        newText = newLine + clausesText + newLine + indentUnit.repeat(indentLevel + 1);
      }
    }

    const childSyntaxList = this.getChildSyntaxListOrThrow();
    const replacingLength = endPos - insertPos;
    if (index > 0) {
      insertIntoCaseBlock({
        parent: childSyntaxList,
        insertIndex: index,
        insertPos,
        newText,
        replacingLength,
      });
    } else {
      insertIntoParentTextRange({
        parent: childSyntaxList,
        insertPos,
        newText,
        replacing: {
          textLength: replacingLength,
        },
      });
    }

    return true;
  }
}

function getClauseStartWithLeadingComments(clause: CaseOrDefaultClause) {
  const leadingComments = clause.getLeadingCommentRanges();
  const startWithJsDoc = clause.getStart(true);
  if (leadingComments.length > 0)
    return Math.min(leadingComments[0].getPos(), startWithJsDoc);
  return startWithJsDoc;
}
