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
    if (this.#renameLocations.length === 0)
      return inputText;

    if (this.#renameLocations.length === 1) {
      const renameLocation = this.#renameLocations[0];
      const start = getSpanStart(renameLocation);
      const end = start + getSpanLength(renameLocation);
      if (end > inputText.length)
        return inputText;
      const prefix = renameLocation.getPrefixText() || "";
      const suffix = renameLocation.getSuffixText() || "";
      return inputText.substring(0, start) + prefix + this.#newName + suffix + inputText.substring(end);
    }

    // get the rename locations in reverse order
    const renameLocations = this.#renameLocations.slice().sort(compareRenameLocationsDesc);
    const parts: string[] = [];
    let currentPos = inputText.length;
    let prevStart: number | undefined;
    let prevEnd: number | undefined;

    for (let i = 0; i < renameLocations.length; i++) {
      const renameLocation = renameLocations[i];
      const start = getSpanStart(renameLocation);
      const end = start + getSpanLength(renameLocation);

      // skip duplicate or overlapping spans from the language service
      if ((start === prevStart && end === prevEnd) || end > currentPos)
        continue;

      if (end < currentPos)
        parts.push(inputText.substring(end, currentPos));
      const suffix = renameLocation.getSuffixText();
      if (suffix)
        parts.push(suffix);
      parts.push(this.#newName);
      const prefix = renameLocation.getPrefixText();
      if (prefix)
        parts.push(prefix);

      currentPos = start;
      prevStart = start;
      prevEnd = end;
    }

    if (currentPos > 0)
      parts.push(inputText.substring(0, currentPos));

    return parts.reverse().join("");
  }

  getTextForError(newText: string) {
    if (this.#renameLocations.length === 0)
      return newText;

    return "..." + newText.substring(getSpanStart(this.#renameLocations[0]));
  }
}

function compareRenameLocationsDesc(a: RenameLocation, b: RenameLocation) {
  return getSpanStart(b) - getSpanStart(a)
    || getSpanLength(b) - getSpanLength(a)
    || Number(hasAffix(b)) - Number(hasAffix(a));
}

function getSpanStart(renameLocation: RenameLocation) {
  return renameLocation.compilerObject != null
    ? renameLocation.compilerObject.textSpan.start
    : renameLocation.getTextSpan().getStart();
}

function getSpanLength(renameLocation: RenameLocation) {
  return renameLocation.compilerObject != null
    ? renameLocation.compilerObject.textSpan.length
    : renameLocation.getTextSpan().getLength();
}

function hasAffix(renameLocation: RenameLocation) {
  return Boolean(renameLocation.getPrefixText() || renameLocation.getSuffixText());
}
