import { errors } from "@ts-morph/common";
import { Node } from "../../compiler";
import { FormattingKind } from "../formatting";

export interface GetNewInsertCodeOptions<TNode extends Node, TStructure> {
  structures: ReadonlyArray<TStructure>;
  newCodes: string[];
  parent: Node;
  indentationText?: string;
  getSeparator(structure: TStructure, nextStructure: TStructure): FormattingKind;
  previousFormattingKind: FormattingKind;
  nextFormattingKind: FormattingKind;
}

// todo: seems like this should be renamed or removed?
export function getNewInsertCode<TNode extends Node, TStructure>(opts: GetNewInsertCodeOptions<TNode, TStructure>) {
  const { structures, newCodes, parent, getSeparator, previousFormattingKind, nextFormattingKind } = opts;
  const indentationText = opts.indentationText ?? parent.getChildIndentationText();
  const newLineKind = parent._context.manipulationSettings.getNewLineKindAsString();

  let code = getFormattingKindTextWithIndent(previousFormattingKind, newLineKind, indentationText) + newCodes[0];
  for (let i = 1; i < newCodes.length; i++) {
    const formattingKind = getSeparator(structures[i - 1], structures[i]);
    code += getFormattingKindTextWithIndent(formattingKind, newLineKind, indentationText);
    code += newCodes[i];
  }
  return code + getFormattingKindTextWithIndent(nextFormattingKind, newLineKind, indentationText);
}

function getFormattingKindTextWithIndent(formattingKind: FormattingKind, newLineKind: string, indentationText: string) {
  switch (formattingKind) {
    case FormattingKind.Space:
      return " ";
    case FormattingKind.Newline:
      return newLineKind + indentationText;
    case FormattingKind.Blankline:
      return newLineKind + newLineKind + indentationText;
    case FormattingKind.None:
      return "";
    default:
      throw new errors.NotImplementedError(`Not implemented formatting kind: ${formattingKind}`);
  }
}
