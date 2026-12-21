import { ts } from "@ts-morph/common";
import { ProjectContext } from "../../../ProjectContext";
import { DocumentSpan } from "./DocumentSpan";
import { SymbolDisplayPart } from "./SymbolDisplayPart";

export class ImplementationLocation extends DocumentSpan<ts.ImplementationLocation> {
  #displayParts: SymbolDisplayPart[] | undefined;

  /**
   * @private
   */
  constructor(context: ProjectContext, compilerObject: ts.ImplementationLocation) {
    super(context, compilerObject);
  }

  /**
   * Gets the kind.
   */
  getKind() {
    return this.compilerObject.kind;
  }

  /**
   * Gets the display parts.
   */
  getDisplayParts() {
    if (this.#displayParts == null) {
      const parts = this.compilerObject.displayParts;
      const result = new Array<SymbolDisplayPart>(parts.length);
      const { compilerFactory } = this._context;
      for (let i = 0; i < parts.length; i++)
        result[i] = compilerFactory.getSymbolDisplayPart(parts[i]);
      this.#displayParts = result;
    }
    return this.#displayParts;
  }
}
