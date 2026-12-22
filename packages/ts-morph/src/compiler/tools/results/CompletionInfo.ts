import { Memoize, ts } from "@ts-morph/common";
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
  @Memoize
  getEntries(): CompletionEntry[] {
    return this.compilerObject.entries.map(entry => new CompletionEntry(this.#context, entry));
  }
}
