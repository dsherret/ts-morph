import { Memoize, ts } from "@ts-morph/common";
import { ProjectContext } from "../../../ProjectContext";
import { JSDocTagInfo } from "../../ast";
import { CodeAction } from "./CodeAction";
import { SymbolDisplayPart } from "./SymbolDisplayPart";

/**
 * Extended details for a completion entry.
 */
export class CompletionEntryDetails {
  /** @internal */
  readonly #context: ProjectContext;
  /** @internal */
  readonly #compilerObject: ts.CompletionEntryDetails;

  /** @private */
  constructor(context: ProjectContext, compilerObject: ts.CompletionEntryDetails) {
    this.#context = context;
    this.#compilerObject = compilerObject;
  }

  /** Gets the compiler completion entry details. */
  get compilerObject(): ts.CompletionEntryDetails {
    return this.#compilerObject;
  }

  /**
   * Gets the entry name.
   */
  getName(): string {
    return this.compilerObject.name;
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
   * Gets the display parts.
   */
  @Memoize
  getDisplayParts(): SymbolDisplayPart[] {
    return this.compilerObject.displayParts.map(p => this.#context.compilerFactory.getSymbolDisplayPart(p));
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
   * Gets the code actions to apply when committing this completion entry.
   */
  @Memoize
  getCodeActions(): CodeAction[] {
    return (this.compilerObject.codeActions ?? []).map(action => new CodeAction(this.#context, action));
  }

  /**
   * Gets the source display parts.
   */
  @Memoize
  getSourceDisplay(): SymbolDisplayPart[] {
    return (this.compilerObject.sourceDisplay ?? []).map(p => this.#context.compilerFactory.getSymbolDisplayPart(p));
  }
}
