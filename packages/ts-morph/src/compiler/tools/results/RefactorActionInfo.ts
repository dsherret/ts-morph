import { errors, ts } from "@ts-morph/common";

/**
 * Represents a single refactoring action.
 */
export class RefactorActionInfo {
  /** @internal */
  readonly #compilerObject: ts.RefactorActionInfo;

  /** @private */
  constructor(compilerObject: ts.RefactorActionInfo) {
    this.#compilerObject = compilerObject;
  }

  /** Gets the compiler refactor action info. */
  get compilerObject(): ts.RefactorActionInfo {
    return this.#compilerObject;
  }

  /**
   * Gets the programmatic name of the refactoring action.
   */
  getName(): string {
    return this.compilerObject.name;
  }

  /**
   * Gets the description of the refactoring action.
   */
  getDescription(): string {
    return this.compilerObject.description;
  }

  /**
   * Gets the hierarchical dotted name of the refactor action, if present.
   */
  getKind(): string | undefined {
    return this.compilerObject.kind;
  }

  /**
   * Gets the hierarchical dotted name of the refactor action or throws if it does not exist.
   * @param message - Optional error message.
   */
  getKindOrThrow(message?: string | (() => string)): string {
    return errors.throwIfNullOrUndefined(this.getKind(), message ?? "Expected refactor action info to have a kind.");
  }

  /**
   * Gets a message explaining why the refactoring cannot be applied in the current context, if present.
   */
  getNotApplicableReason(): string | undefined {
    return this.compilerObject.notApplicableReason;
  }

  /**
   * Gets the not-applicable reason or throws if it does not exist.
   * @param message - Optional error message.
   */
  getNotApplicableReasonOrThrow(message?: string | (() => string)): string {
    return errors.throwIfNullOrUndefined(
      this.getNotApplicableReason(),
      message ?? "Expected refactor action info to have a not-applicable reason.",
    );
  }

  /**
   * Gets whether the action requires additional arguments when calling `getEditsForRefactor`.
   */
  isInteractive(): boolean {
    return Boolean(this.compilerObject.isInteractive);
  }

  /**
   * Gets the range of code the refactoring will be applied to, if present.
   */
  getRange(): ts.RefactorActionInfo["range"] {
    return this.compilerObject.range;
  }

  /**
   * Gets the range of code the refactoring will be applied to or throws if it does not exist.
   * @param message - Optional error message.
   */
  getRangeOrThrow(message?: string | (() => string)): NonNullable<ts.RefactorActionInfo["range"]> {
    return errors.throwIfNullOrUndefined(this.getRange(), message ?? "Expected refactor action info to have a range.");
  }
}
