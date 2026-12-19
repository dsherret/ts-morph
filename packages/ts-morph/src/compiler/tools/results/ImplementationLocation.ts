import { Memoize, ts } from "@ts-morph/common";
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
  @Memoize
  getKind(): ts.ScriptElementKind {
    return this.#getKind();
  }

  /**
   * Gets the display parts describing the implementation.
   */
  @Memoize
  getDisplayParts(): SymbolDisplayPart[] {
    return this.compilerObject.displayParts.map(p => new SymbolDisplayPart(p));
  }
}
