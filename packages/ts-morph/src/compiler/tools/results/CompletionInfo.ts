import { errors, Memoize, ts } from "@ts-morph/common";
import { ProjectContext } from "../../../ProjectContext";
import { CompletionEntry } from "./CompletionEntry";
import { TextSpan } from "./TextSpan";

/**
 * Completion info returned for a position in a source file.
 */
export class CompletionInfo {
  /** @internal */
  readonly #context: ProjectContext;
  /** @internal */
  readonly #compilerObject: ts.WithMetadata<ts.CompletionInfo>;

  /** @private */
  constructor(context: ProjectContext, compilerObject: ts.WithMetadata<ts.CompletionInfo>) {
    this.#context = context;
    this.#compilerObject = compilerObject;
  }

  /** Gets the compiler completion info. */
  get compilerObject(): ts.WithMetadata<ts.CompletionInfo> {
    return this.#compilerObject;
  }

  /**
   * Gets the completion info flags.
   */
  getFlags(): ts.CompletionInfoFlags {
    return this.compilerObject.flags ?? ts.CompletionInfoFlags.None;
  }

  /**
   * Gets whether this is a global completion.
   */
  isGlobalCompletion(): boolean {
    return this.compilerObject.isGlobalCompletion;
  }

  /**
   * Gets whether this is a member completion.
   */
  isMemberCompletion(): boolean {
    return this.compilerObject.isMemberCompletion;
  }

  /**
   * Gets whether the current location also allows for a new identifier.
   */
  isNewIdentifierLocation(): boolean {
    return this.compilerObject.isNewIdentifierLocation;
  }

  /**
   * Gets whether the completion list is incomplete.
   */
  isIncomplete(): boolean {
    return Boolean(this.compilerObject.isIncomplete);
  }

  /**
   * Gets the optional replacement span, if present.
   */
  @Memoize
  getOptionalReplacementSpan(): TextSpan | undefined {
    const span = this.compilerObject.optionalReplacementSpan;
    return span == null ? undefined : new TextSpan(span);
  }

  /**
   * Gets the optional replacement span or throws if it does not exist.
   * @param message - Optional error message.
   */
  getOptionalReplacementSpanOrThrow(message?: string | (() => string)): TextSpan {
    return errors.throwIfNullOrUndefined(
      this.getOptionalReplacementSpan(),
      message ?? "Expected completion info to have an optional replacement span.",
    );
  }

  /**
   * Gets the completion entries.
   */
  @Memoize
  getEntries(): CompletionEntry[] {
    return this.compilerObject.entries.map(entry => new CompletionEntry(this.#context, entry));
  }

  /**
   * Gets the default commit characters for the completion entries, if present.
   */
  getDefaultCommitCharacters(): string[] | undefined {
    const characters = this.compilerObject.defaultCommitCharacters;
    return characters == null ? undefined : [...characters];
  }

  /**
   * Gets the default commit characters for the completion entries or throws if they do not exist.
   * @param message - Optional error message.
   */
  getDefaultCommitCharactersOrThrow(message?: string | (() => string)): string[] {
    return errors.throwIfNullOrUndefined(
      this.getDefaultCommitCharacters(),
      message ?? "Expected completion info to have default commit characters.",
    );
  }
}
