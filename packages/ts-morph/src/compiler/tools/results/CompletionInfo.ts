import { ts } from "@ts-morph/common";
import { ProjectContext } from "../../../ProjectContext";
import { CompletionEntry } from "./CompletionEntry";

/**
 * Completion info returned for a position in a source file.
 */
export class CompletionInfo {
  /** @internal */
  readonly #context: ProjectContext;
  /** @internal */
  readonly #compilerObject: ts.CompletionInfo;
  /** @internal */
  #entries: CompletionEntry[] | undefined;

  /** @private */
  constructor(context: ProjectContext, compilerObject: ts.CompletionInfo) {
    this.#context = context;
    this.#compilerObject = compilerObject;
  }

  /** Gets the compiler completion info. */
  get compilerObject(): ts.CompletionInfo {
    return this.#compilerObject;
  }

  /**
   * Gets whether the completion list is incomplete.
   */
  isIncomplete(): boolean {
    return Boolean(this.compilerObject.isIncomplete);
  }

  /**
   * Gets the completion entries.
   */
  getEntries(): CompletionEntry[] {
    if (this.#entries == null) {
      const entries = this.compilerObject.entries;
      const result = new Array<CompletionEntry>(entries.length);
      for (let i = 0; i < entries.length; i++)
        result[i] = new CompletionEntry(this.#context, entries[i]);
      this.#entries = result;
    }
    return this.#entries;
  }
}
