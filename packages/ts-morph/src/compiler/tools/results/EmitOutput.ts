import { ts } from "@ts-morph/common";
import { ProjectContext } from "../../../ProjectContext";
import { Diagnostic } from "./Diagnostic";
import { OutputFile } from "./OutputFile";

/**
 * Output of an emit on a single file.
 */
export class EmitOutput {
  /** @internal */
  readonly #context: ProjectContext;
  /** @internal */
  readonly #compilerObject: ts.EmitOutput;
  /** @internal */
  #diagnostics: Diagnostic[] | undefined;
  /** @internal */
  #outputFiles: OutputFile[] | undefined;

  /**
   * @private
   */
  constructor(context: ProjectContext, compilerObject: ts.EmitOutput) {
    this.#context = context;
    this.#compilerObject = compilerObject;
  }

  /**
   * TypeScript compiler emit result.
   */
  get compilerObject() {
    return this.#compilerObject;
  }

  /** Gets the diagnostics. */
  getDiagnostics() {
    if (this.#diagnostics == null) {
      const diagnostics = this.compilerObject.diagnostics;
      const result = new Array<Diagnostic>(diagnostics.length);
      const { compilerFactory } = this.#context;
      for (let i = 0; i < diagnostics.length; i++)
        result[i] = compilerFactory.getDiagnostic(diagnostics[i]);
      this.#diagnostics = result;
    }
    return this.#diagnostics;
  }

  /**
   * Gets if the emit was skipped.
   */
  getEmitSkipped() {
    return this.compilerObject.emitSkipped;
  }

  /**
   * Gets the output files.
   */
  getOutputFiles() {
    if (this.#outputFiles == null) {
      // tsgo keys output files by their path rather than storing it on the file.
      const result: OutputFile[] = [];
      for (const [filePath, file] of this.compilerObject.outputFiles)
        result.push(new OutputFile(this.#context, filePath, file));
      this.#outputFiles = result;
    }
    return this.#outputFiles;
  }
}
