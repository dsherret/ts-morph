/**
 * Source file storage backed by tsgo.
 *
 * Files are written into an in-memory file system layered over the caller's
 * host file system, edits are batched until the next semantic read, and the
 * compiler builds a synthetic program over the registry's files and compiler
 * options.
 */
import type { RawCompilerOptions, SyntheticProjectId } from "../../../../submodules/typescript-go/packages/typescript/dist/api/proto.js";
import type {
  API,
  EmitContext,
  LanguageService,
  ModuleResolver,
  PrintNodeOptions,
  Project,
  RetainedSourceFile,
  Snapshot,
} from "../../../../submodules/typescript-go/packages/typescript/dist/api/sync/api.js";
import type { Node } from "../../../../submodules/typescript-go/packages/typescript/dist/ast/ast.js";
import type { SourceFile } from "../../../../submodules/typescript-go/packages/typescript/dist/ast/index.js";
import { JsxEmit } from "../../../../submodules/typescript-go/packages/typescript/enums/jsxEmit.js";
import { ModuleDetectionKind } from "../../../../submodules/typescript-go/packages/typescript/enums/moduleDetectionKind.js";
import { ModuleKind } from "../../../../submodules/typescript-go/packages/typescript/enums/moduleKind.js";
import { ScriptKind } from "../../../../submodules/typescript-go/packages/typescript/enums/scriptKind.js";
import { createVirtualFileSystem, type FileSystem } from "./fileSystemAdapter";
import type { ModuleNameResolver } from "./resolutionHost";
import { type CompilerFormatCodeSettings, type CompilerOptions, getDefaultEmitContext, type ProjectReference } from "./ts";
import { createWasmAPI } from "./wasmModule";

/**
 * How many superseded snapshots the checker handed objects out from are kept
 * alive — see DocumentRegistry#retire.
 *
 * This bounds how long a `Type`, `Symbol` or `Signature` goes on working after the
 * file it came from is manipulated, and the window is counted in *edits*. A handle
 * answers after two manipulations and throws after the third, whether the caller
 * asked the checker something between them, read only text, or asked nothing at all.
 * `Type#getText` resolves against whichever checker is current, so it can fail at
 * the first read that flushes a pending edit.
 */
const retiredSnapshotLimit = 2;

export interface DocumentRegistryOptions {
  /**
   * Resolves module specifiers in place of the compiler. Nothing is asked of it
   * when absent, which is also when the compiler pays nothing for it.
   */
  resolveModuleName?: ModuleNameResolver;
  /** Compiler options for the registry's project. */
  compilerOptions?: CompilerOptions;
  /** Project references from the project's tsconfig.json. */
  projectReferences?: ReadonlyArray<ProjectReference>;
  /** Files to seed the registry with, as path → contents. */
  files?: Record<string, string>;
  /**
   * File system the compiler resolves through for anything the registry does not
   * hold — node_modules, `/// <reference>` targets, and files a tsconfig glob
   * would pull in. Defaults to nothing being reachable beyond the registry.
   */
  fs?: FileSystem;
  /**
   * Directory the default lib files are read from, through {@link fs}. tsgo
   * carries its own copies inside the wasm module and reads those unless a folder
   * is named here, which is how ts-morph's `libFolderPath` reaches the compiler.
   */
  libFolderPath?: string;
  /**
   * Whether the file system distinguishes case. Defaults to true; a project on a
   * Windows or macOS disk says false so the compiler resolves a differently cased
   * module specifier the way that disk does.
   */
  useCaseSensitiveFileNames?: boolean;
  /**
   * Bytes of linear memory reserved for the compiler's heap before it starts.
   * Defaults to 512 MiB; pass `0` to skip pre-allocation. See `defaultInitialHeapSize`.
   */
  initialHeapSize?: number;
}

export interface RemoveSourceFileOptions {
  /**
   * Whether the file's contents leave with it, rather than the file system's copy
   * of the path speaking for it again. Defaults to false.
   */
  discardContents?: boolean;
}

export interface DocumentPrinter {
  printNode(node: Node, options?: PrintNodeOptions): string;
  printFile(sourceFile: SourceFile, options?: PrintNodeOptions): string;
  createEmitContext(): EmitContext;
}

