import { errors, ResolutionMode, ts } from "@ts-morph/common";
import { TextRange } from "../../common";
import { SourceFile } from "../../module";

export class FileReference extends TextRange<ts.FileReference> {
  /* @private */
  constructor(compilerObject: ts.FileReference, sourceFile: SourceFile) {
    super(compilerObject, sourceFile);
  }

  /** Gets the referenced file name. */
  getFileName() {
    return this.compilerObject.fileName;
  }

  /** Gets the resolution mode specified on the reference directive, if any. */
  getResolutionMode(): ResolutionMode {
    const mode = this.compilerObject.resolutionMode;
    return mode === ts.ModuleKind.ESNext || mode === ts.ModuleKind.CommonJS ? mode : undefined;
  }

  /**
   * Gets the resolution mode specified on the reference directive, or throws if it does not exist.
   * @param message - Optional error message.
   */
  getResolutionModeOrThrow(message?: string | (() => string)): NonNullable<ResolutionMode> {
    return errors.throwIfNullOrUndefined(
      this.getResolutionMode(),
      message ?? "Expected to find a resolution mode on the file reference.",
    );
  }

  /** Gets if the reference directive has `preserve="true"`. */
  isPreserved(): boolean {
    return this.compilerObject.preserve ?? false;
  }
}
