import { errors, ts } from "@ts-morph/common";
import { SourceFile } from "../../../compiler";
import { ProjectContext } from "../../../ProjectContext";
import { TextChange } from "./TextChange";

const NO_MARK_IN_PROJECT_OPTIONS = { markInProject: false, scriptKind: undefined } as const;

export interface ApplyFileTextChangesOptions {
  /**
   * If a file should be overwritten when the file text change is for a new file, but the file currently exists.
   */
  overwrite?: boolean;
}

export class FileTextChanges {
  /** @internal */
  readonly #context: ProjectContext;
  /** @internal */
  readonly #compilerObject: ts.FileTextChanges;
  /** @internal */
  readonly #sourceFile: SourceFile | undefined;
  /** @internal */
  readonly #existingFileExists: boolean;
  /** @internal */
  #isApplied: true | undefined;
  /** @internal */
  #textChanges: TextChange[] | undefined;

  /** @private */
  constructor(context: ProjectContext, compilerObject: ts.FileTextChanges) {
    this.#context = context;
    this.#compilerObject = compilerObject;

    const file = context.compilerFactory
      .addOrGetSourceFileFromFilePath(context.fileSystemWrapper.getStandardizedAbsolutePath(compilerObject.fileName), NO_MARK_IN_PROJECT_OPTIONS);
    this.#existingFileExists = file != null;
    if (!compilerObject.isNewFile)
      this.#sourceFile = file;
  }

  /**
   * Gets the file path.
   */
  getFilePath() {
    return this.#compilerObject.fileName;
  }

  /**
   * Gets the source file if it was in the cache at the time of this class' creation.
   */
  getSourceFile() {
    return this.#sourceFile;
  }

  /**
   * Gets the text changes
   */
  getTextChanges() {
    if (this.#textChanges == null) {
      const changes = this.#compilerObject.textChanges;
      const result = new Array<TextChange>(changes.length);
      for (let i = 0; i < changes.length; i++)
        result[i] = new TextChange(changes[i]);
      this.#textChanges = result;
    }
    return this.#textChanges;
  }

  /**
   * Applies the text changes to the file. This modifies and possibly creates a new source file.
   *
   * WARNING: This will forget any previously navigated descendant nodes in the source file.
   * @param options - Options for applying the text changes to the file.
   */
  applyChanges(options?: ApplyFileTextChangesOptions) {
    if (this.#isApplied)
      return;

    const overwrite = options?.overwrite;
    if (this.isNewFile() && this.#existingFileExists && !overwrite) {
      throw new errors.InvalidOperationError(
        `Cannot apply file text change for creating a new file when the `
          + `file exists at path ${this.getFilePath()}. Did you mean to provide the overwrite option?`,
      );
    }

    let file: SourceFile | undefined;
    if (this.isNewFile())
      file = this.#context.project.createSourceFile(this.getFilePath(), "", { overwrite });
    else
      file = this.getSourceFile();

    if (file == null) {
      throw new errors.InvalidOperationError(
        `Cannot apply file text change to modify existing file `
          + `that doesn't exist at path: ${this.getFilePath()}`,
      );
    }

    file.applyTextChanges(this.getTextChanges());
    file._markAsInProject();
    this.#isApplied = true;

    return this;
  }

  /**
   * Gets if this change is for creating a new file.
   */
  isNewFile() {
    return !!this.#compilerObject.isNewFile;
  }
}
