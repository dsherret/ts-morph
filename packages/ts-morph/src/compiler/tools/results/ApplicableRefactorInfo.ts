import { Memoize, ts } from "@ts-morph/common";
import { RefactorActionInfo } from "./RefactorActionInfo";

/**
 * Set of one or more available refactoring actions, grouped under a parent refactoring.
 */
export class ApplicableRefactorInfo {
  /** @internal */
  readonly #compilerObject: ts.ApplicableRefactorInfo;

  /** @private */
  constructor(compilerObject: ts.ApplicableRefactorInfo) {
    this.#compilerObject = compilerObject;
  }

  /** Gets the compiler applicable refactor info. */
  get compilerObject(): ts.ApplicableRefactorInfo {
    return this.#compilerObject;
  }

  /**
   * Gets the programmatic name of the refactoring.
   */
  getName(): string {
    return this.compilerObject.name;
  }

  /**
   * Gets the description of the refactoring category.
   */
  getDescription(): string {
    return this.compilerObject.description;
  }

  /**
   * Gets whether the refactoring actions can be hoisted to the top level of a context menu.
   */
  isInlineable(): boolean {
    return this.compilerObject.inlineable ?? true;
  }

  /**
   * Gets the refactoring actions.
   */
  @Memoize
  getActions(): RefactorActionInfo[] {
    return this.compilerObject.actions.map(action => new RefactorActionInfo(action));
  }
}
