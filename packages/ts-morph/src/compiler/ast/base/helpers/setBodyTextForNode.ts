import { SyntaxKind } from "@ts-morph/common";
import { insertIntoParentTextRange } from "../../../../manipulation";
import { WriterFunction } from "../../../../types";
import { Node } from "../../common";
import { getBodyText } from "./getBodyText";

/**
 * @internal
 */
export function setBodyTextForNode(body: Node, textOrWriterFunction: string | WriterFunction) {
  const openBrace = body.getFirstChildByKindOrThrow(SyntaxKind.OpenBraceToken);
  const closeBrace = body.getFirstChildByKindOrThrow(SyntaxKind.CloseBraceToken);
  const newText = getBodyText(getWriterWithBlockIndentation(body, openBrace), textOrWriterFunction);

  insertIntoParentTextRange({
    insertPos: openBrace.getEnd(),
    newText,
    parent: body,
    replacing: {
      textLength: closeBrace.getStart() - openBrace.getEnd(),
    },
  });
}

function getWriterWithBlockIndentation(body: Node, openBrace: Node) {
  const writer = body._getWriter();
  const indentationText = body._context.manipulationSettings.getIndentationText();
  // query after `{` so TypeScript's smart indenter resolves the block's own indentation rather than its container's
  const indentationLevel = body._context.languageService.getIdentationAtPosition(body._sourceFile, openBrace.getEnd()) / indentationText.length;
  writer.setIndentationLevel(indentationLevel);
  return writer;
}
