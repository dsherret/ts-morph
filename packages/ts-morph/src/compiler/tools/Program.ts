import { errors, getEmitModuleResolutionKind, getNormalizedCompilerOptions, ModuleResolutionKind, nameof, ts } from "@ts-morph/common";
import { ProjectContext } from "../../ProjectContext";
import { SourceFile } from "../ast/module";
import { getProgramSourceFileError, hasJsFileExtension } from "./allowJsErrors";
import { Diagnostic, DiagnosticWithLocation, EmitResult, MemoryEmitResult, MemoryEmitResultFile } from "./results";
import { TypeChecker } from "./TypeChecker";

/**
 * Options for emitting from a Program.
 */
export interface ProgramEmitOptions extends EmitOptions {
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

export interface EmitOptionsBase {
  /**
   * Whether only .d.ts files should be emitted.
   */
  emitOnlyDtsFiles?: boolean;
  /**
   * Transformers to act on the files when emitting.
   */
  customTransformers?: ts.CustomTransformers;
  /**
   * Optional cancellation token.
   */
  cancellationToken?: ts.CancellationToken;
}

/** @internal */
export interface ProgramCreationData {
  context: ProjectContext;
  rootNames: ReadonlyArray<string> | (() => ReadonlyArray<string>);
  host: ts.CompilerHost;
  configFileParsingDiagnostics: ts.Diagnostic[];
  projectReferences?: ReadonlyArray<ts.ProjectReference>;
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
  #createdCompilerObject: ts.Program | undefined;
  /** @internal */
  #oldProgram: ts.Program | undefined;
  /** @internal */
  #getOrCreateCompilerObject!: () => ts.Program;
  /** @internal */
  #configFileParsingDiagnostics: ts.Diagnostic[];
  /** @internal */
  #projectReferences: ReadonlyArray<ts.ProjectReference> | undefined;
  /** @internal */
  #isDisposed = false;

  /** @private */
  constructor(opts: ProgramCreationData) {
    this.#context = opts.context;
    this.#configFileParsingDiagnostics = opts.configFileParsingDiagnostics;
    this.#projectReferences = opts.projectReferences;
    this.#typeChecker = new TypeChecker(this.#context);
    this._reset(opts.rootNames, opts.host);
  }

  /**
   * Gets the underlying compiler program.
   */
  get compilerObject() {
    return this.#getOrCreateCompilerObject();
  }

  /**
   * Gets if the internal compiler program is created.
   * @internal
   */
  _isCompilerProgramCreated() {
    return this.#createdCompilerObject != null;
  }

  /**
   * Resets the program.
   * @internal
   */
  _reset(rootNames: ReadonlyArray<string> | (() => ReadonlyArray<string>), host: ts.CompilerHost) {
    if (this.#isDisposed)
      return;

    this.#getOrCreateCompilerObject = () => {
      // need to use ts.createProgram instead of languageService.getProgram() because the
      // program created by the language service is not fully featured (ex. does not write to the file system)
      if (this.#createdCompilerObject == null) {
        const options = getCompilerOptionsForProgram(
          getNormalizedCompilerOptions(this.#context.compilerOptions.get(), this.#context.fileSystemWrapper),
          this.#projectReferences,
          host,
        );
        this.#createdCompilerObject = ts.createProgram({
          rootNames: typeof rootNames === "function" ? rootNames() : rootNames,
          options,
          host,
          oldProgram: this.#oldProgram,
          configFileParsingDiagnostics: this.#configFileParsingDiagnostics,
          projectReferences: this.#projectReferences,
        });
        this.#oldProgram = undefined;
      }

      return this.#createdCompilerObject;
    };

    if (this.#createdCompilerObject != null) {
      // cache external library status before clearing the compiler program
      this.#context.inProjectCoordinator.memoizeExternalLibraryFiles(this.#createdCompilerObject);
      this.#oldProgram = this.#createdCompilerObject;
      this.#createdCompilerObject = undefined;
    }

    this.#typeChecker._reset(() => this.compilerObject.getTypeChecker());
  }

