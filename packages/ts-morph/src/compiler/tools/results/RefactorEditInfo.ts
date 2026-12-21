import { ts } from "@ts-morph/common";
import { ProjectContext } from "../../../ProjectContext";
import { ApplyFileTextChangesOptions, FileTextChanges } from "./FileTextChanges";

/**
 * Set of edits to make in response to a refactor action, plus an optional location where renaming should be invoked from.
 */
export class RefactorEditInfo {
  /** @internal */
  readonly #context: ProjectContext;
  /** @internal */
  readonly #compilerObject: ts.RefactorEditInfo;
  /** @internal */
  #edits: FileTextChanges[] | undefined;

  /** @private */
  constructor(context: ProjectContext, compilerObject: ts.RefactorEditInfo) {
    this.#context = context;
    this.#compilerObject = compilerObject;
  }

  /** Gets the compiler refactor edit info. */
  get compilerObject() {
    return this.#compilerObject;
  }

  /**
   * Gets refactor file text changes
   */
  getEdits() {
    if (this.#edits == null) {
      const edits = this.compilerObject.edits;
      const result = new Array<FileTextChanges>(edits.length);
      for (let i = 0; i < edits.length; i++)
        result[i] = new FileTextChanges(this.#context, edits[i]);
      this.#edits = result;
    }
    return this.#edits;
  }

  /**
   * Gets the file path for a rename refactor.
   */
  getRenameFilePath() {
    return this.compilerObject.renameFilename;
  }

  /**
   * Location where renaming should be invoked from.
   */
  getRenameLocation() {
    return this.compilerObject.renameLocation;
  }

  /**
   * Executes the combined code actions.
   *
   * WARNING: This will cause all nodes to be forgotten in the changed files.
   * @options - Options used when applying the changes.
   */
  applyChanges(options?: ApplyFileTextChangesOptions) {
    for (const change of this.getEdits())
      change.applyChanges(options);

    return this;
  }

  // TODO: getCommands
}
