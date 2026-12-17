import { ts } from "@ts-morph/common";

/**
 * Symbol display part.
 */
export class SymbolDisplayPart {
  /** @internal */
  readonly #compilerObject: ts.SymbolDisplayPart;

  /** @private */
  constructor(compilerObject: ts.SymbolDisplayPart) {
    this.#compilerObject = compilerObject;
  }

  /** Gets the compiler symbol display part. */
  get compilerObject() {
    return this.#compilerObject;
  }

  /**
   * Gets the text.
   */
  getText() {
    return this.compilerObject.text;
  }

  /**
   * Gets the display part kind (for example `"keyword"`, `"className"`, or `"text"`).
   */
  getKind() {
    return this.compilerObject.kind;
  }
}
