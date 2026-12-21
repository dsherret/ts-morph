import { ts } from "@ts-morph/common";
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
  /** @internal */
  #displayParts: SymbolDisplayPart[] | undefined;
  /** @internal */
  #documentation: SymbolDisplayPart[] | undefined;
  /** @internal */
  #tags: JSDocTagInfo[] | undefined;
  /** @internal */
  #codeActions: CodeAction[] | undefined;
  /** @internal */
  #sourceDisplay: SymbolDisplayPart[] | undefined;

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
   * Gets the code actions to apply when committing this completion entry.
   */
  getCodeActions(): CodeAction[] {
    if (this.#codeActions == null) {
      const actions = this.compilerObject.codeActions;
      if (actions == null || actions.length === 0)
        this.#codeActions = [];
      else {
        const result = new Array<CodeAction>(actions.length);
        for (let i = 0; i < actions.length; i++)
          result[i] = new CodeAction(this.#context, actions[i]);
        this.#codeActions = result;
      }
    }
    return this.#codeActions;
  }

  /**
   * Gets the source display parts.
   */
  getSourceDisplay(): SymbolDisplayPart[] {
    return this.#sourceDisplay ??= this.#mapDisplayParts(this.compilerObject.sourceDisplay);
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
