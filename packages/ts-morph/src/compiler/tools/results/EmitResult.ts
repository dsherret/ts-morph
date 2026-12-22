import { ts } from "@ts-morph/common";
import { ProjectContext } from "../../../ProjectContext";
import { Diagnostic } from "./Diagnostic";

/**
 * Result of an emit.
 */
export class EmitResult {
  /** @internal */
  protected readonly _context: ProjectContext;
  /** @internal */
  protected readonly _compilerObject: ts.EmitResult;
  /** @internal */
  readonly #diagnostics: Diagnostic[];

  /**
   * @private
   */
  constructor(context: ProjectContext, compilerObject: ts.EmitResult) {
    this._context = context;
    this._compilerObject = compilerObject;

    // memoize because diagnostics have dependencies that need to be memoized
    const compilerDiagnostics = compilerObject.diagnostics;
    const diagnostics = new Array<Diagnostic>(compilerDiagnostics.length);
    for (let i = 0; i < compilerDiagnostics.length; i++)
      diagnostics[i] = context.compilerFactory.getDiagnostic(compilerDiagnostics[i]);
    this.#diagnostics = diagnostics;
  }

  /**
   * TypeScript compiler emit result.
   */
  get compilerObject() {
    return this._compilerObject;
  }

  /**
   * If the emit was skipped.
   */
  getEmitSkipped() {
    return this.compilerObject.emitSkipped;
  }

  /**
   * Contains declaration emit diagnostics.
   *
   * If the `noEmitOnError` compiler option is true, this will also include the program's semantic, syntactic, global, options, and if enabled declaration diagnostics.
   * @remarks If you are looking for non-declaration emit diagnostics, then call `Project#getPreEmitDiagnostics()` or get specific diagnostics available from the program.
   */
  getDiagnostics() {
    return this.#diagnostics;
  }

  /*
    // this requires the listEmittedFiles compiler option to be true, but that's not public...
    // todo: revaluate this to see if they've made it public yet
    getEmittedFilePaths() {
        return this.compilerEmitResult.emittedFiles;
    }
    */
}