  /**
   * Disposes the program, releasing references to the underlying compiler program.
   * @internal
   */
  _dispose() {
    if (this.#isDisposed)
      return;

    this.#isDisposed = true;
    this.#createdCompilerObject = undefined;
    this.#oldProgram = undefined;
    this.#configFileParsingDiagnostics = [];
    this.#projectReferences = undefined;
    this.#getOrCreateCompilerObject = () => {
      throw new errors.InvalidOperationError("Cannot perform this operation on a disposed Program.");
    };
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
   * Asynchronously emits the TypeScript files as JavaScript files.
   * @param options - Options for emitting.
   */
  async emit(options: ProgramEmitOptions = {}) {
    if (options.writeFile) {
      const message = `Cannot specify a ${nameof(options, "writeFile")} option when emitting asynchrously. `
        + `Use ${nameof(this, "emitSync")}() instead.`;
      throw new errors.InvalidOperationError(message);
    }

    const { fileSystemWrapper } = this.#context;
    const promises: Promise<void>[] = [];
    let emitResult: ts.EmitResult;
    try {
      emitResult = this.#emit({
        writeFile: (filePath, text, writeByteOrderMark) => {
          promises
            .push(fileSystemWrapper.writeFile(fileSystemWrapper.getStandardizedAbsolutePath(filePath), writeByteOrderMark ? "\uFEFF" + text : text));
        },
        ...options,
      });
    } catch (err) {
      await Promise.allSettled(promises);
      throw err;
    }
    await Promise.all(promises);
    return new EmitResult(this.#context, emitResult);
  }

  /**
   * Synchronously emits the TypeScript files as JavaScript files.
   * @param options - Options for emitting.
   * @remarks Use `emit()` as the asynchronous version will be much faster.
   */
  emitSync(options: ProgramEmitOptions = {}) {
    return new EmitResult(this.#context, this.#emit(options));
  }

  /**
   * Emits the TypeScript files to JavaScript files to memory.
   * @param options - Options for emitting.
   */
  emitToMemory(options: EmitOptions = {}) {
    const sourceFiles: MemoryEmitResultFile[] = [];
    const { fileSystemWrapper } = this.#context;
    const emitResult = this.#emit({
      writeFile: (filePath, text, writeByteOrderMark) => {
        sourceFiles.push({
          filePath: fileSystemWrapper.getStandardizedAbsolutePath(filePath),
          text,
          writeByteOrderMark: writeByteOrderMark || false,
        });
      },
      ...options,
    });
    return new MemoryEmitResult(this.#context, emitResult, sourceFiles);
  }

  /** @internal */
  #emit(options: ProgramEmitOptions = {}) {
    const targetSourceFile = options.targetSourceFile != null ? options.targetSourceFile.compilerNode : undefined;
    const { emitOnlyDtsFiles, customTransformers, writeFile, cancellationToken } = options;
    const shouldGuardJsEmit = targetSourceFile != null && hasJsFileExtension(targetSourceFile.fileName);
    let isUserCallbackError = false;
    const wrappedWriteFile: ts.WriteFileCallback | undefined = shouldGuardJsEmit && writeFile != null
      ? (...args) => {
        try {
          return writeFile(...args);
        } catch (err) {
          isUserCallbackError = true;
          throw err;
        }
      }
      : writeFile;
    const wrappedCustomTransformers = shouldGuardJsEmit && customTransformers != null
      ? wrapCustomTransformers(customTransformers, () => {
        isUserCallbackError = true;
      })
      : customTransformers;
    try {
      return this.compilerObject.emit(targetSourceFile, wrappedWriteFile, cancellationToken, emitOnlyDtsFiles, wrappedCustomTransformers);
    } catch (err) {
      if (isUserCallbackError)
        throw err;
      throw getProgramSourceFileError(this.#context, options.targetSourceFile, err);
    }
  }

