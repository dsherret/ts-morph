import { DiagnosticCategory, StandardizedFilePath, StringUtils, ts } from "@ts-morph/common";
import { ProjectContext } from "../../../ProjectContext";
import { SourceFile } from "../../ast";
import { DiagnosticMessageChain } from "./DiagnosticMessageChain";

const MARK_NOT_IN_PROJECT_OPTIONS = { markInProject: false } as const;

/**
 * Diagnostic.
 */
export class Diagnostic<TCompilerObject extends ts.Diagnostic = ts.Diagnostic> {
  /** @internal */
  readonly _context: ProjectContext | undefined;
  /** @internal */
  readonly _compilerObject: TCompilerObject;
  /** @internal */
  readonly #sourceFile: SourceFile | undefined;

  /** @private */
  constructor(context: ProjectContext | undefined, compilerObject: TCompilerObject) {
    this._context = context;
    this._compilerObject = compilerObject;

    if (context != null) {
      const file = compilerObject.file;
      if (file != null) {
        // avoid adding parsed tsconfig files to the project cache when wrapping config diagnostics
        this.#sourceFile = "configFileSpecs" in file
          ? context.compilerFactory.getSourceFileFromCacheFromFilePath(file.fileName as StandardizedFilePath)
          : context.compilerFactory.getSourceFile(file, MARK_NOT_IN_PROJECT_OPTIONS);
      }
    }
  }

  /**
   * Gets the underlying compiler diagnostic.
   */
  get compilerObject(): TCompilerObject {
    return this._compilerObject;
  }

  /**
   * Gets the source file.
   */
  getSourceFile(): SourceFile | undefined {
    return this.#sourceFile;
  }

  /**
   * Gets the message text.
   */
  getMessageText(): string | DiagnosticMessageChain {
    const messageText = this._compilerObject.messageText;
    if (typeof messageText === "string")
      return messageText;

    if (this._context == null)
      return new DiagnosticMessageChain(messageText);
    else
      return this._context.compilerFactory.getDiagnosticMessageChain(messageText);
  }

  /**
   * Gets the line number.
   */
  getLineNumber() {
    const start = this.getStart();
    if (start == null)
      return undefined;
    const sourceFile = this.getSourceFile();
    if (sourceFile != null)
      return StringUtils.getLineNumberAtPos(sourceFile.getFullText(), start);
    const compilerFile = this.compilerObject.file;
    return compilerFile == null ? undefined : StringUtils.getLineNumberAtPos(compilerFile.text, start);
  }

  /**
   * Gets the start.
   */
  getStart() {
    return this.compilerObject.start;
  }

  /**
   * Gets the length.
   */
  getLength() {
    return this.compilerObject.length;
  }

  /**
   * Gets the diagnostic category.
   */
  getCategory(): DiagnosticCategory {
    return this.compilerObject.category;
  }

  /**
   * Gets the code of the diagnostic.
   */
  getCode() {
    return this.compilerObject.code;
  }

  /**
   * Gets the source.
   */
  getSource() {
    return this.compilerObject.source;
  }
}