export class DocumentRegistry {
  readonly #fs: FileSystem;
  readonly #baseFs: FileSystem | undefined;
  readonly #api: API;
  readonly #resolveModuleName: ModuleNameResolver | undefined;
  readonly #projectReferences: ReadonlyArray<ProjectReference> | undefined;
  readonly #versions = new Map<string, number>();
  readonly #rootFiles = new Set<string>();
  readonly #retiredSnapshots: { snapshot: Snapshot; retiredAtGeneration: number }[] = [];
  readonly #pendingChanged = new Set<string>();
  readonly #pendingCreated = new Set<string>();
  readonly #pendingDeleted = new Set<string>();
  readonly #pendingRootsAdded = new Set<string>();
  readonly #pendingRootsRemoved = new Set<string>();
  #compilerOptions: CompilerOptions;
  #snapshot: Snapshot | undefined;
  #project: Project | undefined;
  #projectId: SyntheticProjectId | undefined;
  #moduleResolver: ModuleResolver | undefined;
  #moduleResolverStale = true;
  #printer: DocumentPrinter | undefined;
  /**
   * The deepest directory holding every non-declaration file the registry has, as path
   * segments — the `rootDir` carried when the caller does not set one.
   */
  #commonDirectoryParts: string[] | undefined;
  #configStale = false;
  /** Whether a removal has left the common directory needing to be worked out again. */
  #commonDirectoryStale = false;
  /** Whether an external write to the backing file system invalidated cached listings/files. */
  #pendingInvalidateAll = false;
  #checkerUsed = false;
  #disposed = false;
  /** How many edits the registry has been given — see retiredSnapshotLimit. */
  #generation = 0;
  /** The generation of the first edit the current snapshot does not have, if any. */
  #supersededAtGeneration: number | undefined;
  #snapshotsOpened = 0;
  /**
   * The source-file leases {@link #parse} is holding, one per path.
   *
   * A leased tree shares identity with the program's copy for the same text and
   * parse options, so holding the lease keeps node identity stable across a
   * parse-only edit followed by a semantic read.
   */
  #leases = new Map<string, RetainedSourceFile>();

