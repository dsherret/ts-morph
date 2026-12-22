import { ts } from "@ts-morph/common";
import { ProjectContext } from "../../../ProjectContext";
import { ApplyFileTextChangesOptions, FileTextChanges } from "./FileTextChanges";

/**
 * Represents file changes.
 *
 * There are no `commands`: the compiler's combined code fixes are edits only,
 * so there is nothing to run alongside them.
 */
export class CombinedCodeActions {
  /** @internal */
  readonly #context: ProjectContext;
  /** @internal */
  readonly #compilerObject: ts.CombinedCodeActions;
  /** @internal */
  #changes: FileTextChanges[] | undefined;

  /** @private */
  constructor(context: ProjectContext, compilerObject: ts.CombinedCodeActions) {
    this.#context = context;
    this.#compilerObject = compilerObject;
  }

  /** Gets the compiler object. */
  get compilerObject() {
    return this.#compilerObject;
  }

  /** Text changes to apply to each file. */
  getChanges() {
    if (this.#changes == null) {
      const changes = this.compilerObject.changes;
      const result = new Array<FileTextChanges>(changes.length);
      for (let i = 0; i < changes.length; i++)
        result[i] = new FileTextChanges(this.#context, changes[i]);
      this.#changes = result;
    }
    return this.#changes;
  }

  /**
   * Executes the combined code actions.
   *
   * WARNING: This will cause all nodes to be forgotten in the changed files.
   * @options - Options used when applying the changes.
   */
  applyChanges(options?: ApplyFileTextChangesOptions) {
    for (const change of this.getChanges())
      change.applyChanges(options);

    return this;
  }
}