  /**
   * Gets the syntactic diagnostics.
   * @param sourceFile - Optional source file to filter by.
   * @param cancellationToken - Optional cancellation token.
   */
  getSyntacticDiagnostics(sourceFile?: SourceFile, cancellationToken?: ts.CancellationToken): DiagnosticWithLocation[] {
    const compilerDiagnostics = this.compilerObject.getSyntacticDiagnostics(sourceFile?.compilerNode, cancellationToken);
    return compilerDiagnostics.map(d => this.#context.compilerFactory.getDiagnosticWithLocation(d));
  }

  /**
   * Gets the semantic diagnostics.
   * @param sourceFile - Optional source file to filter by.
   * @param cancellationToken - Optional cancellation token.
   */
  getSemanticDiagnostics(sourceFile?: SourceFile, cancellationToken?: ts.CancellationToken): Diagnostic[] {
    let compilerDiagnostics: ReadonlyArray<ts.Diagnostic>;
    try {
      compilerDiagnostics = this.compilerObject.getSemanticDiagnostics(sourceFile?.compilerNode, cancellationToken);
    } catch (err) {
      throw getProgramSourceFileError(this.#context, sourceFile, err);
    }
    return compilerDiagnostics.map(d => this.#context.compilerFactory.getDiagnostic(d));
  }

  /**
   * Gets the declaration diagnostics.
   * @param sourceFile - Optional source file to filter by.
   * @param cancellationToken - Optional cancellation token.
   */
  getDeclarationDiagnostics(sourceFile?: SourceFile, cancellationToken?: ts.CancellationToken): DiagnosticWithLocation[] {
    let compilerDiagnostics: ReadonlyArray<ts.DiagnosticWithLocation>;
    try {
      compilerDiagnostics = this.compilerObject.getDeclarationDiagnostics(sourceFile?.compilerNode, cancellationToken);
    } catch (err) {
      throw getProgramSourceFileError(this.#context, sourceFile, err);
    }
    return compilerDiagnostics.map(d => this.#context.compilerFactory.getDiagnosticWithLocation(d));
  }

  /**
   * Gets the global diagnostics.
   * @param cancellationToken - Optional cancellation token.
   */
  getGlobalDiagnostics(cancellationToken?: ts.CancellationToken): Diagnostic[] {
    const compilerDiagnostics = this.compilerObject.getGlobalDiagnostics(cancellationToken);
    return compilerDiagnostics.map(d => this.#context.compilerFactory.getDiagnostic(d));
  }

  /**
   * Gets the options diagnostics.
   * @param cancellationToken - Optional cancellation token.
   */
  getOptionsDiagnostics(cancellationToken?: ts.CancellationToken): Diagnostic[] {
    const compilerDiagnostics = this.compilerObject.getOptionsDiagnostics(cancellationToken);
    return compilerDiagnostics.map(d => this.#context.compilerFactory.getDiagnostic(d));
  }

  /**
   * Gets the diagnostics found when parsing the tsconfig.json file.
   */
  getConfigFileParsingDiagnostics(): Diagnostic[] {
    const compilerDiagnostics = this.compilerObject.getConfigFileParsingDiagnostics();
    return compilerDiagnostics.map(d => this.#context.compilerFactory.getDiagnostic(d));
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
}

function getCompilerOptionsForProgram(
  compilerOptions: ts.CompilerOptions,
  projectReferences: ReadonlyArray<ts.ProjectReference> | undefined,
  host: ts.CompilerHost,
) {
  if (
    projectReferences == null
    || projectReferences.length === 0
    || typeof compilerOptions.configFilePath !== "string"
    || compilerOptions.configFile != null
  ) {
    return compilerOptions;
  }
  const parsedCommandLine = host.getParsedCommandLine?.(compilerOptions.configFilePath);
  if (parsedCommandLine?.options.configFile == null)
    return compilerOptions;

  Object.defineProperty(compilerOptions, "configFile", {
    enumerable: false,
    writable: false,
    value: parsedCommandLine.options.configFile,
  });
  return compilerOptions;
}

function wrapCustomTransformers(
  customTransformers: ts.CustomTransformers,
  onUserCallbackError: () => void,
): ts.CustomTransformers {
  return {
    before: customTransformers.before?.map(wrapFactory),
    after: customTransformers.after?.map(wrapFactory),
    afterDeclarations: customTransformers.afterDeclarations?.map(wrapFactory),
  };

  function wrapFactory<T extends ts.Bundle | ts.SourceFile>(
    factory: ts.TransformerFactory<T> | ts.CustomTransformerFactory,
  ): ts.TransformerFactory<T> | ts.CustomTransformerFactory {
    return ((context: ts.TransformationContext) => {
      let transformer: ts.Transformer<T> | ts.CustomTransformer;
      try {
        transformer = factory(context);
      } catch (err) {
        onUserCallbackError();
        throw err;
      }

      if (typeof transformer === "function") {
        return (node: T) => {
          try {
            return transformer(node);
          } catch (err) {
            onUserCallbackError();
            throw err;
          }
        };
      }

      return {
        transformSourceFile: (node: ts.SourceFile) => {
          try {
            return transformer.transformSourceFile(node);
          } catch (err) {
            onUserCallbackError();
            throw err;
          }
        },
        transformBundle: (node: ts.Bundle) => {
          try {
            return transformer.transformBundle(node);
          } catch (err) {
            onUserCallbackError();
            throw err;
          }
        },
      };
    }) as ts.TransformerFactory<T> | ts.CustomTransformerFactory;
  }
}
