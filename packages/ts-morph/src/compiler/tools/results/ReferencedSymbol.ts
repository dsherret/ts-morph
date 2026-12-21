import { ts } from "@ts-morph/common";
import { ProjectContext } from "../../../ProjectContext";
import { ReferencedSymbolDefinitionInfo } from "./ReferencedSymbolDefinitionInfo";
import { ReferencedSymbolEntry } from "./ReferenceEntry";

/**
 * Referenced symbol.
 */
export class ReferencedSymbol {
  /** @internal */
  protected readonly _context: ProjectContext;
  /** @internal */
  readonly #compilerObject: ts.ReferencedSymbol;
  /** @internal */
  readonly #references: ReferencedSymbolEntry[];
  /** @internal */
  #definition: ReferencedSymbolDefinitionInfo | undefined;

  /**
   * @private
   */
  constructor(context: ProjectContext, compilerObject: ts.ReferencedSymbol) {
    this._context = context;
    this.#compilerObject = compilerObject;

    // it's important to store the references so that the nodes referenced inside will point
    // to the right node in case the user does manipulation between getting this object and getting the references
    const refs = compilerObject.references;
    const references = new Array<ReferencedSymbolEntry>(refs.length);
    const { compilerFactory } = context;
    for (let i = 0; i < refs.length; i++)
      references[i] = compilerFactory.getReferencedSymbolEntry(refs[i]);
    this.#references = references;
  }

  /**
   * Gets the compiler referenced symbol.
   */
  get compilerObject() {
    return this.#compilerObject;
  }

  /**
   * Gets the definition.
   */
  getDefinition() {
    return this.#definition ??= this._context.compilerFactory.getReferencedSymbolDefinitionInfo(this.compilerObject.definition);
  }

  /**
   * Gets the references.
   */
  getReferences() {
    return this.#references;
  }
}
