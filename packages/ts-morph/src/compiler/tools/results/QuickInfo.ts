import { ts } from "@ts-morph/common";
import { ProjectContext } from "../../../ProjectContext";
import { JSDocTagInfo } from "../../ast";
import { SymbolDisplayPart } from "./SymbolDisplayPart";
import { TextSpan } from "./TextSpan";

/**
 * Quick info for a symbol at a position.
 */
export class QuickInfo {
  /** @internal */
  readonly #context: ProjectContext;
  /** @internal */
  readonly #compilerObject: ts.QuickInfo;
  /** @internal */
  #textSpan: TextSpan | undefined;
  /** @internal */
  #displayParts: SymbolDisplayPart[] | undefined;
  /** @internal */
  #documentation: SymbolDisplayPart[] | undefined;
  /** @internal */
  #tags: JSDocTagInfo[] | undefined;

  /** @private */
  constructor(context: ProjectContext, compilerObject: ts.QuickInfo) {
    this.#context = context;
    this.#compilerObject = compilerObject;
  }

  /** Gets the compiler quick info. */
  get compilerObject(): ts.QuickInfo {
    return this.#compilerObject;
  }

  /**
   * Gets the script element kind.
   */
  getKind(): ts.ScriptElementKind {
    return this.compilerObject.kind;
  }

  /**
   * Gets the comma-separated kind modifiers (ex. `"export,declare"`).
   */
  getKindModifiers(): string {
    return this.compilerObject.kindModifiers;
  }

  /**
   * Gets the text span.
   */
  getTextSpan(): TextSpan {
    return this.#textSpan ??= new TextSpan(this.compilerObject.textSpan);
  }

  /**
   * Gets the display parts.
   */
  getDisplayParts(): SymbolDisplayPart[] {
    return this.#displayParts ??= this.#mapDisplayParts(this.compilerObject.displayParts);
  }

  /**
   * Gets the documentation display parts.
   */
  getDocumentation(): SymbolDisplayPart[] {
    return this.#documentation ??= this.#mapDisplayParts(this.compilerObject.documentation);
  }

  /**
   * Gets the JSDoc tags.
   */
  getTags(): JSDocTagInfo[] {
    if (this.#tags == null) {
      const tags = this.compilerObject.tags;
      if (tags == null || tags.length === 0)
        this.#tags = [];
      else {
        const { compilerFactory } = this.#context;
        const result = new Array<JSDocTagInfo>(tags.length);
        for (let i = 0; i < tags.length; i++)
          result[i] = compilerFactory.getJSDocTagInfo(tags[i]);
        this.#tags = result;
      }
    }
    return this.#tags;
  }

  /**
   * Gets whether quick info verbosity can be increased.
   */
  canIncreaseVerbosityLevel(): boolean {
    return Boolean(this.compilerObject.canIncreaseVerbosityLevel);
  }

  /** @internal */
  #mapDisplayParts(parts: readonly ts.SymbolDisplayPart[] | undefined): SymbolDisplayPart[] {
    if (parts == null || parts.length === 0)
      return [];
    const { compilerFactory } = this.#context;
    const result = new Array<SymbolDisplayPart>(parts.length);
    for (let i = 0; i < parts.length; i++)
      result[i] = compilerFactory.getSymbolDisplayPart(parts[i]);
    return result;
  }
}
