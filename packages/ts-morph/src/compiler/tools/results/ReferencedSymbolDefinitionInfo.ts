import { ts } from "@ts-morph/common";
import { ProjectContext } from "../../../ProjectContext";
import { DefinitionInfo } from "./DefinitionInfo";
import { SymbolDisplayPart } from "./SymbolDisplayPart";

export class ReferencedSymbolDefinitionInfo extends DefinitionInfo<ts.ReferencedSymbolDefinitionInfo> {
  #displayParts: SymbolDisplayPart[] | undefined;

  /**
   * @private
   */
  constructor(context: ProjectContext, compilerObject: ts.ReferencedSymbolDefinitionInfo) {
    super(context, compilerObject);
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
