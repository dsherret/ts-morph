import { errors, ts } from "@ts-morph/common";
import { ProjectContext } from "../../../ProjectContext";
import { Symbol } from "../../symbols";
import { SymbolDisplayPart } from "./SymbolDisplayPart";
import { TextSpan } from "./TextSpan";

/**
 * Represents a single completion entry.
 */
export class CompletionEntry {
  /** @internal */
  readonly #context: ProjectContext;
  /** @internal */
  readonly #compilerObject: ts.CompletionEntry;
  /** @internal */
  #replacementSpan: TextSpan | null | undefined;
  /** @internal */
  #sourceDisplay: SymbolDisplayPart[] | undefined;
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
   * Gets the script element kind.
   */
  getKind(): ts.ScriptElementKind {
    return this.compilerObject.kind;
  }

  /**
   * Gets the comma-separated kind modifiers (ex. `"export,declare"`).
   */
  getKindModifiers(): string {
    return this.compilerObject.kindModifiers ?? "";
  }

  /**
   * Gets the string used for sorting completion items.
   */
  getSortText(): string {
    return this.compilerObject.sortText;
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
   * Gets whether the insert text should be interpreted as a snippet.
   */
  isSnippet(): boolean {
    return Boolean(this.compilerObject.isSnippet);
  }

  /**
   * Gets the optional replacement span for this completion entry, if present.
   */
  getReplacementSpan(): TextSpan | undefined {
    if (this.#replacementSpan === undefined) {
      const span = this.compilerObject.replacementSpan;
      this.#replacementSpan = span == null ? null : new TextSpan(span);
    }
    return this.#replacementSpan ?? undefined;
  }

  /**
   * Gets the replacement span for this completion entry or throws if it does not exist.
   * @param message - Optional error message.
   */
  getReplacementSpanOrThrow(message?: string | (() => string)): TextSpan {
    return errors.throwIfNullOrUndefined(this.getReplacementSpan(), message ?? "Expected completion entry to have a replacement span.");
  }

  /**
   * Gets whether committing this completion entry requires additional code actions.
   */
  hasAction(): boolean {
    return Boolean(this.compilerObject.hasAction);
  }

  /**
   * Gets the identifier indicating where this completion came from, if present.
   */
  getSource(): string | undefined {
    return this.compilerObject.source;
  }

  /**
   * Gets the identifier indicating where this completion came from or throws if it does not exist.
   * @param message - Optional error message.
   */
  getSourceOrThrow(message?: string | (() => string)): string {
    return errors.throwIfNullOrUndefined(this.getSource(), message ?? "Expected completion entry to have a source.");
  }

  /**
   * Gets the human-readable description of the source.
   */
  getSourceDisplay(): SymbolDisplayPart[] {
    if (this.#sourceDisplay == null) {
      const parts = this.compilerObject.sourceDisplay;
      if (parts == null || parts.length === 0)
        this.#sourceDisplay = [];
      else {
        const { compilerFactory } = this.#context;
        const result = new Array<SymbolDisplayPart>(parts.length);
        for (let i = 0; i < parts.length; i++)
          result[i] = compilerFactory.getSymbolDisplayPart(parts[i]);
        this.#sourceDisplay = result;
      }
    }
    return this.#sourceDisplay;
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
   * Gets whether this completion should be highlighted as recommended.
   */
  isRecommended(): boolean {
    return Boolean(this.compilerObject.isRecommended);
  }

  /**
   * Gets whether this completion was generated from traversing the name table of an unchecked JS file.
   */
  isFromUncheckedFile(): boolean {
    return Boolean(this.compilerObject.isFromUncheckedFile);
  }

  /**
   * Gets whether this completion is an auto-import from a package.json dependency.
   */
  isPackageJsonImport(): boolean {
    return Boolean(this.compilerObject.isPackageJsonImport);
  }

  /**
   * Gets whether this completion is an import statement completion.
   */
  isImportStatementCompletion(): boolean {
    return Boolean(this.compilerObject.isImportStatementCompletion);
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

  /**
   * Gets the opaque completion entry data to pass back to `getCompletionEntryDetails`, if present.
   */
  getData(): ts.CompletionEntryData | undefined {
    return this.compilerObject.data;
  }

  /**
   * Gets the completion entry data or throws if it does not exist.
   * @param message - Optional error message.
   */
  getDataOrThrow(message?: string | (() => string)): ts.CompletionEntryData {
    return errors.throwIfNullOrUndefined(this.getData(), message ?? "Expected completion entry to have data.");
  }

  /**
   * Gets the commit characters for this completion entry, if present.
   */
  getCommitCharacters(): string[] | undefined {
    const characters = this.compilerObject.commitCharacters;
    return characters == null ? undefined : [...characters];
  }

  /**
   * Gets the commit characters for this completion entry or throws if they do not exist.
   * @param message - Optional error message.
   */
  getCommitCharactersOrThrow(message?: string | (() => string)): string[] {
    return errors.throwIfNullOrUndefined(this.getCommitCharacters(), message ?? "Expected completion entry to have commit characters.");
  }
}
