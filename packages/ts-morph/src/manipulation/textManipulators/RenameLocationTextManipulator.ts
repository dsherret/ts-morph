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
    const locations = this.#renameLocations;
    const len = locations.length;
    if (len === 0)
      return inputText;

    if (len === 1) {
      const renameLocation = locations[0];
      const start = getSpanStart(renameLocation);
      const end = start + getSpanLength(renameLocation);
      if (end > inputText.length)
        return inputText;
      const prefix = renameLocation.getPrefixText() || "";
      const suffix = renameLocation.getSuffixText() || "";
      return inputText.substring(0, start) + prefix + this.#newName + suffix + inputText.substring(end);
    }

    // fast path when locations are already strictly ascending and non-overlapping
    if (isStrictlyAscendingNonOverlapping(locations, inputText.length)) {
      const parts: string[] = [];
      let currentPos = 0;
      for (let i = 0; i < len; i++) {
        const renameLocation = locations[i];
        const start = getSpanStart(renameLocation);
        const end = start + getSpanLength(renameLocation);
        if (start > currentPos)
          parts.push(inputText.substring(currentPos, start));
        const prefix = renameLocation.getPrefixText();
        if (prefix)
          parts.push(prefix);
        parts.push(this.#newName);
        const suffix = renameLocation.getSuffixText();
        if (suffix)
          parts.push(suffix);
        currentPos = end;
      }
      if (currentPos < inputText.length)
        parts.push(inputText.substring(currentPos));
      return parts.join("");
    }

    // get the rename locations in reverse order
    const renameLocations = locations.slice().sort(compareRenameLocationsDesc);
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

function isStrictlyAscendingNonOverlapping(locations: RenameLocation[], textLength: number) {
  let prevStart = -1;
  let prevEnd = 0;
  for (let i = 0; i < locations.length; i++) {
    const loc = locations[i];
    const start = getSpanStart(loc);
    const end = start + getSpanLength(loc);
    if (start <= prevStart || start < prevEnd || end > textLength)
      return false;
    prevStart = start;
    prevEnd = end;
  }
  return true;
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
