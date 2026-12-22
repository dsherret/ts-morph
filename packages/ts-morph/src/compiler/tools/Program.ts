import {
  errors,
  FileUtils,
  getEmitModuleResolutionKind,
  ModuleResolutionKind,
  nameof,
  ResolutionMode,
  StandardizedFilePath,
  StringUtils,
  ts,
  TsConfigResolver,
} from "@ts-morph/common";
import { ProjectContext } from "../../ProjectContext";
import { StringLiteralLike } from "../ast/aliases";
import { SourceFile } from "../ast/module";
import { Diagnostic, EmitResult, MemoryEmitResult, MemoryEmitResultFile } from "./results";
import { TypeChecker } from "./TypeChecker";

const MARK_NOT_IN_PROJECT_OPTIONS = { markInProject: false } as const;

/**
 * Options for emitting from a Program.
 */
export interface ProgramEmitOptions extends EmitOptions {
  /**
   * Called for each output file instead of writing it to the file system.
   *
   * `sourceFiles` holds at most the one file the output came from: the compiler
   * reports a single originating file per output, so a bundled output cannot
   * list every file that fed it.
   */
  writeFile?: ts.WriteFileCallback;
}

/**
 * Options for emitting.
 */
export interface EmitOptions extends EmitOptionsBase {
  /**
   * Optional source file to only emit.
   */
  targetSourceFile?: SourceFile;
}

/**
 * Options common to every emit.
 *
 * There is no hook for custom transformers: the emitter runs inside the
 * compiler and does not accept JavaScript transforms.
 */
export interface EmitOptionsBase {
  /**
   * Whether only .d.ts files should be emitted.
   */
  emitOnlyDtsFiles?: boolean;
  /**
   * Optional cancellation token.
   */
  cancellationToken?: ts.CancellationToken;
}

/** @internal */
export interface ProgramCreationData {
  context: ProjectContext;
  configFileParsingDiagnostics: ts.Diagnostic[];
}

/**
 * Wrapper around Program.
 */
export class Program {
  /** @internal */
  readonly #context: ProjectContext;
  /** @internal */
  readonly #typeChecker: TypeChecker;
  /** @internal */
  #configFileParsingDiagnostics: ts.Diagnostic[];
  /** @internal */
  #isDisposed = false;

  /** @private */
  constructor(opts: ProgramCreationData) {
    this.#context = opts.context;
    this.#configFileParsingDiagnostics = opts.configFileParsingDiagnostics;
    this.#typeChecker = new TypeChecker(this.#context);
    this._reset();
  }

