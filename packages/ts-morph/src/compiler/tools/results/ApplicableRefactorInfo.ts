import { ts } from "@ts-morph/common";
import { RefactorActionInfo } from "./RefactorActionInfo";

/**
 * Set of one or more available refactoring actions, grouped under a parent refactoring.
 */
export class ApplicableRefactorInfo {
  /** @internal */
  readonly #compilerObject: ts.ApplicableRefactorInfo;
  /** @internal */
  #actions: RefactorActionInfo[] | undefined;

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
  getActions(): RefactorActionInfo[] {
    if (this.#actions == null) {
      const actions = this.compilerObject.actions;
      const result = new Array<RefactorActionInfo>(actions.length);
      for (let i = 0; i < actions.length; i++)
        result[i] = new RefactorActionInfo(actions[i]);
      this.#actions = result;
    }
    return this.#actions;
  }
}
