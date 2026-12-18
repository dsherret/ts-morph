import { RenameLocation } from "../../compiler";
import { TextManipulator } from "./TextManipulator";

export class RenameLocationTextManipulator implements TextManipulator {
  readonly #newName: string;
  readonly #renameLocations: RenameLocation[];

  constructor(renameLocations: RenameLocation[], newName: string) {
    this.#renameLocations = renameLocations;
    this.#newName = newName;
  }

  getNewText(inputText: string) {
    // get the rename locations in reverse order
    const renameLocations = [...this.#renameLocations].sort((a, b) => {
      const aSpan = a.getTextSpan();
      const bSpan = b.getTextSpan();
      return bSpan.getStart() - aSpan.getStart()
        || bSpan.getLength() - aSpan.getLength()
        || Number(hasAffix(b)) - Number(hasAffix(a));
    });
    let currentPos = inputText.length;
    let result = "";
    let prevStart: number | undefined;
    let prevEnd: number | undefined;

    for (let i = 0; i < renameLocations.length; i++) {
      const renameLocation = renameLocations[i];
      const textSpan = renameLocation.getTextSpan();
      const start = textSpan.getStart();
      const end = textSpan.getEnd();

      // skip duplicate or overlapping spans from the language service
      if ((start === prevStart && end === prevEnd) || end > currentPos)
        continue;

      result = (renameLocation.getPrefixText() || "")
        + this.#newName
        + (renameLocation.getSuffixText() || "")
        + inputText.substring(end, currentPos)
        + result;
      currentPos = start;
      prevStart = start;
      prevEnd = end;
    }

    return inputText.substring(0, currentPos) + result;
  }

  getTextForError(newText: string) {
    if (this.#renameLocations.length === 0)
      return newText;

    return "..." + newText.substring(this.#renameLocations[0].getTextSpan().getStart());
  }
}

function hasAffix(renameLocation: RenameLocation) {
  return Boolean(renameLocation.getPrefixText() || renameLocation.getSuffixText());
}
