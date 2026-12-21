import { ts } from "@ts-morph/common";
import { SourceFile, TextChange } from "../../compiler";

export function getTextFromTextChanges(sourceFile: SourceFile, textChanges: ReadonlyArray<TextChange | ts.TextChange>) {
  const text = sourceFile.compilerNode.text;
  const changeCount = textChanges.length;
  if (changeCount === 0)
    return text;

  if (changeCount === 1) {
    const first = textChanges[0];
    const change = first instanceof TextChange ? first.compilerObject : first;
    const span = change.span;
    return text.slice(0, span.start) + change.newText + text.slice(span.start + span.length);
  }

  const compilerChanges = getSortedCompilerTextChanges(textChanges);
  const editResult = new Array<string>(compilerChanges.length * 2 + 1);
  let resultIndex = 0;
  let start = 0;

  for (let i = 0; i < compilerChanges.length; i++) {
    const edit = compilerChanges[i];
    const span = edit.span;
    editResult[resultIndex++] = text.slice(start, span.start);
    editResult[resultIndex++] = edit.newText;
    start = span.start + span.length;
  }

  editResult[resultIndex] = text.slice(start);
  return editResult.join("");
}

function getSortedCompilerTextChanges(textChanges: ReadonlyArray<TextChange | ts.TextChange>): readonly ts.TextChange[] {
  const len = textChanges.length;
  let isSorted = true;
  let prevStart = -Infinity;
  let result: ts.TextChange[] | undefined;

  for (let i = 0; i < len; i++) {
    const change = textChanges[i];
    let compilerChange: ts.TextChange;
    if (change instanceof TextChange) {
      compilerChange = change.compilerObject;
      if (result == null) {
        result = new Array<ts.TextChange>(len);
        for (let j = 0; j < i; j++)
          result[j] = textChanges[j] as ts.TextChange;
      }
      result[i] = compilerChange;
    } else {
      compilerChange = change;
      if (result != null)
        result[i] = compilerChange;
    }

    const start = compilerChange.span.start;
    if (start < prevStart)
      isSorted = false;
    prevStart = start;
  }

  if (isSorted)
    return result ?? (textChanges as readonly ts.TextChange[]);

  if (result == null)
    result = (textChanges as readonly ts.TextChange[]).slice();

  result.sort(compareTextChanges);
  return result;
}

function compareTextChanges(a: ts.TextChange, b: ts.TextChange) {
  return a.span.start - b.span.start;
}
