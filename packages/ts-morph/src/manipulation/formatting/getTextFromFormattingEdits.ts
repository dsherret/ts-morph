import { ts } from "@ts-morph/common";
import { SourceFile, TextChange } from "../../compiler";

export function getTextFromTextChanges(sourceFile: SourceFile, textChanges: ReadonlyArray<TextChange | ts.TextChange>) {
  const text = sourceFile.getFullText();
  if (textChanges.length === 0)
    return text;

  if (textChanges.length === 1) {
    const first = textChanges[0];
    const change = first instanceof TextChange ? first.compilerObject : first;
    const span = change.span;
    return text.slice(0, span.start) + change.newText + text.slice(span.start + span.length);
  }

  const compilerChanges = getSortedCompilerTextChanges(textChanges);
  const editResult: string[] = []; // it's faster to build up the string in an array
  let start = 0;

  for (let i = 0; i < compilerChanges.length; i++) {
    const edit = compilerChanges[i];
    const span = edit.span;
    editResult.push(text.slice(start, span.start), edit.newText);
    start = span.start + span.length;
  }

  editResult.push(text.slice(start));
  return editResult.join("");
}

function getSortedCompilerTextChanges(textChanges: ReadonlyArray<TextChange | ts.TextChange>): readonly ts.TextChange[] {
  let isSorted = true;
  let prevStart = -Infinity;
  let allCompilerObjects = true;

  for (let i = 0; i < textChanges.length; i++) {
    const change = textChanges[i];
    let compilerChange: ts.TextChange;
    if (change instanceof TextChange) {
      allCompilerObjects = false;
      compilerChange = change.compilerObject;
    } else {
      compilerChange = change;
    }
    const start = compilerChange.span.start;
    if (start < prevStart)
      isSorted = false;
    prevStart = start;
  }

  if (isSorted && allCompilerObjects)
    return textChanges as readonly ts.TextChange[];

  const result = new Array<ts.TextChange>(textChanges.length);
  for (let i = 0; i < textChanges.length; i++) {
    const change = textChanges[i];
    result[i] = change instanceof TextChange ? change.compilerObject : change;
  }

  if (!isSorted)
    result.sort(compareTextChanges);

  return result;
}

function compareTextChanges(a: ts.TextChange, b: ts.TextChange) {
  return a.span.start - b.span.start;
}
