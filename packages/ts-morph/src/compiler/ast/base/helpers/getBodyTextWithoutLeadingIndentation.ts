import { StringUtils, SyntaxKind } from "@ts-morph/common";
import { getNextNonWhitespacePos, getPreviousNonWhitespacePos } from "../../../../manipulation";
import { CharCodes } from "../../../../utils";
import { Node } from "../../common";

/**
 * @internal
 */
export function getBodyTextWithoutLeadingIndentation(body: Node, useChildSyntaxList = true) {
  const sourceFile = body._sourceFile;
  const childSyntaxList = useChildSyntaxList ? body.getChildSyntaxList() : undefined;
  const textArea = childSyntaxList ?? body;
  const openBrace = childSyntaxList?.getPreviousSiblingIfKind(SyntaxKind.OpenBraceToken);
  const closeBrace = openBrace == null ? undefined : childSyntaxList!.getNextSiblingIfKind(SyntaxKind.CloseBraceToken);
  const sourceFileFullText = sourceFile.getFullText();

  let startPos: number;
  let endPos: number;
  let minSlicePos: number | undefined;

  if (openBrace != null && closeBrace != null) {
    const openBraceEnd = openBrace.getEnd();
    const closeBraceStart = closeBrace.getStart();
    startPos = Math.min(closeBraceStart, getNextNonWhitespacePos(sourceFileFullText, openBraceEnd));
    endPos = Math.max(startPos, getPreviousNonWhitespacePos(sourceFileFullText, closeBraceStart));
    minSlicePos = openBraceEnd;
  } else {
    startPos = textArea.getNonWhitespaceStart();
    endPos = Math.max(startPos, textArea._getTrailingTriviaNonWhitespaceEnd());
  }

  if (endPos - startPos === 0)
    return "";

  const sliceStart = minSlicePos == null ? startPos : getSliceStartPos(sourceFileFullText, startPos, minSlicePos);
  const fullText = sourceFileFullText.substring(sliceStart, endPos);
  const result = StringUtils.removeIndentation(fullText, {
    indentSizeInSpaces: body._context.manipulationSettings._getIndentSizeInSpaces(),
    // also check the preceding newline because isInStringAtPos returns false at closing string/template delimiters
    isInStringAtPos: pos =>
      sourceFile.isInStringAtPos(pos + sliceStart)
      || (pos > 0 && fullText.charCodeAt(pos - 1) === CharCodes.NEWLINE && sourceFile.isInStringAtPos(pos - 1 + sliceStart)),
  });
  return sliceStart < startPos ? result.trimStart() : result;
}

function getSliceStartPos(sourceFileFullText: string, startPos: number, minPos: number) {
  const lineStart = StringUtils.getLineStartFromPos(sourceFileFullText, startPos);
  if (lineStart < minPos)
    return startPos;
  for (let i = lineStart; i < startPos; i++) {
    const charCode = sourceFileFullText.charCodeAt(i);
    if (charCode !== CharCodes.SPACE && charCode !== CharCodes.TAB)
      return startPos;
  }
  return lineStart;
}
