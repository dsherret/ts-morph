import { Memoize, ts } from "@ts-morph/common";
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
  @Memoize
  getTextSpan(): TextSpan {
    return new TextSpan(this.compilerObject.textSpan);
  }

  /**
   * Gets the display parts.
   */
  @Memoize
  getDisplayParts(): SymbolDisplayPart[] {
    return (this.compilerObject.displayParts ?? []).map(p => this.#context.compilerFactory.getSymbolDisplayPart(p));
  }

  /**
   * Gets the documentation display parts.
   */
  @Memoize
  getDocumentation(): SymbolDisplayPart[] {
    return (this.compilerObject.documentation ?? []).map(p => this.#context.compilerFactory.getSymbolDisplayPart(p));
  }

  /**
   * Gets the JSDoc tags.
   */
  @Memoize
  getTags(): JSDocTagInfo[] {
    return (this.compilerObject.tags ?? []).map(t => this.#context.compilerFactory.getJSDocTagInfo(t));
  }

  /**
   * Gets whether quick info verbosity can be increased.
   */
  canIncreaseVerbosityLevel(): boolean {
    return Boolean(this.compilerObject.canIncreaseVerbosityLevel);
  }
}
