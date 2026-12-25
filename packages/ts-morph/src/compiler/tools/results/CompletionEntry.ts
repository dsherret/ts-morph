import { errors, ts } from "@ts-morph/common";
import { ProjectContext } from "../../../ProjectContext";
import { Symbol } from "../../symbols";

/**
 * Represents a single completion entry.
 */
export class CompletionEntry {
  /** @internal */
  readonly #context: ProjectContext;
  /** @internal */
  readonly #compilerObject: ts.CompletionEntry;
  /** @internal */
  #symbol: Symbol | null | undefined;

  /** @private */
  constructor(context: ProjectContext, compilerObject: ts.CompletionEntry) {
    this.#context = context;
    this.#compilerObject = compilerObject;
  }

  /** Gets the compiler completion entry. */
  get compilerObject(): ts.CompletionEntry {
    return this.#compilerObject;
  }

  /**
   * Gets the completion entry name.
   */
  getName(): string {
    return this.compilerObject.name;
  }

  /**
   * Gets the completion item kind, if present.
   */
  getKind(): ts.CompletionItemKind | undefined {
    return this.compilerObject.kind;
  }

  /**
   * Gets the completion item kind or throws if it does not exist.
   * @param message - Optional error message.
   */
  getKindOrThrow(message?: string | (() => string)): ts.CompletionItemKind {
    return errors.throwIfNullOrUndefined(this.getKind(), message ?? "Expected completion entry to have a kind.");
  }

  /**
   * Gets the string used for sorting completion items, if present.
   */
  getSortText(): string | undefined {
    return this.compilerObject.sortText;
  }

  /**
   * Gets the string used for sorting completion items or throws if it does not exist.
   * @param message - Optional error message.
   */
  getSortTextOrThrow(message?: string | (() => string)): string {
    return errors.throwIfNullOrUndefined(this.getSortText(), message ?? "Expected completion entry to have sort text.");
  }

  /**
   * Gets the text to insert instead of the name, if present.
   */
  getInsertText(): string | undefined {
    return this.compilerObject.insertText;
  }

  /**
   * Gets the text to insert instead of the name or throws if it does not exist.
   * @param message - Optional error message.
   */
  getInsertTextOrThrow(message?: string | (() => string)): string {
    return errors.throwIfNullOrUndefined(this.getInsertText(), message ?? "Expected completion entry to have insert text.");
  }

  /**
   * Gets the string used when filtering completion items, if present.
   */
  getFilterText(): string | undefined {
    return this.compilerObject.filterText;
  }

  /**
   * Gets the string used when filtering completion items or throws if it does not exist.
   * @param message - Optional error message.
   */
  getFilterTextOrThrow(message?: string | (() => string)): string {
    return errors.throwIfNullOrUndefined(this.getFilterText(), message ?? "Expected completion entry to have filter text.");
  }

  /**
   * Gets the detail string for this completion item, if present.
   */
  getDetail(): string | undefined {
    return this.compilerObject.detail;
  }

  /**
   * Gets the detail string for this completion item or throws if it does not exist.
   * @param message - Optional error message.
   */
  getDetailOrThrow(message?: string | (() => string)): string {
    return errors.throwIfNullOrUndefined(this.getDetail(), message ?? "Expected completion entry to have detail.");
  }

  /**
   * Gets additional details for the label, if present.
   */
  getLabelDetails(): ts.CompletionEntryLabelDetails | undefined {
    return this.compilerObject.labelDetails;
  }

  /**
   * Gets additional details for the label or throws if they do not exist.
   * @param message - Optional error message.
   */
  getLabelDetailsOrThrow(message?: string | (() => string)): ts.CompletionEntryLabelDetails {
    return errors.throwIfNullOrUndefined(this.getLabelDetails(), message ?? "Expected completion entry to have label details.");
  }

  /**
   * Gets the symbol for this completion entry when `includeSymbol: true` was specified.
   */
  getSymbol(): Symbol | undefined {
    if (this.#symbol === undefined) {
      const symbol = this.compilerObject.symbol;
      this.#symbol = symbol == null ? null : this.#context.compilerFactory.getSymbol(symbol);
    }
    return this.#symbol ?? undefined;
  }

  /**
   * Gets the symbol for this completion entry or throws if it does not exist.
   * @param message - Optional error message.
   */
  getSymbolOrThrow(message?: string | (() => string)): Symbol {
    return errors.throwIfNullOrUndefined(this.getSymbol(), message ?? "Expected completion entry to have a symbol.");
  }
}
