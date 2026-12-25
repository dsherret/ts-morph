import { ts } from "@ts-morph/common";
import { ProjectContext } from "../../../ProjectContext";
import { DocumentSpan } from "./DocumentSpan";
import { SymbolDisplayPart } from "./SymbolDisplayPart";

/**
 * Location of an implementation.
 */
export class ImplementationLocation extends DocumentSpan<ts.ImplementationLocation> {
  // resolving the kind means finding the node and asking the checker, which is
  // skipped for callers that only read spans
  readonly #getKind: () => ts.ScriptElementKind;
  #kind: ts.ScriptElementKind | undefined;
  #displayParts: SymbolDisplayPart[] | undefined;

  /**
   * @private
   */
  constructor(context: ProjectContext, compilerObject: ts.ImplementationLocation, getKind: () => ts.ScriptElementKind) {
    super(context, compilerObject);
    this.#getKind = getKind;
  }

  /**
   * Gets what kind of element the implementation is.
   */
  getKind(): ts.ScriptElementKind {
    return this.#kind ??= this.#getKind();
  }

  /**
   * Gets the display parts describing the implementation.
   */
  getDisplayParts(): SymbolDisplayPart[] {
    if (this.#displayParts == null) {
      const parts = this.compilerObject.displayParts;
      const result = new Array<SymbolDisplayPart>(parts.length);
      for (let i = 0; i < parts.length; i++)
        result[i] = new SymbolDisplayPart(parts[i]);
      this.#displayParts = result;
    }
    return this.#displayParts;
  }
}