  constructor(options: DocumentRegistryOptions = {}) {
    this.#compilerOptions = options.compilerOptions ?? {};
    this.#resolveModuleName = options.resolveModuleName;
    this.#projectReferences = options.projectReferences != null && options.projectReferences.length > 0
      ? options.projectReferences
      : undefined;
    for (const fileName of Object.keys(options.files ?? {})) {
      this.#versions.set(fileName, 0);
      this.#rootFiles.add(fileName);
      this.#addToCommonDirectory(fileName);
    }
    this.#configStale = false;
    this.#fs = createVirtualFileSystem(options.files ?? {}, {
      useCaseSensitiveFileNames: options.useCaseSensitiveFileNames,
    });
    this.#baseFs = options.fs;
    const baseFs = options.fs != null && this.#projectReferences != null
      ? withSelfConfigCycleGuard(
        options.fs,
        () => this.#compilerOptions,
        options.useCaseSensitiveFileNames ?? true,
      )
      : options.fs;
    this.#api = createWasmAPI({
      cwd: "/",
      fs: baseFs == null ? this.#fs : overlay(this.#fs, baseFs),
      defaultLibraryPath: options.libFolderPath,
      useCaseSensitiveFileNames: options.useCaseSensitiveFileNames,
      initialHeapSize: options.initialHeapSize,
    });
  }

  /**
   * Adds a file or replaces its contents, and returns the parsed file. The
   * returned node tree is only valid until the next change to the same file.
   */
  createOrUpdateSourceFile(fileName: string, text: string): SourceFile {
    return this.createOrUpdateSourceFiles([{ fileName, text }])[0];
  }

  /**
   * Adds or replaces many files at once, and returns the parsed files in the order
   * they were given.
   *
   * Everything the batch touches is reported as a single change, so it costs one
   * reopen however many files it names.
   */
  createOrUpdateSourceFiles(files: readonly { fileName: string; text: string }[]): SourceFile[] {
    this.#assertNotDisposed();
    if (files.length === 0)
      return [];
    this.#write(files);
    return files.map(file => this.getSourceFileOrThrow(file.fileName));
  }

  /**
   * Adds a file or replaces its contents without parsing it.
   *
   * The change waits with the others until the next read of {@link project},
   * {@link languageService}, {@link program}, {@link checker} or
   * {@link getSourceFile}, so a batch of writes costs at most one reopen.
   */
  setSourceFileText(fileName: string, text: string, options?: { isRoot?: boolean }): void {
    this.#assertNotDisposed();
    this.#write([{ fileName, text }], options?.isRoot ?? true);
  }

  /**
   * Promotes an already-written or external file into the project's root files
   * without opening a snapshot.
   */
  addRootFile(fileName: string): void {
    this.#assertNotDisposed();
    if (this.#rootFiles.has(fileName))
      return;
    this.#recordEdit();
    this.#rootFiles.add(fileName);
    if (!this.#pendingRootsRemoved.delete(fileName))
      this.#pendingRootsAdded.add(fileName);
    this.#addToCommonDirectory(fileName);
  }

  /**
   * Writes a file's text and returns the parsed file, without opening the project.
   *
   * The change waits with the others until the next semantic read, keeping
   * syntactic edits free of snapshot overhead.
   */
  parseSourceFileText(fileName: string, text: string, scriptKind?: ScriptKind, options?: { isRoot?: boolean }): SourceFile {
    this.#assertNotDisposed();
    this.#write([{ fileName, text }], options?.isRoot ?? true);
    return this.#parse(fileName, text, scriptKind);
  }

  /**
   * Parses the text the registry already holds for a file, without opening the project.
   */
  parseSourceFileAt(fileName: string, scriptKind?: ScriptKind): SourceFile {
    this.#assertNotDisposed();
    const text = this.#fs.readFile!(fileName);
    if (text == null)
      throw new Error(`Could not find source file: ${fileName}`);
    return this.#parse(fileName, text, scriptKind);
  }

  /**
   * Parses `text` as a source file without writing it into the registry or
   * invalidating an open project snapshot.
   */
  parseDetachedSourceFile(fileName: string, text: string, scriptKind?: ScriptKind): SourceFile {
    this.#assertNotDisposed();
    const retained = this.#api.createSourceFile(fileName, text, scriptKind == null ? {} : { scriptKind });
    this.#leases.get(fileName)?.dispose();
    this.#leases.set(fileName, retained);
    return retained.sourceFile;
  }

  /**
   * Returns the parsed file from the currently open project snapshot without
   * flushing pending changes or opening a snapshot.
   */
  getExistingSourceFile(fileName: string): SourceFile | undefined {
    this.#assertNotDisposed();
    if (this.#project == null || this.#configStale || this.#pendingInvalidateAll)
      return undefined;
    if (this.#pendingChanged.has(fileName) || this.#pendingCreated.has(fileName) || this.#pendingDeleted.has(fileName))
      return undefined;
    return this.#project.program.getSourceFile(fileName);
  }

  /**
   * Replaces the compiler options the registry's project is opened with.
   */
  setCompilerOptions(compilerOptions: CompilerOptions): void {
    this.#assertNotDisposed();
    this.#compilerOptions = compilerOptions;
    this.#configStale = true;
    this.#moduleResolverStale = true;
    this.#recordEdit();
  }

  /**
   * Marks the backing file system as changed outside the registry (for example,
   * when files under `node_modules/@types` are written directly to the host file
   * system). Invalidates compiler file and directory caches on the next semantic read.
   */
  invalidateFileSystem(): void {
    this.#assertNotDisposed();
    this.#pendingInvalidateAll = true;
    this.#recordEdit();
  }

  /**
   * Removes a file from the registry.
   *
   * Dropping the registry's copy hands the path back to the wider file system
   * unless `discardContents` is set, which tells the compiler the path was deleted.
   */
  removeSourceFile(fileName: string, options: RemoveSourceFileOptions = {}): void {
    this.#assertNotDisposed();
    const wasVersioned = this.#versions.delete(fileName);
    const wasRoot = this.#rootFiles.delete(fileName);
    this.#releaseLease(fileName);
    if (!wasVersioned && !wasRoot)
      return;
    this.#recordEdit();
    if (wasVersioned)
      this.#fs.removeFile!(fileName);
    if (wasRoot) {
      if (!this.#pendingRootsAdded.delete(fileName))
        this.#pendingRootsRemoved.add(fileName);
      this.#commonDirectoryStale = true;
    }
    if (this.#pendingCreated.delete(fileName))
      return;
    if (wasVersioned)
      this.#queueChange(options.discardContents ? { deleted: [fileName] } : { changed: [fileName] });
  }

  /** Returns the parsed file, or `undefined` when it is not in the project. */
  getSourceFile(fileName: string): SourceFile | undefined {
    return this.#getProject().program.getSourceFile(fileName);
  }

  getSourceFileOrThrow(fileName: string): SourceFile {
    const sourceFile = this.getSourceFile(fileName);
    if (sourceFile == null)
      throw new Error(`Could not find source file: ${fileName}`);
    return sourceFile;
  }

  /**
   * Whether the compiler found the file while searching `node_modules`, answered
   * without opening the project.
   */
  isSourceFileFromExternalLibrary(fileName: string): boolean {
    this.#assertNotDisposed();
    return this.#project?.program.getSourceFileMetadata(fileName)?.isFromExternalLibrary ?? false;
  }

  /**
   * The number of times a file's contents have been replaced, or `undefined`
   * when the registry does not know the file.
   */
  getSourceFileVersion(fileName: string): string | undefined {
    const version = this.#versions.get(fileName);
    return version === undefined ? undefined : String(version);
  }

  /**
   * Computes smart indentation (in columns) at `position` in a cached source file
   * using the compiler's formatter, without opening a project snapshot.
   */
  getIndentation(sourceFile: SourceFile, position: number, options?: CompilerFormatCodeSettings): number {
    this.#assertNotDisposed();
    try {
      return this.#api.getIndentation(sourceFile, position, options);
    } catch (err) {
      if (
        err instanceof Error
        && (err.message.includes("source file is not available")
          || err.message.includes("source file descriptor no longer identifies the cached source file"))
      ) {
        return this.languageService.getIndentation(sourceFile.fileName, position, options);
      }
      throw err;
    }
  }

  /**
   * Matches files under `path` against the registry's file system using the
   * compiler's directory matcher, without opening a project snapshot.
   */
  readDirectory(
    path: string,
    extensions?: readonly string[],
    excludes?: readonly string[],
    includes?: readonly string[],
    depth?: number,
  ): readonly string[] {
    this.#assertNotDisposed();
    return this.#api.readDirectory(path, extensions, excludes, includes, depth);
  }

  /** The project the registry's files belong to. */
  get project(): Project {
    return this.#getProject();
  }

  /** The project's language service, for formatting, rename, definitions, references and fixes. */
  get languageService(): LanguageService {
    return this.#getProject().languageService;
  }

  /**
   * The compiler's printer.
   *
   * Printing belongs to the session rather than a project, so this does not open
   * a snapshot. Synthetic comments attached through `ts.addSynthetic*Comment` are
   * carried automatically unless the caller supplies an explicit `emitContext`.
   */
  get printer(): DocumentPrinter {
    this.#assertNotDisposed();
    return this.#printer ??= {
      printNode: (node, options) => this.#api.printer.printNode(node, withDefaultEmitContext(options)),
      printFile: (sourceFile, options) => this.#api.printer.printFile(sourceFile, withDefaultEmitContext(options)),
      createEmitContext: () => this.#api.printer.createEmitContext(),
    };
  }

  /** The project's checker, for type and symbol queries. */
  get checker() {
    const project = this.#getProject();
    // types, symbols and signatures are handles into the snapshot that produced
    // them, so the snapshot has to outlive the next edit — see #retire
    this.#checkerUsed = true;
    return project.checker;
  }

  /** The project's program, for diagnostics and file enumeration. */
  get program() {
    return this.#getProject().program;
  }

  /** How many snapshots the registry has opened. */
  get snapshotsOpened(): number {
    return this.#snapshotsOpened;
  }

  dispose(): void {
    if (this.#disposed)
      return;
    this.#disposed = true;
    for (const retained of this.#leases.values())
      retained.dispose();
    this.#leases.clear();
    this.#moduleResolver?.dispose();
    this.#moduleResolver = undefined;
    this.#snapshot = undefined;
    this.#retiredSnapshots.length = 0;
    this.#project = undefined;
    this.#projectId = undefined;
    this.#versions.clear();
    this.#rootFiles.clear();
    this.#pendingChanged.clear();
    this.#pendingCreated.clear();
    this.#pendingDeleted.clear();
    this.#pendingRootsAdded.clear();
    this.#pendingRootsRemoved.clear();
    this.#pendingInvalidateAll = false;
    this.#api.close();
  }

  #write(files: readonly { fileName: string; text: string }[], isRoot = true): void {
    this.#recordEdit();
    // classify before writing so #flushPending sees the file system state prior to this batch
    const created = new Set<string>();
    const changed = new Set<string>();
    for (const { fileName } of files) {
      if (created.has(fileName) || changed.has(fileName))
        continue;
      if (this.#versions.has(fileName) || (this.#baseFs?.fileExists?.(fileName) ?? false))
        changed.add(fileName);
      else
        created.add(fileName);
    }
    this.#flushPending(created, changed);

    for (const { fileName, text } of files) {
      if (isRoot && !this.#rootFiles.has(fileName)) {
        this.#rootFiles.add(fileName);
        if (!this.#pendingRootsRemoved.delete(fileName))
          this.#pendingRootsAdded.add(fileName);
        this.#addToCommonDirectory(fileName);
      }
      this.#fs.writeFile!(fileName, text);
      this.#versions.set(fileName, (this.#versions.get(fileName) ?? -1) + 1);
    }

    this.#queueChange({
      ...created.size > 0 ? { created: [...created] } : {},
      ...changed.size > 0 ? { changed: [...changed] } : {},
    });
  }

  #queueChange(changes: { changed?: string[]; created?: string[]; deleted?: string[] }): void {
    for (const path of changes.created ?? [])
      this.#pendingCreated.add(path);
    for (const path of changes.changed ?? []) {
      if (!this.#pendingCreated.has(path))
        this.#pendingChanged.add(path);
    }
    for (const path of changes.deleted ?? []) {
      if (this.#pendingCreated.delete(path))
        continue;
      this.#pendingChanged.delete(path);
      this.#pendingDeleted.add(path);
    }
  }

  #flushPending(created: ReadonlySet<string>, changed: ReadonlySet<string>): void {
    // if no snapshot has been opened yet, pending changes will all be read fresh on first open
    if (this.#snapshot == null)
      return;
    for (const path of created) {
      if (this.#pendingChanged.has(path) || this.#pendingDeleted.has(path)) {
        this.#flush();
        return;
      }
    }
    for (const path of changed) {
      if (this.#pendingDeleted.has(path)) {
        this.#flush();
        return;
      }
    }
  }

  #flush(): void {
    if (this.#commonDirectoryStale)
      this.#recomputeCommonDirectory();

    const hasPendingFiles = this.#pendingChanged.size > 0 || this.#pendingCreated.size > 0 || this.#pendingDeleted.size > 0;
    const hasPendingRoots = this.#pendingRootsAdded.size > 0 || this.#pendingRootsRemoved.size > 0;
    if (this.#snapshot != null && !hasPendingFiles && !hasPendingRoots && !this.#configStale && !this.#pendingInvalidateAll)
      return;

    const changed = [...this.#pendingChanged];
    const created = [...this.#pendingCreated];
    const deleted = [...this.#pendingDeleted];
    const invalidateAll = this.#pendingInvalidateAll;
    const needsReconfigure = hasPendingRoots || this.#configStale;

    // empty before opening the snapshot so re-entrant reads do not replay the same change
    this.#pendingChanged.clear();
    this.#pendingCreated.clear();
    this.#pendingDeleted.clear();
    this.#pendingRootsAdded.clear();
    this.#pendingRootsRemoved.clear();
    this.#pendingInvalidateAll = false;
    this.#configStale = false;

    const fileNotifications = invalidateAll
      ? { invalidateAll: true }
      : changed.length > 0 || created.length > 0 || deleted.length > 0
      ? {
        ...changed.length > 0 ? { changed } : {},
        ...created.length > 0 ? { created } : {},
        ...deleted.length > 0 ? { deleted } : {},
      }
      : undefined;

    this.#openProject(fileNotifications, needsReconfigure);
  }

  #rawCompilerOptions(): RawCompilerOptions {
    return toRawCompilerOptions(this.#compilerOptions, commonDirectoryOf(this.#commonDirectoryParts), this.#projectReferences != null);
  }

  #ensureModuleResolver(compilerOptions: RawCompilerOptions): ModuleResolver | undefined {
    if (this.#resolveModuleName == null)
      return undefined;
    if (this.#moduleResolver != null && !this.#moduleResolverStale)
      return this.#moduleResolver;

    this.#moduleResolver?.dispose();
    const resolve = this.#resolveModuleName;
    this.#moduleResolver = this.#api.createModuleResolver(compilerOptions, {
      resolveModuleName: (moduleName, containingDirectory, resolutionMode, cbOptions) => {
        const containingFile = cbOptions.containingFile
          ?? (containingDirectory.endsWith("/") ? `${containingDirectory}__file__.ts` : `${containingDirectory}/__file__.ts`);
        const answer = resolve({
          moduleName,
          containingFile,
          resolutionMode: resolutionMode ?? 0,
        });
        if (answer === undefined)
          return { fallback: true };
        if ("moduleName" in answer)
          return { rewriteModuleName: answer.moduleName };
        if (answer.resolved == null)
          return undefined;
        return { resolvedFileName: answer.resolved.resolvedFileName };
      },
    });
    this.#moduleResolverStale = false;
    return this.#moduleResolver;
  }

  #addToCommonDirectory(fileName: string): void {
    if (declarationFileNameRegex.test(fileName))
      return;
    const parts = narrowCommonDirectory(this.#commonDirectoryParts, fileName);
    if (parts === this.#commonDirectoryParts)
      return;
    this.#commonDirectoryParts = parts;
    if (this.#compilerOptions.rootDir == null)
      this.#configStale = true;
  }

  #recomputeCommonDirectory(): void {
    this.#commonDirectoryStale = false;
    const before = commonDirectoryOf(this.#commonDirectoryParts);
    let parts: string[] | undefined;
    for (const fileName of this.#rootFiles) {
      if (!declarationFileNameRegex.test(fileName))
        parts = narrowCommonDirectory(parts, fileName);
    }
    this.#commonDirectoryParts = parts;
    if (this.#compilerOptions.rootDir == null && commonDirectoryOf(parts) !== before)
      this.#configStale = true;
  }

  #parse(fileName: string, text: string, scriptKind?: ScriptKind): SourceFile {
    const retained = this.#api.createSourceFile(fileName, text, scriptKind == null ? {} : { scriptKind });
    if (retained.sourceFile.externalModuleIndicator == null && this.#needsProgramParseOptions(fileName, scriptKind)) {
      retained.dispose();
      this.#releaseLease(fileName);
      const fromProgram = this.getSourceFile(fileName);
      if (fromProgram != null && (scriptKind == null || fromProgram.scriptKind === scriptKind))
        return fromProgram;
      const fallback = this.#api.createSourceFile(fileName, text, scriptKind == null ? {} : { scriptKind });
      this.#leases.set(fileName, fallback);
      return fallback.sourceFile;
    }
    this.#leases.get(fileName)?.dispose();
    this.#leases.set(fileName, retained);
    return retained.sourceFile;
  }

  #needsProgramParseOptions(fileName: string, scriptKind: ScriptKind | undefined): boolean {
    if (declarationFileNameRegex.test(fileName) || scriptKind === ScriptKind.JSON || jsonFileNameRegex.test(fileName))
      return false;
    const moduleDetection = this.#compilerOptions.moduleDetection;
    if (moduleDetection === ModuleDetectionKind.Legacy)
      return false;
    if (moduleDetection === ModuleDetectionKind.Force)
      return true;
    const moduleKind = this.#compilerOptions.module;
    if (moduleKind != null && moduleKind >= ModuleKind.Node16 && moduleKind <= ModuleKind.NodeNext)
      return true;
    if (explicitModuleFormatFileNameRegex.test(fileName))
      return true;
    if (
      (this.#compilerOptions.jsx === JsxEmit.ReactJSX || this.#compilerOptions.jsx === JsxEmit.ReactJSXDev)
      && (scriptKind === ScriptKind.JSX || scriptKind === ScriptKind.TSX || jsxFileNameRegex.test(fileName))
    ) {
      return true;
    }
    return false;
  }

  #releaseLease(fileName: string): void {
    const retained = this.#leases.get(fileName);
    if (retained == null)
      return;
    this.#leases.delete(fileName);
    retained.dispose();
  }

  #getProject(): Project {
    this.#assertNotDisposed();
    this.#flush();
    return this.#project!;
  }

  #openProject(
    fileNotifications: { invalidateAll?: boolean; changed?: string[]; created?: string[]; deleted?: string[] } | undefined,
    needsReconfigure: boolean,
  ): void {
    const previous = this.#snapshot;
    const previousHandedOutObjects = this.#checkerUsed;
    const supersededAtGeneration = this.#supersededAtGeneration ?? this.#generation;
    this.#supersededAtGeneration = undefined;
    this.#checkerUsed = false;
    this.#snapshotsOpened++;

    let snapshot: Snapshot;
    // tsgo's invalidateAll does not reload extended base configs cached in the config registry
    if (previous == null || this.#projectId == null || (fileNotifications?.invalidateAll && this.#projectReferences != null)) {
      const compilerOptions = this.#rawCompilerOptions();
      const moduleResolver = this.#ensureModuleResolver(compilerOptions);
      const programOptions = this.#programOptions(moduleResolver);
      const created = this.#api.createSnapshot({
        createPrograms: [{
          rootFiles: [...this.#rootFiles],
          compilerOptions,
          ...programOptions != null ? { options: programOptions } : {},
        }],
        ensurePrograms: true,
      });
      snapshot = created;
      this.#projectId = created.operation.createdPrograms[0].id;
    } else {
      let reconfigurePrograms;
      if (needsReconfigure) {
        const compilerOptions = this.#rawCompilerOptions();
        const moduleResolver = this.#ensureModuleResolver(compilerOptions);
        const programOptions = this.#programOptions(moduleResolver);
        reconfigurePrograms = [{
          id: this.#projectId,
          rootFiles: [...this.#rootFiles],
          compilerOptions,
          ...programOptions != null ? { options: programOptions } : {},
        }];
      }
      snapshot = previous.update({
        ...fileNotifications != null ? { fileNotifications } : {},
        ...reconfigurePrograms != null ? { reconfigurePrograms } : {},
        ensurePrograms: true,
      });
    }

    this.#snapshot = snapshot;
    if (previous != null)
      this.#retire(previous, previousHandedOutObjects, supersededAtGeneration);
    const project = snapshot.getProject(this.#projectId);
    if (project == null)
      throw new Error(`Could not open synthetic project ${this.#projectId}`);
    this.#project = project;
  }

  #programOptions(moduleResolver: ModuleResolver | undefined) {
    if (moduleResolver == null && this.#projectReferences == null)
      return undefined;
    return {
      ...moduleResolver != null ? { moduleResolver } : {},
      ...this.#projectReferences != null ? { projectReferences: this.#projectReferences } : {},
    };
  }

  #retire(snapshot: Snapshot, handedOutObjects: boolean, retiredAtGeneration: number): void {
    if (!handedOutObjects) {
      snapshot.dispose();
      return;
    }
    this.#retiredSnapshots.push({ snapshot, retiredAtGeneration });
    this.#trimRetiredSnapshots();
  }

  #recordEdit(): void {
    this.#generation++;
    this.#supersededAtGeneration ??= this.#generation;
    this.#trimRetiredSnapshots();
  }

  #trimRetiredSnapshots(): void {
    while (
      this.#retiredSnapshots.length > 0
      && (this.#generation - this.#retiredSnapshots[0].retiredAtGeneration >= retiredSnapshotLimit
        || this.#retiredSnapshots.length > retiredSnapshotLimit)
    ) {
      this.#retiredSnapshots.shift()!.snapshot.dispose();
    }
  }

  #assertNotDisposed(): void {
    if (this.#disposed)
      throw new Error("DocumentRegistry has been disposed.");
  }
}

function withDefaultEmitContext(options: PrintNodeOptions | undefined): PrintNodeOptions | undefined {
  if (options?.emitContext !== undefined)
    return options;
  const emitContext = getDefaultEmitContext();
  return emitContext === undefined ? options : { ...options, emitContext };
}

/**
 * Prevents circular project references from mapping this synthetic program's own
 * root files to unbuilt `.d.ts` outputs when a referenced project points back to
 * this project's `configFilePath`.
 */
function withSelfConfigCycleGuard(
  base: FileSystem,
  getCompilerOptions: () => CompilerOptions,
  useCaseSensitiveFileNames: boolean,
): FileSystem {
  return {
    ...base,
    readFile: path => {
      const compilerOptions = getCompilerOptions();
      const selfConfigPath = typeof compilerOptions.configFilePath === "string" ? compilerOptions.configFilePath : undefined;
      if (selfConfigPath != null && isSameFilePath(path, selfConfigPath, useCaseSensitiveFileNames) && base.fileExists?.(path)) {
        return compilerOptions.composite === true
          ? `{"compilerOptions":{"composite":true},"files":[]}`
          : `{"compilerOptions":{},"files":[]}`;
      }
      return base.readFile?.(path);
    },
  };
}

function isSameFilePath(a: string, b: string, useCaseSensitiveFileNames: boolean): boolean {
  return useCaseSensitiveFileNames ? a === b : a.toLowerCase() === b.toLowerCase();
}

/**
 * Layers the registry's own files over a wider file system.
 *
 * The registry holds the text of every file ts-morph has given it, which for an
 * unsaved manipulation is newer than anything on the file system, so its answers
 * always win. Everything else falls through to `base`.
 */
function overlay(registry: FileSystem, base: FileSystem): FileSystem {
  return {
    fileExists: path => registry.fileExists!(path) || base.fileExists?.(path),
    directoryExists: path => registry.directoryExists!(path) || base.directoryExists?.(path),
    realpath: path => registry.fileExists!(path) ? path : base.realpath?.(path),
    readFile: path => registry.fileExists!(path) ? registry.readFile!(path) : base.readFile?.(path),
    writeFile: (path, content) => base.writeFile?.(path, content),
    removeFile: path => registry.removeFile?.(path),
    getAccessibleEntries: dirPath => {
      const own = registry.getAccessibleEntries!(dirPath);
      const other = base.getAccessibleEntries?.(dirPath);
      if (own == null)
        return other;
      if (other == null)
        return own;
      return {
        files: [...new Set([...own.files, ...other.files])],
        directories: [...new Set([...own.directories, ...other.directories])],
      };
    },
  };
}

/**
 * Normalizes ts-morph compiler options into the {@link RawCompilerOptions}
 * expected by `createPrograms` and `reconfigurePrograms`.
 */
function toRawCompilerOptions(
  compilerOptions: CompilerOptions,
  commonDirectory: string | undefined,
  hasProjectReferences: boolean,
): RawCompilerOptions {
  const result: Record<string, unknown> = { allowJs: true, allowNonTsExtensions: true };
  let configFilePath: string | undefined;
  for (const [name, value] of Object.entries(compilerOptions)) {
    if (value === undefined)
      continue;
    if (name === "configFilePath" && typeof value === "string")
      configFilePath = value;
    result[name] = value;
  }

  // synthetic programs redirect project references to source files unless disabled
  if (hasProjectReferences && result.disableSourceOfProjectReferenceRedirect == null)
    result.disableSourceOfProjectReferenceRedirect = true;

  // incremental without a tsBuildInfoFile requires a configFilePath for the compiler to locate build info
  if (result.incremental === true && result.tsBuildInfoFile == null && configFilePath == null)
    result.configFilePath = "/tsconfig.json";

  // type reference directives resolve against the caller's tsconfig directory when one was loaded
  if (result.typeRoots == null && configFilePath != null)
    result.typeRoots = getDefaultTypeRoots(configFilePath);

  // preserve emit layout when no explicit rootDir is set
  if (result.rootDir == null && commonDirectory != null)
    result.rootDir = commonDirectory;

  return result as RawCompilerOptions;
}

/**
 * The `node_modules/@types` directories a config at `configFilePath` searches,
 * nearest first.
 */
function getDefaultTypeRoots(configFilePath: string): string[] {
  const typeRoots: string[] = [];
  let dirPath = configFilePath.substring(0, configFilePath.lastIndexOf("/"));
  while (true) {
    typeRoots.push(`${dirPath}/node_modules/@types`);
    const index = dirPath.lastIndexOf("/");
    if (index < 0)
      break;
    dirPath = dirPath.substring(0, index);
  }
  return typeRoots;
}

function narrowCommonDirectory(common: string[] | undefined, filePath: string): string[] {
  const parts = filePath.split("/").slice(0, -1);
  if (common == null)
    return parts;
  let i = 0;
  while (i < common.length && i < parts.length && common[i] === parts[i])
    i++;
  return i === common.length ? common : common.slice(0, i);
}

function commonDirectoryOf(common: string[] | undefined): string | undefined {
  if (common == null || common.length === 0)
    return undefined;
  return common.join("/") || "/";
}

/** Matches the file names the compiler treats as declaration files. */
const declarationFileNameRegex = /\.d\.[cm]?ts$/i;
const jsonFileNameRegex = /\.json$/i;
const explicitModuleFormatFileNameRegex = /\.[cm][jt]s$/i;
const jsxFileNameRegex = /\.[jt]sx$/i;