  /**
   * Gets the underlying compiler program.
   */
  get compilerObject(): ts.Program {
    if (this.#isDisposed)
      throw new errors.InvalidOperationError("Cannot perform this operation on a disposed Program.");
    return this.#context.compilerFactory.documentRegistry.program;
  }

  /**
   * Resets the program.
   *
   * The tsgo session reopens the project for whatever has changed the next time
   * anything reads it, so the program and the checker are always the current
   * snapshot's; there is nothing to recreate here beyond pointing the checker
   * back at them.
   * @internal
   */
  _reset() {
    if (this.#isDisposed)
      return;
    // cache external library status before the next snapshot is opened
    this.#context.inProjectCoordinator.memoizeExternalLibraryFiles();
    this.#typeChecker._reset(() => this.#context.compilerFactory.documentRegistry.checker);
  }

  /**
   * Disposes the program, releasing references to the underlying compiler program.
   * @internal
   */
  _dispose() {
    if (this.#isDisposed)
      return;

    this.#isDisposed = true;
    this.#configFileParsingDiagnostics = [];
    this.#typeChecker._reset(() => {
      throw new errors.InvalidOperationError("Cannot perform this operation on a disposed TypeChecker.");
    });
  }

  /**
   * Get the program's type checker.
   */
  getTypeChecker() {
    return this.#typeChecker;
  }

  /**
   * Gets all the source files in the program (including external and default library files).
   */
  getSourceFiles(): SourceFile[] {
    const compilerProgram = this.compilerObject;
    const fileNames = compilerProgram.getSourceFileNames();
    if (fileNames.length === 0)
      return [];
    const { compilerFactory } = this.#context;
    const files: SourceFile[] = [];
    for (let i = 0; i < fileNames.length; i++) {
      const fileName = fileNames[i];
      const existing = compilerFactory.getSourceFileFromCacheFromFilePath(fileName as string as StandardizedFilePath);
      if (existing != null) {
        files.push(existing);
      } else {
        const sf = compilerProgram.getSourceFile(fileName);
        if (sf != null)
          files.push(compilerFactory.getSourceFile(sf, MARK_NOT_IN_PROJECT_OPTIONS));
      }
    }
    return files;
  }

  /**
   * Gets the project references for the program, if any.
   */
  getProjectReferences(): ReadonlyArray<ts.ProjectReference> | undefined {
    return this.compilerObject.getProjectReferences();
  }

  /**
   * Gets the resolved project references for the program, if any.
   */
  getResolvedProjectReferences(): ReadonlyArray<ts.ResolvedProjectReference | undefined> | undefined {
    const refs = this.compilerObject.getProjectReferences();
    if (refs == null)
      return undefined;
    const visited = new Map<StandardizedFilePath, ts.ResolvedProjectReference>();
    return refs.map(ref => this.#resolveProjectReference(ref, visited));
  }

  #resolveProjectReference(
    ref: ts.ProjectReference,
    visited: Map<StandardizedFilePath, ts.ResolvedProjectReference>,
  ): ts.ResolvedProjectReference | undefined {
    const { fileSystemWrapper } = this.#context;
    const refPath = fileSystemWrapper.getStandardizedAbsolutePath(ref.path);
    let configFilePath: StandardizedFilePath;
    if (fileSystemWrapper.fileExistsSync(refPath)) {
      configFilePath = refPath;
    } else if (fileSystemWrapper.directoryExistsSync(refPath)) {
      const candidate = FileUtils.pathJoin(refPath, "tsconfig.json");
      if (!fileSystemWrapper.fileExistsSync(candidate))
        return undefined;
      configFilePath = candidate;
    } else {
      return undefined;
    }

    const existing = visited.get(configFilePath);
    if (existing != null)
      return existing;

    const encoding = this.#context.getEncoding();
    const text = fileSystemWrapper.readFileSync(configFilePath, encoding);
    const sourceFile = this.#context.compilerFactory.documentRegistry.parseDetachedSourceFile(configFilePath, text, ts.ScriptKind.JSON);
    const commandLine = new TsConfigResolver(fileSystemWrapper, configFilePath, encoding).getParsedCommandLine();
    const resolved: ts.ResolvedProjectReference = { sourceFile, commandLine };
    visited.set(configFilePath, resolved);
    if (commandLine.projectReferences != null && commandLine.projectReferences.length > 0)
      resolved.references = commandLine.projectReferences.map(child => this.#resolveProjectReference(child, visited));
    return resolved;
  }

  /**
   * Asynchronously emits the TypeScript files as JavaScript files.
   * @param options - Options for emitting.
   */
  async emit(options: ProgramEmitOptions = {}) {
    if (options.writeFile) {
      const message = `Cannot specify a ${nameof<ProgramEmitOptions>("writeFile")} option when emitting asynchrously. `
        + `Use ${nameof<Program>("emitSync")}() instead.`;
      throw new errors.InvalidOperationError(message);
    }

    const { fileSystemWrapper } = this.#context;
    const output = this.#getEmitOutput(options);
    const promises: Promise<void>[] = [];
    try {
      for (const [filePath, file] of output.outputFiles) {
        options.cancellationToken?.throwIfCancellationRequested();
        promises.push(fileSystemWrapper.writeFile(fileSystemWrapper.getStandardizedAbsolutePath(filePath), file.text));
      }
    } catch (err) {
      await Promise.allSettled(promises);
      throw err;
    }
    await Promise.all(promises);
    return new EmitResult(this.#context, toEmitResult(output));
  }

  /**
   * Synchronously emits the TypeScript files as JavaScript files.
   * @param options - Options for emitting.
   * @remarks Use `emit()` as the asynchronous version will be much faster.
   */
  emitSync(options: ProgramEmitOptions = {}) {
    const { fileSystemWrapper } = this.#context;
    const output = this.#getEmitOutput(options);
    for (const [filePath, file] of output.outputFiles) {
      const standardizedFilePath = fileSystemWrapper.getStandardizedAbsolutePath(filePath);
      if (options.writeFile) {
        const hasBom = StringUtils.hasBom(file.text);
        options.writeFile(standardizedFilePath, hasBom ? StringUtils.stripBom(file.text) : file.text, hasBom, undefined, this.#getEmitSourceFiles(file));
      } else {
        fileSystemWrapper.writeFileSync(standardizedFilePath, file.text);
      }
    }
    return new EmitResult(this.#context, toEmitResult(output));
  }

  /**
   * The source files an output file came from, for a write callback.
   *
   * tsgo names a single originating file per output, so this is empty or a
   * one-element list; a file the program does not know is skipped.
   * @internal
   */
  #getEmitSourceFiles(file: ts.OutputFile): ts.SourceFile[] {
    if (file.sourceFileName == null)
      return [];
    const sourceFile = this.compilerObject.getSourceFile(file.sourceFileName);
    return sourceFile == null ? [] : [sourceFile];
  }

  /**
   * Emits the TypeScript files to JavaScript files to memory.
   * @param options - Options for emitting.
   */
  emitToMemory(options: EmitOptions = {}) {
    const output = this.#getEmitOutput(options);
    const { fileSystemWrapper } = this.#context;
    const sourceFiles: MemoryEmitResultFile[] = [];
    // tsgo keys the output by path rather than storing it on the file.
    for (const [filePath, file] of output.outputFiles) {
      const hasBom = StringUtils.hasBom(file.text);
      sourceFiles.push({
        filePath: fileSystemWrapper.getStandardizedAbsolutePath(filePath),
        text: hasBom ? StringUtils.stripBom(file.text) : file.text,
        writeByteOrderMark: hasBom,
      });
    }
    return new MemoryEmitResult(this.#context, toEmitResult(output), sourceFiles);
  }

  /**
   * The output for a single file.
   *
   * A project emit cannot be restricted to one file in tsgo, so a targeted emit
   * asks the program for that file's output and writes it out here instead. tsgo
   * splits emit into a JavaScript half and a declaration half, so both are asked
   * for and merged whenever declarations are on.
   * @internal
   */
  _getEmitOutputForFilePath(filePath: string, emitOnlyDtsFiles?: boolean, forceDtsEmit?: boolean): ts.EmitOutput {
    const program = this.compilerObject;
    const compilerOptions = program.getCompilerOptions();
    const emitsDeclarations = !!(compilerOptions.declaration || compilerOptions.composite || forceDtsEmit);
    const notEmitted = this.#getNotEmittedOutput(filePath, compilerOptions);
    if (notEmitted != null) {
      if (!forceDtsEmit)
        return notEmitted;
      const declarations = program.getDeclarationEmit([filePath]);
      return withOrderedOutputFiles({
        emitSkipped: true,
        diagnostics: [...notEmitted.diagnostics, ...declarations.diagnostics],
        outputFiles: declarations.outputFiles,
      });
    }
    // `emitDeclarationOnly` restricts the emit the same way the option does, and
    // leaves nothing to emit at all when no declarations are being produced.
    if (emitOnlyDtsFiles || compilerOptions.emitDeclarationOnly)
      return emitsDeclarations ? withOrderedOutputFiles(program.getDeclarationEmit([filePath])) : emitSkipped();
    const javaScript = program.getJavaScriptEmit([filePath]);
    if (!emitsDeclarations)
      return withOrderedOutputFiles(javaScript);

    const declarations = program.getDeclarationEmit([filePath]);
    return withOrderedOutputFiles({
      emitSkipped: javaScript.emitSkipped && declarations.emitSkipped,
      diagnostics: [...javaScript.diagnostics, ...declarations.diagnostics],
      outputFiles: new Map([...javaScript.outputFiles, ...declarations.outputFiles]),
    });
  }

  /**
   * The result of a targeted emit the compiler options forbid, if they do.
   *
   * A per-file emit in tsgo is a forced one: it produces the output whatever the
   * options say and reports nothing skipped. `noEmit` and `noEmitOnError` are
   * therefore answered here, the way the compiler answers them for a
   * whole-project emit.
   * @internal
   */
  #getNotEmittedOutput(filePath: string, compilerOptions: ts.CompilerOptions): ts.EmitOutput | undefined {
    if (compilerOptions.noEmit)
      return emitSkipped();
    if (!compilerOptions.noEmitOnError)
      return undefined;

    const program = this.compilerObject;
    let diagnostics: readonly ts.Diagnostic[] = [
      ...this.#configFileParsingDiagnostics,
      ...program.getSyntacticDiagnostics(filePath),
      ...program.getGlobalDiagnostics(),
      ...program.getSemanticDiagnostics(filePath),
    ];
    if (diagnostics.length === 0 && (compilerOptions.declaration || compilerOptions.composite))
      diagnostics = program.getDeclarationDiagnostics();
    return diagnostics.length === 0 ? undefined : emitSkipped(diagnostics);
  }

  /**
   * The output of the emit the options describe, without writing anything.
   *
   * The whole-project emit goes through `emitToString` rather than the compiler's
   * own `emit` so that ts-morph writes the files itself: tsgo emits through the
   * session's file system, which knows nothing of ts-morph's queued operations,
   * write log or `isSaved` bookkeeping.
   */
  #getEmitOutput(options: EmitOptions): ts.EmitOutput {
    options.cancellationToken?.throwIfCancellationRequested();
    if (options.targetSourceFile != null)
      return this._getEmitOutputForFilePath(options.targetSourceFile.getFilePath(), options.emitOnlyDtsFiles);
    return withOrderedOutputFiles(this.compilerObject.emitToString(getEmitOnly(options)));
  }

  /**
   * Gets the syntactic diagnostics.
   *
   * These are `Diagnostic`s — there is no separate `DiagnosticWithLocation`
   * type; see {@link Diagnostic#getSourceFile}.
   * @param sourceFile - Optional source file to filter by.
   * @param cancellationToken - Optional cancellation token.
   */
  getSyntacticDiagnostics(sourceFile?: SourceFile, cancellationToken?: ts.CancellationToken): Diagnostic[] {
    cancellationToken?.throwIfCancellationRequested();
    return this.#mapDiagnostics(this.compilerObject.getSyntacticDiagnostics(sourceFile?.getFilePath()));
  }

  /**
   * Gets the semantic diagnostics.
   * @param sourceFile - Optional source file to filter by.
   * @param cancellationToken - Optional cancellation token.
   */
  getSemanticDiagnostics(sourceFile?: SourceFile, cancellationToken?: ts.CancellationToken): Diagnostic[] {
    cancellationToken?.throwIfCancellationRequested();
    return this.#mapDiagnostics(this.compilerObject.getSemanticDiagnostics(sourceFile?.getFilePath()));
  }

  /**
   * Gets the declaration diagnostics.
   * @param sourceFile - Optional source file to filter by.
   * @param cancellationToken - Optional cancellation token.
   */
  getDeclarationDiagnostics(sourceFile?: SourceFile, cancellationToken?: ts.CancellationToken): Diagnostic[] {
    cancellationToken?.throwIfCancellationRequested();
    return this.#mapDiagnostics(this.compilerObject.getDeclarationDiagnostics(sourceFile?.getFilePath()));
  }

  /**
   * Gets the global diagnostics.
   *
   * These are the checker's — a missing global type and the like. tsgo's own
   * global category also carries the options diagnostics that
   * `Program#getProgramDiagnostics` reports, which the `typescript` package kept
   * out of this one.
   * @param cancellationToken - Optional cancellation token.
   */
  getGlobalDiagnostics(cancellationToken?: ts.CancellationToken): Diagnostic[] {
    cancellationToken?.throwIfCancellationRequested();
    return this.#mapDiagnostics(ts.getCheckerGlobalDiagnostics(this.compilerObject));
  }

  /**
   * Gets the options diagnostics.
   * @param cancellationToken - Optional cancellation token.
   */
  getOptionsDiagnostics(cancellationToken?: ts.CancellationToken): Diagnostic[] {
    cancellationToken?.throwIfCancellationRequested();
    return this.#mapDiagnostics(this.compilerObject.getProgramDiagnostics());
  }

  /**
   * Gets the diagnostics found when parsing the tsconfig.json file.
   *
   * These are the ones the project's own tsconfig produced. Asking the compiler
   * object would instead report on the synthetic config the document registry
   * opens its project from, which the user never wrote.
   */
  getConfigFileParsingDiagnostics(): Diagnostic[] {
    return this.#mapDiagnostics(this.#configFileParsingDiagnostics);
  }

  /**
   * Gets the emit module resolution kind.
   */
  getEmitModuleResolutionKind(): ModuleResolutionKind {
    if (this.#isDisposed)
      throw new errors.InvalidOperationError("Cannot perform this operation on a disposed Program.");
    return getEmitModuleResolutionKind(this.#context.compilerOptions.get());
  }

  /**
   * Gets the resolution mode for a module reference node in the given source file.
   * @param file - Source file containing the usage.
   * @param usage - Module specifier string literal or no-substitution template literal.
   */
  getModeForUsageLocation(file: SourceFile, usage: StringLiteralLike): ResolutionMode {
    const mode = this.compilerObject.getModeForUsageLocation(file.compilerNode.fileName, usage.compilerNode);
    return mode === ts.ModuleKind.ESNext || mode === ts.ModuleKind.CommonJS ? mode : undefined;
  }

  /**
   * Gets if the provided source file was discovered while loading an external library.
   * @param sourceFile - Source file.
   */
  isSourceFileFromExternalLibrary(sourceFile: SourceFile) {
    // Do not use compilerObject.isSourceFileFromExternalLibrary because that method
    // will become out of date after a manipulation has happened to a source file.
    // Read more in sourceFile.isFromExternalLibrary()'s method body.
    return sourceFile.isFromExternalLibrary();
  }

  /**
   * Gets if the provided source file is a default library.
   * @param sourceFile - Source file.
   */
  isSourceFileDefaultLibrary(sourceFile: SourceFile): boolean {
    return this.compilerObject.isSourceFileDefaultLibrary(sourceFile.compilerNode);
  }

  /** @internal */
  #mapDiagnostics(compilerDiagnostics: readonly ts.Diagnostic[]): Diagnostic[] {
    if (compilerDiagnostics.length === 0)
      return [];
    const { compilerFactory } = this.#context;
    const result = new Array<Diagnostic>(compilerDiagnostics.length);
    for (let i = 0; i < compilerDiagnostics.length; i++)
      result[i] = compilerFactory.getDiagnostic(compilerDiagnostics[i]);
    return result;
  }
}

function emitSkipped(diagnostics: readonly ts.Diagnostic[] = []): ts.EmitOutput {
  return { emitSkipped: true, diagnostics, outputFiles: new Map() };
}

/** tsgo restricts an emit by output kind rather than by a boolean. */
function getEmitOnly(options: EmitOptionsBase): ts.EmitOnly | undefined {
  return options.emitOnlyDtsFiles ? ts.EmitOnly.OnlyDts : undefined;
}

/**
 * Outputs of one source file, in the order they are emitted.
 *
 * A source map is written before the file it describes, and the declarations
 * after the JavaScript — the order the emitter produced them in, which
 * `getOutputFilePaths()` reports and an emit writes the files in. tsgo returns
 * its output keyed by path instead, so the order has to be restored here.
 */
const outputFileRanks: ReadonlyArray<{ suffixes: ReadonlyArray<string> }> = [
  { suffixes: [".js.map", ".jsx.map", ".mjs.map", ".cjs.map"] },
  { suffixes: [".js", ".jsx", ".mjs", ".cjs"] },
  { suffixes: [".d.ts.map", ".d.mts.map", ".d.cts.map"] },
  { suffixes: [".d.ts", ".d.mts", ".d.cts"] },
];

function withOrderedOutputFiles(output: ts.EmitOutput): ts.EmitOutput {
  return { ...output, outputFiles: orderOutputFiles(output.outputFiles) };
}

function orderOutputFiles<TPath extends string>(outputFiles: ReadonlyMap<TPath, ts.OutputFile>): Map<TPath, ts.OutputFile> {
  const groups = new Map<string, [TPath, ts.OutputFile][]>();
  for (const entry of outputFiles) {
    const group = groups.get(getOutputFileBasePath(entry[0]));
    if (group == null)
      groups.set(getOutputFileBasePath(entry[0]), [entry]);
    else
      group.push(entry);
  }

  const result = new Map<TPath, ts.OutputFile>();
  for (const group of groups.values()) {
    for (const [filePath, file] of group.sort((a, b) => getOutputFileRank(a[0]) - getOutputFileRank(b[0])))
      result.set(filePath, file);
  }
  return result;
}

/** The path shared by every output of one source file. */
function getOutputFileBasePath(filePath: string) {
  for (const { suffixes } of outputFileRanks) {
    const suffix = suffixes.find(s => filePath.endsWith(s));
    if (suffix != null)
      return filePath.substring(0, filePath.length - suffix.length);
  }
  return filePath;
}

function getOutputFileRank(filePath: string) {
  const rank = outputFileRanks.findIndex(({ suffixes }) => suffixes.some(s => filePath.endsWith(s)));
  return rank === -1 ? outputFileRanks.length : rank;
}

function toEmitResult(output: ts.EmitOutput): ts.EmitResult {
  return {
    emitSkipped: output.emitSkipped,
    diagnostics: output.diagnostics,
    emittedFiles: [...output.outputFiles.keys()],
  };
}
