import { errors } from "@ts-morph/common";
import { Node } from "../../compiler";
import { FormattingKind } from "../formatting";
import { getFastChildIndentationText } from "../helpers";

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
  const newLineKind = parent._context.manipulationSettings.getNewLineKindAsString();
  let indentationText = opts.indentationText;

  let code = getFormattingKindTextWithIndent(previousFormattingKind) + newCodes[0];
  for (let i = 1; i < newCodes.length; i++) {
    const formattingKind = getSeparator(structures[i - 1], structures[i]);
    code += getFormattingKindTextWithIndent(formattingKind);
    code += newCodes[i];
  }
  return code + getFormattingKindTextWithIndent(nextFormattingKind);

  function getFormattingKindTextWithIndent(formattingKind: FormattingKind) {
    switch (formattingKind) {
      case FormattingKind.Space:
        return " ";
      case FormattingKind.Newline:
        return newLineKind + (indentationText ?? (indentationText = getFastChildIndentationText(parent)));
      case FormattingKind.Blankline:
        return newLineKind + newLineKind + (indentationText ?? (indentationText = getFastChildIndentationText(parent)));
      case FormattingKind.None:
        return "";
      default:
        throw new errors.NotImplementedError(`Not implemented formatting kind: ${formattingKind}`);
    }
  }
}
