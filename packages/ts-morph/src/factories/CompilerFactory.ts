import {
  createFileSystemAdapter,
  DocumentRegistry,
  errors,
  EventContainer,
  FileUtils,
  getLibFolderPath,
  getNormalizedCompilerOptions,
  isCompilerOwnedPath,
  RemoveSourceFileOptions,
  ScriptKind,
  StandardizedFilePath,
  StringUtils,
  SyntaxKind,
  toModuleNameResolver,
  ts,
  TypeFlags,
} from "@ts-morph/common";
import {
  CommentClassElement,
  CommentEnumMember,
  CommentObjectLiteralElement,
  CommentStatement,
  CommentTypeElement,
  CompilerCommentNode,
  CompilerNodeToWrappedType,
  DefinitionInfo,
  Diagnostic,
  DiagnosticMessageChain,
  DiagnosticWithLocation,
  DocumentSpan,
  IndexInfo,
  JSDocTagInfo,
  Node,
  ReferencedSymbol,
  ReferencedSymbolDefinitionInfo,
  ReferencedSymbolEntry,
  Signature,
  SourceFile,
  Symbol,
  Type,
  TypeParameter,
  TypePredicate,
} from "../compiler";
import { CommentNodeParser, ExtendedParser } from "../compiler/ast/utils";
import { Directory } from "../fileSystem";
import { replaceSourceFileForCacheUpdate } from "../manipulation";
import { SourceFileCreateOptions } from "../Project";
import { ProjectContext } from "../ProjectContext";
import { OptionalKind, SourceFileStructure } from "../structures";
import { WriterFunction } from "../types";
import { MakeOptionalUndefined } from "../typings";
import { getTextFromStringOrWriter } from "../utils";
import { DirectoryCache } from "./DirectoryCache";
import { ForgetfulNodeCache } from "./ForgetfulNodeCache";
import { kindToWrapperMappings } from "./kindToWrapperMappings";

/**
 * Factory for creating compiler wrappers.
 * @internal
 */
export class CompilerFactory {
  readonly #context: ProjectContext;
  readonly #sourceFileCacheByFilePath = new Map<StandardizedFilePath, SourceFile>();
  #diagnosticCache: WeakMap<ts.Diagnostic, Diagnostic> | undefined;
  #definitionInfoCache: WeakMap<ts.DefinitionInfo, DefinitionInfo> | undefined;
  #documentSpanCache: WeakMap<ts.DocumentSpan, DocumentSpan> | undefined;
  #diagnosticMessageChainCache: WeakMap<ts.Diagnostic, DiagnosticMessageChain> | undefined;
  #indexInfoCache: WeakMap<ts.IndexInfo, IndexInfo> | undefined;
  #jsDocTagInfoCache: WeakMap<ts.JSDocTagInfo, JSDocTagInfo> | undefined;
  #signatureCache: WeakMap<ts.Signature, Signature> | undefined;
  #symbolCache: WeakMap<ts.Symbol, Symbol> | undefined;
  #referencedSymbolEntryCache: WeakMap<ts.ReferencedSymbolEntry, ReferencedSymbolEntry> | undefined;
  #referencedSymbolCache: WeakMap<ts.ReferencedSymbol, ReferencedSymbol> | undefined;
  #referencedSymbolDefinitionInfoCache: WeakMap<ts.ReferencedSymbolDefinitionInfo, ReferencedSymbolDefinitionInfo> | undefined;
  #typeCache: WeakMap<ts.Type, Type> | undefined;
  #typeParameterCache: WeakMap<ts.TypeParameter, TypeParameter> | undefined;
  #typePredicateCache: WeakMap<ts.TypePredicate, TypePredicate> | undefined;
  readonly #nodeCache = new ForgetfulNodeCache();
  readonly #forgottenSourceFiles = new WeakSet<ts.SourceFile>();
  readonly #kindToWrapperArray: readonly NodeConstructor[];
  readonly #directoryCache: DirectoryCache;
  readonly #sourceFileAddedEventContainer = new EventContainer<SourceFile>();
  readonly #sourceFileRemovedEventContainer = new EventContainer<SourceFile>();
  readonly #sourceFileMovedEventContainer = new EventContainer<SourceFile>();
  // set only while createSourceFiles is running — see there for why
  #deferredSourceFilesAdded: SourceFile[] | undefined;
  #isDisposed = false;
  readonly #onCompilerOptionsModified: () => void;
  #cachedCompilerOptions: ts.CompilerOptions;
  #rememberNodesFunc: ((...nodes: Node[]) => void) | undefined;

  readonly documentRegistry: DocumentRegistry;

  /**
   * Initializes a new instance of CompilerFactory.
   * @param context - Project context.
   */
  constructor(context: ProjectContext) {
    // the registry owns the tsgo session: the wasm compiler, the snapshot, and
    // the project every source file, the program and the checker come from
    this.documentRegistry = new DocumentRegistry({
      compilerOptions: getRegistryCompilerOptions(context),
      // so module resolution, `/// <reference>`s and typeRoots see everything
      // ts-morph's file system holds, not only the files pushed into the registry
      fs: createFileSystemAdapter(context.fileSystemWrapper, { encoding: context.compilerOptions.getEncoding() }),
      // the compiler asks this before resolving a specifier itself; absent when
      // the project named no resolution host, which is when it costs nothing
      resolveModuleName: toModuleNameResolver(context.resolutionHost),
      projectReferences: context.projectReferences,
      // undefined unless the project named a folder, which leaves the compiler
      // reading the lib files it carries inside the wasm module
      libFolderPath: getLibFolderPath(context),
      useCaseSensitiveFileNames: context.fileSystemWrapper.getFileSystem().isCaseSensitive(),
      initialHeapSize: context.initialHeapSize,
    });
    this.#directoryCache = new DirectoryCache(context);
    this.#kindToWrapperArray = getKindToWrapperArray();
    this.#cachedCompilerOptions = context.compilerOptions.get();

    // prevent memory leaks when the document registry key changes by just resetting it
    this.#onCompilerOptionsModified = () => {
      this.#cachedCompilerOptions = context.compilerOptions.get();
      this.documentRegistry.setCompilerOptions(getRegistryCompilerOptions(context));
      // repopulate the cache
      const currentSourceFiles = Array.from(this.#sourceFileCacheByFilePath.values()); // store this to prevent modifying while iterating
      for (const sourceFile of currentSourceFiles) {
        if (isCompilerOwnedPath(sourceFile.getFilePath()))
          continue;
        // re-parse the source files in the new document registry, then populate the cache with the new nodes
        replaceSourceFileForCacheUpdate(sourceFile);
      }
    };
    context.compilerOptions.onModified(this.#onCompilerOptionsModified);
    this.#context = context;
  }

  /**
   * Gets all the source files sorted by their directory depth.
   */
  *getSourceFilesByDirectoryDepth() {
    for (const dir of this.getDirectoriesByDepth())
      yield* dir._getSourceFilesIterator();
  }

  /**
   * Gets the source file paths from the internal cache.
   */
  getSourceFilePaths() {
    return this.#sourceFileCacheByFilePath.keys();
  }

  /**
   * Gets the in-project source file paths from the internal cache.
   */
  *getInProjectSourceFilePaths() {
    const { inProjectCoordinator } = this.#context;
    for (const [filePath, sourceFile] of this.#sourceFileCacheByFilePath) {
      if (inProjectCoordinator.isSourceFileInProject(sourceFile))
        yield filePath;
    }
  }

  /**
   * Gets the child directories of a directory.
   * @param dirPath - Directory path.
   */
  getChildDirectoriesOfDirectory(dirPath: StandardizedFilePath) {
    return this.#directoryCache.getChildDirectoriesOfDirectory(dirPath);
  }

  /**
   * Gets the child source files of a directory.
   * @param dirPath - Directory path.
   */
  getChildSourceFilesOfDirectory(dirPath: StandardizedFilePath) {
    return this.#directoryCache.getChildSourceFilesOfDirectory(dirPath);
  }

  /**
   * Occurs when a source file is added to the cache.
   * @param subscription - Subscription.
   * @param subscribe - Whether to subscribe or unsubscribe (default to true).
   */
  onSourceFileAdded(subscription: (sourceFile: SourceFile) => void, subscribe = true) {
    if (subscribe)
      this.#sourceFileAddedEventContainer.subscribe(subscription);
    else
      this.#sourceFileAddedEventContainer.unsubscribe(subscription);
  }

  /**
   * Occurs when a source file is removed from the cache.
   * @param subscription - Subscription.
   * @param subscribe - Whether to subscribe or unsubscribe (default to true).
   */
  onSourceFileRemoved(subscription: (sourceFile: SourceFile) => void, subscribe = true) {
    if (subscribe)
      this.#sourceFileRemovedEventContainer.subscribe(subscription);
    else
      this.#sourceFileRemovedEventContainer.unsubscribe(subscription);
  }

  /**
   * Occurs when a source file is moved to a new file path in the cache.
   * @param subscription - Subscription.
   * @param subscribe - Whether to subscribe or unsubscribe (default to true).
   */
  onSourceFileMoved(subscription: (sourceFile: SourceFile) => void, subscribe = true) {
    if (subscribe)
      this.#sourceFileMovedEventContainer.subscribe(subscription);
    else
      this.#sourceFileMovedEventContainer.unsubscribe(subscription);
  }

  /**
   * Adds a source file by structure or text.
   * @param filePath - File path.
   * @param structureOrText - Structure or text.
   * @param options - Options.
   */
  createSourceFile(
    filePath: StandardizedFilePath,
    sourceFileText: string | OptionalKind<SourceFileStructure> | WriterFunction,
    options: SourceFileCreateOptions & { markInProject: boolean },
  ) {
    sourceFileText = sourceFileText instanceof Function ? getTextFromStringOrWriter(this.#context.createWriter(), sourceFileText) : sourceFileText || "";
    if (typeof sourceFileText === "string")
      return this.createSourceFileFromText(filePath, sourceFileText, options);

    const writer = this.#context.createWriter();
    const structurePrinter = this.#context.structurePrinterFactory.forSourceFile({
      isAmbient: FileUtils.getExtension(filePath) === ".d.ts",
    });
    structurePrinter.printText(writer, sourceFileText);

    return this.createSourceFileFromText(filePath, writer.toString(), options);
  }

  /**
   * Adds many source files by structure or text, and returns them in the order they were given.
   *
   * Equivalent to calling {@link createSourceFile} for each, except that every file's
   * text is written before any source file added event fires. A handler for that
   * event that asks the compiler a question — an unresolved import re-resolving, say
   * — is what forces the waiting writes open, and asking once for the whole batch is
   * one reopen rather than one for each file.
   * @param files - File paths and the structure or text for each.
   * @param options - Options.
   */
  createSourceFiles(
    files: readonly { filePath: StandardizedFilePath; sourceFileText: string | OptionalKind<SourceFileStructure> | WriterFunction }[],
    options: SourceFileCreateOptions & { markInProject: boolean },
  ): SourceFile[] {
    return this.#withDeferredAddedEvents(() => files.map(file => this.createSourceFile(file.filePath, file.sourceFileText, options)));
  }

  /**
   * Creates a source file from a file path and text.
   * Adds it to the cache.
   * @param filePath - File path for the source file.
   * @param sourceText - Text to create the source file with.
   * @param options - Options.
   * @throws InvalidOperationError if the file exists.
   */
  createSourceFileFromText(filePath: StandardizedFilePath, sourceText: string, options: SourceFileCreateOptions & { markInProject: boolean }) {
    filePath = this.#context.fileSystemWrapper.getStandardizedAbsolutePath(filePath);
    if (options.overwrite === true)
      return this.#createOrOverwriteSourceFileFromText(filePath, sourceText, options as MakeOptionalUndefined<typeof options>);
    this.#throwIfStandardizedFileExists(filePath, "Did you mean to provide the overwrite option?");
    return this.#createSourceFileFromTextInternal(filePath, sourceText, {
      ...(options as MakeOptionalUndefined<typeof options>),
      queueMkdir: true,
    });
  }

  /**
   * Throws an error if the file exists in the cache or file system.
   * @param filePath - File path.
   * @param prefixMessage - Message to attach on as a prefix.
   */
  throwIfFileExists(filePath: StandardizedFilePath, prefixMessage?: string) {
    filePath = this.#context.fileSystemWrapper.getStandardizedAbsolutePath(filePath);
    this.#throwIfStandardizedFileExists(filePath, prefixMessage);
  }

  #throwIfStandardizedFileExists(filePath: StandardizedFilePath, prefixMessage?: string) {
    if (!this.#sourceFileCacheByFilePath.has(filePath) && !this.#context.fileSystemWrapper.fileExistsSync(filePath))
      return;
    prefixMessage = prefixMessage == null ? "" : prefixMessage + " ";
    throw new errors.InvalidOperationError(`${prefixMessage}A source file already exists at the provided file path: ${filePath}`);
  }

  #createOrOverwriteSourceFileFromText(
    filePath: StandardizedFilePath,
    sourceText: string,
    options: { markInProject: boolean; scriptKind: ScriptKind | undefined },
  ) {
    filePath = this.#context.fileSystemWrapper.getStandardizedAbsolutePath(filePath);
    const existingSourceFile = this.addOrGetSourceFileFromFilePath(filePath, options);
    if (existingSourceFile != null) {
      for (const child of existingSourceFile.getChildren())
        child.forget();
      this.replaceCompilerNode(existingSourceFile, this.createCompilerSourceFileFromText(filePath, sourceText, options.scriptKind));
      return existingSourceFile;
    }

    return this.#createSourceFileFromTextInternal(filePath, sourceText, {
      ...options,
      queueMkdir: true,
    });
  }

  /**
   * Gets the source file from the cache by a file path.
   * @param filePath - File path.
   */
  getSourceFileFromCacheFromFilePath(filePath: StandardizedFilePath): SourceFile | undefined {
    filePath = this.#context.fileSystemWrapper.getStandardizedAbsolutePath(filePath);
    return this.#sourceFileCacheByFilePath.get(filePath);
  }

  /**
   * Gets a source file from a file path. Will use the file path cache if the file exists.
   * @param filePath - File path to get the file from.
   */
  addOrGetSourceFileFromFilePath(filePath: StandardizedFilePath, options: { markInProject: boolean; scriptKind: ScriptKind | undefined }):
    | SourceFile
    | undefined
  {
    filePath = this.#context.fileSystemWrapper.getStandardizedAbsolutePath(filePath);
    let sourceFile = this.#sourceFileCacheByFilePath.get(filePath);
    if (sourceFile == null) {
      if (!options.markInProject && options.scriptKind == null) {
        const compilerSourceFile = this.documentRegistry.getExistingSourceFile(filePath);
        if (compilerSourceFile != null) {
          sourceFile = this.getSourceFile(compilerSourceFile, { markInProject: false });
          sourceFile._setIsSaved(true);
          const fileText = this.#context.fileSystemWrapper.readFileIfExistsSync(filePath, this.#context.getEncoding());
          if (fileText != null && StringUtils.hasBom(fileText))
            sourceFile._hasBom = true;
          return sourceFile;
        }
      }
      const fileText = this.#context.fileSystemWrapper.readFileIfExistsSync(filePath, this.#context.getEncoding());
      if (fileText != null) {
        this.#context.logger.log(`Loaded file: ${filePath}`);
        sourceFile = options.markInProject
          ? this.#createSourceFileFromTextInternal(filePath, fileText, {
            markInProject: options.markInProject,
            scriptKind: options.scriptKind,
            queueMkdir: false,
          })
          : this.#createDetachedSourceFileFromDiskText(filePath, fileText, options.scriptKind);
        sourceFile._setIsSaved(true); // source files loaded from the disk are saved to start with
      }
    }

    if (sourceFile != null && options.markInProject) {
      sourceFile._markAsInProject();
      this.documentRegistry.addRootFile(filePath);
    }

    return sourceFile;
  }

  /**
   * Gets a source file by the name the compiler reported it under.
   *
   * A lib file the compiler carries is named `bundled:///libs/lib.es5.d.ts`, which
   * no file system can answer for, so it is asked of the compiler. Every other name
   * is an ordinary path and is read as one.
   */
  getSourceFileFromCompilerFileName(fileName: string): SourceFile | undefined {
    if (isCompilerOwnedPath(fileName)) {
      const compilerSourceFile = this.documentRegistry.getSourceFile(fileName);
      return compilerSourceFile == null ? undefined : this.getSourceFile(compilerSourceFile, { markInProject: false });
    }
    const filePath = this.#context.fileSystemWrapper.getStandardizedAbsolutePath(fileName);
    const cached = this.#sourceFileCacheByFilePath.get(filePath);
    if (cached != null)
      return cached;
    if (this.documentRegistry.snapshotsOpened > 0) {
      const compilerSourceFile = this.documentRegistry.getSourceFile(fileName);
      if (compilerSourceFile != null)
        return this.getSourceFile(compilerSourceFile, { markInProject: false });
    }
    return this.addOrGetSourceFileFromFilePath(filePath, { markInProject: false, scriptKind: undefined });
  }

  /**
   * Gets many source files from their file paths in one go, using the file path
   * cache where it can, and returns them in the order the paths were given —
   * `undefined` where the file system has no such file.
   *
   * Equivalent to calling {@link addOrGetSourceFileFromFilePath} for each path,
   * except that everything read off the file system is parsed as a single batch —
   * the document registry is told about the whole batch at once and hands back the
   * parsed files, where one at a time each file is wrapped around a parse that has
   * not happened yet. Both cost one reopen; this one does less bookkeeping to get
   * there, and is the shape the callers that have all the paths already want.
   */
  addOrGetSourceFilesFromFilePaths(
    filePaths: readonly StandardizedFilePath[],
    options: { markInProject: boolean; scriptKind: ScriptKind | undefined },
  ): (SourceFile | undefined)[] {
    const standardizedFilePaths = filePaths.map(filePath => this.#context.fileSystemWrapper.getStandardizedAbsolutePath(filePath));
    const toAdd: { filePath: StandardizedFilePath; text: string }[] = [];
    const queued = new Set<StandardizedFilePath>();

    // a path given twice is read once, the way the same path asked for twice one at a
    // time would be — the second ask found the first in the cache, and nothing reaches
    // the cache until the whole batch has been written
    for (const filePath of standardizedFilePaths) {
      if (this.#sourceFileCacheByFilePath.has(filePath) || queued.has(filePath))
        continue;
      queued.add(filePath);
      const fileText = this.#context.fileSystemWrapper.readFileIfExistsSync(filePath, this.#context.getEncoding());
      if (fileText == null)
        continue;
      this.#context.logger.log(`Loaded file: ${filePath}`);
      toAdd.push({ filePath, text: fileText });
    }

    // each file's text is written now and its tree fetched when something wants it, the
    // same as a create. Asking the program for all of them here instead is what a batch
    // add used to do, and it dominated everything else: 307 ms for 300 files against
    // 3 ms to write them, because a file is fetched and decoded one at a time.
    const added = new Map<StandardizedFilePath, SourceFile>();
    this.#withDeferredAddedEvents(() => {
      for (const file of toAdd) {
        const sourceFile = this.#createSourceFileFromTextInternal(file.filePath, file.text, {
          ...options,
          queueMkdir: false,
        });
        sourceFile._setIsSaved(true); // source files loaded from the disk are saved to start with
        added.set(file.filePath, sourceFile);
      }
    });

    return standardizedFilePaths.map(filePath => {
      const sourceFile = added.get(filePath) ?? this.#sourceFileCacheByFilePath.get(filePath);
      if (sourceFile != null && options.markInProject)
        sourceFile._markAsInProject();
      return sourceFile;
    });
  }

  /**
   * Runs `action` with every source file added event held until it finishes.
   *
   * A handler for that event that asks the compiler a question — an unresolved import
   * re-resolving, say — is what forces the waiting writes open, so asking once for a
   * whole batch is one reopen rather than one for each file.
   *
   * A nested call joins the batch already collecting rather than starting one, which
   * would take the outer batch's events with it when it finished.
   */
  #withDeferredAddedEvents<T>(action: () => T): T {
    if (this.#deferredSourceFilesAdded != null)
      return action();

    this.#deferredSourceFilesAdded = [];
    try {
      return action();
    } finally {
      // fired even when the action threw part way through, because the files before
      // that point were created and a loop would have reported them
      const deferred = this.#deferredSourceFilesAdded;
      this.#deferredSourceFilesAdded = undefined;
      for (const sourceFile of deferred)
        this.#sourceFileAddedEventContainer.fire(sourceFile);
    }
  }

  /**
   * Adds a file the compiler resolved into the program but ts-morph was never told about.
   *
   * tsgo resolves modules, `/// <reference>`s and type directives inside the
   * compiler and reports no callback for the files it loads, so a file can be in
   * the program without having gone through the factory. Only files the program
   * already holds are added — this must not turn a lookup into a file load.
   *
   * The file is wrapped straight off the program rather than pushed back into the
   * document registry, because the registry names every file it holds in its
   * tsconfig's `files` and that would make a resolved dependency or a lib file a
   * root of the project. A root is a file the project asked for by name, so the
   * compiler stops reporting it as found while searching node_modules or as a
   * default library — which is what `isFromExternalLibrary` and
   * `isSourceFileDefaultLibrary` answer from.
   */
  addSourceFileFromProgramFromFilePath(filePath: StandardizedFilePath): SourceFile | undefined {
    filePath = this.#context.fileSystemWrapper.getStandardizedAbsolutePath(filePath);
    const existingSourceFile = this.#sourceFileCacheByFilePath.get(filePath);
    if (existingSourceFile != null)
      return existingSourceFile;
    const compilerSourceFile = this.documentRegistry.getSourceFile(filePath);
    if (compilerSourceFile == null)
      return undefined;
    const sourceFile = this.getSourceFile(compilerSourceFile, { markInProject: false });
    sourceFile._setIsSaved(true); // the compiler read it off the file system
    // The compiler strips a byte order mark from the text it parses and does not
    // report that it did, so the file system is asked instead. Without this the
    // mark is lost the next time the file is saved.
    const fileText = this.#context.fileSystemWrapper.readFileIfExistsSync(filePath, this.#context.getEncoding());
    if (fileText != null && StringUtils.hasBom(fileText))
      sourceFile._hasBom = true;
    return sourceFile;
  }

  /**
   * Wraps a file the program is known to hold, without fetching its tree.
   *
   * Only for a caller reading the program's own list of file names, where the file
   * being there is already established and must not be established again by fetching
   * it. That fetch is not free at this scale: a 300-file project pulls in 63 lib files,
   * and `lib.es5.d.ts` and its siblings are the largest trees anywhere, so fetching
   * every one of them cost 128 ms of a construction that never looks at one. The tree
   * and the byte-order-mark check that needs the file off disk both wait until
   * something reads the file.
   *
   * Wrapped straight off the program rather than pushed back into the document
   * registry, for the reason {@link addSourceFileFromProgramFromFilePath} gives.
   */
  addKnownProgramSourceFile(filePath: StandardizedFilePath): SourceFile {
    filePath = this.#context.fileSystemWrapper.getStandardizedAbsolutePath(filePath);
    const existingSourceFile = this.#sourceFileCacheByFilePath.get(filePath);
    if (existingSourceFile != null)
      return existingSourceFile;

    const sourceFile: SourceFile = new SourceFile(this.#context, () => {
      const compilerSourceFile = this.documentRegistry.getSourceFileOrThrow(filePath);
      this.#nodeCache.set(compilerSourceFile, sourceFile);
      // The compiler strips a byte order mark from the text it parses and does not
      // report that it did, so the file system is asked instead. Without this the mark
      // is lost the next time the file is saved — and a save reads the text, which is
      // what brings it here, so asking now is soon enough.
      const fileText = this.#context.fileSystemWrapper.readFileIfExistsSync(filePath, this.#context.getEncoding());
      if (fileText != null && StringUtils.hasBom(fileText))
        sourceFile._hasBom = true;
      return compilerSourceFile;
    }, filePath);

    this.#context.inProjectCoordinator.setSourceFileNotInProject(sourceFile);
    this.#addSourceFileToCache(sourceFile, false);
    sourceFile._setIsSaved(true); // the compiler read it off the file system
    this.#fireSourceFileAdded(sourceFile);
    return sourceFile;
  }

  /**
   * Gets if the internal cache contains a source file at a specific file path.
   * @param filePath - File path to check.
   */
  containsSourceFileAtPath(filePath: StandardizedFilePath) {
    filePath = this.#context.fileSystemWrapper.getStandardizedAbsolutePath(filePath);
    return this.#sourceFileCacheByFilePath.has(filePath);
  }

  /**
   * Gets if the internal cache contains a source file with the specified directory path.
   * @param dirPath - Directory path to check.
   */
  containsDirectoryAtPath(dirPath: StandardizedFilePath) {
    dirPath = this.#context.fileSystemWrapper.getStandardizedAbsolutePath(dirPath);
    return this.#directoryCache.has(dirPath);
  }

  /**
   * Gets the source file for a node.
   * @param compilerNode - Compiler node to get the source file of.
   */
  getSourceFileForNode(compilerNode: ts.Node) {
    let currentNode = compilerNode;
    while (currentNode.kind !== SyntaxKind.SourceFile) {
      if (currentNode.parent == null)
        return undefined;
      currentNode = currentNode.parent;
    }
    return this.getSourceFile(currentNode as ts.SourceFile, NO_MARK_IN_PROJECT_OPTIONS);
  }

  /**
   * Gets if the factory contains the compiler node in its internal cache.
   * @param compilerNode - Compiler node.
   */
  hasCompilerNode(compilerNode: ts.Node) {
    return this.#nodeCache.has(compilerNode);
  }

  /**
   * Gets an existing node from the cache.
   * @param compilerNode - Compiler node.
   */
  getExistingNodeFromCompilerNode(compilerNode: ts.Node) {
    return this.#nodeCache.get(compilerNode);
  }

  /**
   * Validates that a compiler node belongs to a current source file in this factory and returns its wrapped node.
   * @param compilerNode - Compiler node to validate and wrap.
   */
  getValidatedNodeFromCompilerNode<NodeType extends ts.Node>(compilerNode: NodeType): CompilerNodeToWrappedType<NodeType> {
    return this.#getValidatedNodeFromCompilerNode(compilerNode, true)!;
  }

  /**
   * Validates that a compiler node belongs to a current source file in this factory and returns its wrapped node,
   * or returns undefined if the compiler node is undefined or cannot be wrapped.
   * @param compilerNode - Compiler node to validate and wrap.
   */
  getValidatedNodeFromCompilerNodeIfExists<NodeType extends ts.Node>(
    compilerNode: NodeType | undefined,
  ): CompilerNodeToWrappedType<NodeType> | undefined {
    return this.#getValidatedNodeFromCompilerNode(compilerNode, false);
  }

  #getValidatedNodeFromCompilerNode<NodeType extends ts.Node>(
    compilerNode: NodeType | undefined,
    throwOnInvalid: boolean,
  ): CompilerNodeToWrappedType<NodeType> | undefined {
    if (this.#isDisposed) {
      if (throwOnInvalid)
        throw new errors.InvalidOperationError("Cannot perform this operation on a disposed Project.");
      return undefined;
    }
    if (compilerNode == null) {
      if (throwOnInvalid)
        throw new errors.InvalidOperationError("The provided compiler node cannot be null or undefined.");
      return undefined;
    }

    const cachedNode = this.#nodeCache.get(compilerNode);
    if (cachedNode != null)
      return cachedNode as CompilerNodeToWrappedType<NodeType>;

    if (compilerNode.kind === SyntaxKind.SourceFile) {
      const resolved = this.#resolveProgramSourceFile(compilerNode as unknown as ts.SourceFile);
      if (resolved != null)
        return resolved as unknown as CompilerNodeToWrappedType<NodeType>;
      if (throwOnInvalid)
        throw new errors.InvalidOperationError("The provided compiler node does not belong to a source file in this project or is out of date.");
      return undefined;
    }

    const isSynthesized = (compilerNode.flags & ts.NodeFlags.Synthesized) !== 0;
    const isReconstructedCandidate = isSynthesized
      && (compilerNode.kind === SyntaxKind.SyntaxList || isPunctuationOrKeywordToken(compilerNode.kind))
      && compilerNode.parent != null;
    if ((isSynthesized && !isReconstructedCandidate) || !(compilerNode.pos >= 0) || !(compilerNode.end >= compilerNode.pos)) {
      if (throwOnInvalid)
        throw new errors.InvalidOperationError("Cannot get a wrapped node from a synthesized or invalid compiler node.");
      return undefined;
    }

    let current: ts.Node | undefined = compilerNode.parent;
    let wrappedSourceFile: SourceFile | undefined;
    let rootSourceFile: ts.SourceFile | undefined;
    while (current != null) {
      const cachedAncestor = this.#nodeCache.get(current);
      if (cachedAncestor != null) {
        wrappedSourceFile = cachedAncestor._sourceFile;
        break;
      }
      if (current.kind === SyntaxKind.SourceFile)
        rootSourceFile = current as ts.SourceFile;
      current = current.parent;
    }

    if (wrappedSourceFile == null && rootSourceFile != null)
      wrappedSourceFile = this.#resolveProgramSourceFile(rootSourceFile);

    if (wrappedSourceFile == null) {
      if (throwOnInvalid)
        throw new errors.InvalidOperationError("The provided compiler node does not belong to a source file in this project or is out of date.");
      return undefined;
    }

    const owningSourceFile = rootSourceFile ?? wrappedSourceFile.compilerNode;
    if (isSynthesized && !isReconstructedChild(compilerNode, owningSourceFile)) {
      if (throwOnInvalid)
        throw new errors.InvalidOperationError("Cannot get a wrapped node from a synthesized or invalid compiler node.");
      return undefined;
    }

    let targetCompilerNode: ts.Node = compilerNode;
    if (rootSourceFile != null && wrappedSourceFile.compilerNode !== rootSourceFile) {
      const matched = findMatchingCompilerNode(wrappedSourceFile.compilerNode, compilerNode);
      if (matched == null) {
        if (throwOnInvalid)
          throw new errors.InvalidOperationError("The provided compiler node does not belong to a source file in this project or is out of date.");
        return undefined;
      }
      targetCompilerNode = matched;
    }

    // track parent tokens in ExtendedParser so wrapped tokens, syntax lists, and JSDoc nodes stay synced across manipulations and forget()
    const tokenHost = getTokenTrackingHost(targetCompilerNode);
    if (tokenHost != null && !ExtendedParser.hasParsedTokens(tokenHost))
      ExtendedParser.getCompilerChildren(tokenHost, wrappedSourceFile.compilerNode);

    return this.getNodeFromCompilerNode(targetCompilerNode, wrappedSourceFile) as CompilerNodeToWrappedType<NodeType>;
  }

  #resolveProgramSourceFile(sf: ts.SourceFile): SourceFile | undefined {
    if (this.#forgottenSourceFiles.has(sf))
      return undefined;
    if (this.documentRegistry.getExistingSourceFile(sf.fileName) !== sf)
      return undefined;
    if (isCompilerOwnedPath(sf.fileName)) {
      const existing = this.#sourceFileCacheByFilePath.get(sf.fileName as string as StandardizedFilePath);
      if (existing != null)
        return existing;
      return this.getSourceFile(sf, { markInProject: false });
    }
    const filePath = this.#context.fileSystemWrapper.getStandardizedAbsolutePath(sf.fileName);
    const existing = this.#sourceFileCacheByFilePath.get(filePath);
    if (existing != null) {
      // trigger lazy compilerNode initialization so it binds to `sf` when not yet parsed
      existing.compilerNode;
      return existing;
    }
    const wrapped = this.getSourceFile(sf, { markInProject: false });
    wrapped._setIsSaved(true);
    const fileText = this.#context.fileSystemWrapper.readFileIfExistsSync(filePath, this.#context.getEncoding());
    if (fileText != null && StringUtils.hasBom(fileText))
      wrapped._hasBom = true;
    return wrapped;
  }

  /**
   * Gets a wrapped compiler type based on the node's kind.
   * @param node - Node to get the wrapped object from.
   */
  getNodeFromCompilerNode<NodeType extends ts.Node>(compilerNode: NodeType, sourceFile: SourceFile | undefined): CompilerNodeToWrappedType<NodeType> {
    if (compilerNode.kind === SyntaxKind.SourceFile) {
      if (sourceFile != null && sourceFile.compilerNode === (compilerNode as ts.Node))
        return sourceFile as Node as CompilerNodeToWrappedType<NodeType>;
      return this.getSourceFile(compilerNode as any as ts.SourceFile, NO_MARK_IN_PROJECT_OPTIONS) as Node as CompilerNodeToWrappedType<NodeType>;
    }

    const cachedNode = this.#nodeCache.get(compilerNode);
    if (cachedNode != null)
      return cachedNode as CompilerNodeToWrappedType<NodeType>;

    const node = this.#createNode(compilerNode, sourceFile);
    this.#initializeNode(compilerNode, sourceFile);
    this.#nodeCache.setAndTrack(compilerNode, node);
    return node as CompilerNodeToWrappedType<NodeType>;
  }

  /**
   * Wraps text as a source file, without parsing it.
   *
   * Parsing is what used to make the compiler reopen its project, and a reopen costs
   * more the more files the project holds — so a loop that creates files one at a time
   * would be quadratic in their number if each one parsed as it went. The text is
   * handed to the document registry, which holds the change; the wrapper carries the
   * path it was given and asks the registry for the parsed file only when something
   * wants the tree, by which time a whole run of creates has been collected into one
   * reopen.
   *
   * The tree it then asks for is a parse of the text the registry holds rather than the
   * file the program holds, so a create followed by a manipulation — the commonest
   * codegen loop there is — never opens the project at all until something semantic is
   * asked. See DocumentRegistry#parseSourceFileAt.
   */
  #createSourceFileFromTextInternal(
    filePath: StandardizedFilePath,
    text: string,
    options: { markInProject: boolean; scriptKind: ScriptKind | undefined; queueMkdir: boolean },
  ): SourceFile {
    const hasBom = StringUtils.hasBom(text);
    if (hasBom)
      text = StringUtils.stripBom(text);
    this.documentRegistry.setSourceFileText(filePath, text, { isRoot: options.markInProject });

    const sourceFile: SourceFile = new SourceFile(this.#context, () => {
      const compilerSourceFile = (options.scriptKind == null ? this.documentRegistry.getExistingSourceFile(filePath) : undefined)
        ?? this.documentRegistry.parseSourceFileAt(filePath, options.scriptKind);
      // the node the wrapper is for is only known now, so this is where the node
      // cache learns of it — every other path to it goes through the file path
      // cache, which has had the wrapper since it was made
      this.#nodeCache.set(compilerSourceFile, sourceFile);
      return compilerSourceFile;
    }, filePath);

    if (!options.markInProject)
      this.#context.inProjectCoordinator.setSourceFileNotInProject(sourceFile);
    this.#addSourceFileToCache(sourceFile, options.queueMkdir);
    if (hasBom)
      sourceFile._hasBom = true;

    if (options.markInProject) {
      sourceFile._markAsInProject();
      this.documentRegistry.addRootFile(sourceFile.getFilePath());
    }
    this.#fireSourceFileAdded(sourceFile);

    return sourceFile;
  }

  /**
   * Wraps an unmodified disk file outside the project without writing into the
   * document registry, so loading an external file never invalidates an open snapshot.
   */
  #createDetachedSourceFileFromDiskText(
    filePath: StandardizedFilePath,
    text: string,
    scriptKind: ScriptKind | undefined,
  ): SourceFile {
    const hasBom = StringUtils.hasBom(text);
    if (hasBom)
      text = StringUtils.stripBom(text);

    const sourceFile: SourceFile = new SourceFile(this.#context, () => {
      const compilerSourceFile = (scriptKind == null ? this.documentRegistry.getExistingSourceFile(filePath) : undefined)
        ?? this.documentRegistry.parseDetachedSourceFile(filePath, text, scriptKind);
      this.#nodeCache.set(compilerSourceFile, sourceFile);
      return compilerSourceFile;
    }, filePath);

    this.#context.inProjectCoordinator.setSourceFileNotInProject(sourceFile);
    this.#addSourceFileToCache(sourceFile, false);
    if (hasBom)
      sourceFile._hasBom = true;
    this.#fireSourceFileAdded(sourceFile);

    return sourceFile;
  }

  /**
   * Writes text to a file and parses it as a source file.
   *
   * This is the tree a manipulation hands back, and nothing about it is semantic — the
   * file's text changed and its tree is wanted again. It goes through the registry's
   * parse-only path, so the compiler is not reopened: the change waits with the others
   * until something asks a question that needs a program. The nodes are the compiler's
   * own and their handles resolve into whatever program next holds this text, so a
   * semantic question asked of one of them still answers about the edit.
   *
   * A script kind names what the text is to be parsed as; without one the compiler
   * derives it from the file extension.
   */
  createCompilerSourceFileFromText(filePath: StandardizedFilePath, text: string, scriptKind?: ScriptKind): ts.SourceFile {
    const existing = this.#sourceFileCacheByFilePath.get(filePath);
    const isRoot = existing == null || existing._isInProject();
    return this.documentRegistry.parseSourceFileText(filePath, text, scriptKind, { isRoot });
  }

  /**
   * Gets a wrapped source file from a compiler source file.
   * @param sourceFile - Compiler source file.
   */
  getSourceFile(compilerSourceFile: ts.SourceFile, options: { markInProject: boolean; queueMkdir?: boolean }): SourceFile {
    let wasAdded = false;
    // check the file path cache first in case this source file object is for an old manipulation (see issue 1164)
    let sourceFile = this.#sourceFileCacheByFilePath.get(compilerSourceFile.fileName as string as StandardizedFilePath)
      ?? this.#nodeCache.get(compilerSourceFile) as SourceFile | undefined;
    if (sourceFile == null) {
      sourceFile = new SourceFile(this.#context, compilerSourceFile);

      if (!options.markInProject)
        this.#context.inProjectCoordinator.setSourceFileNotInProject(sourceFile);

      this.#addSourceFileToCache(sourceFile, options.queueMkdir === true);
      this.#nodeCache.setAndTrack(compilerSourceFile, sourceFile);
      wasAdded = true;
    }

    if (options.markInProject) {
      sourceFile._markAsInProject();
      this.documentRegistry.addRootFile(sourceFile.getFilePath());
    }

    if (wasAdded)
      this.#fireSourceFileAdded(sourceFile);

    return sourceFile;
  }

  #fireSourceFileAdded(sourceFile: SourceFile) {
    if (this.#deferredSourceFilesAdded != null)
      this.#deferredSourceFilesAdded.push(sourceFile);
    else
      this.#sourceFileAddedEventContainer.fire(sourceFile);
  }

  #addSourceFileToCache(sourceFile: SourceFile, queueMkdir: boolean) {
    const filePath = sourceFile.getFilePath();
    this.#sourceFileCacheByFilePath.set(filePath, sourceFile);
    // a lib file the compiler carries is on no file system: its path names no
    // directory to create and no queued deletion to undo, and standardizing it
    // would produce the nonsense relative path `./bundled:/libs/…`
    if (isCompilerOwnedPath(filePath))
      return;
    this.#context.fileSystemWrapper.removeFileDelete(filePath);
    this.#directoryCache.addSourceFile(sourceFile, queueMkdir);
  }

  /**
   * Gets a directory from a path.
   * @param dirPath - Directory path.
   */
  getDirectoryFromPath(dirPath: StandardizedFilePath, options: { markInProject: boolean }) {
    dirPath = this.#context.fileSystemWrapper.getStandardizedAbsolutePath(dirPath);
    let directory = this.#directoryCache.get(dirPath);

    if (directory == null && this.#context.fileSystemWrapper.directoryExistsSync(dirPath))
      directory = this.#directoryCache.createOrAddIfExists(dirPath, false);

    if (directory != null && options.markInProject)
      directory._markAsInProject();

    return directory;
  }

  /**
   * Creates or adds a directory if it doesn't exist.
   * @param dirPath - Directory path.
   */
  createDirectoryOrAddIfExists(dirPath: StandardizedFilePath, options: { markInProject: boolean }) {
    const directory = this.#directoryCache.createOrAddIfExists(dirPath);
    if (directory != null && options.markInProject)
      directory._markAsInProject();
    return directory;
  }

  /**
   * Gets a directory.
   * @param dirPath - Directory path.
   */
  getDirectoryFromCache(dirPath: StandardizedFilePath) {
    return this.#directoryCache.get(dirPath);
  }

  /**
   * Gets a directory from the cache, but only if it's in the cache.
   * @param dirPath - Directory path.
   */
  getDirectoryFromCacheOnlyIfInCache(dirPath: StandardizedFilePath) {
    return this.#directoryCache.has(dirPath)
      ? this.#directoryCache.get(dirPath)
      : undefined;
  }

  /**
   * Gets all the directories iterated by depth.
   */
  getDirectoriesByDepth() {
    return this.#directoryCache.getAllByDepth();
  }

  /**
   * Gets the directories without a parent.
   */
  getOrphanDirectories() {
    return this.#directoryCache.getOrphans();
  }

  /**
   * Gets a wrapped type from a compiler type.
   * @param type - Compiler type.
   */
  getType<TType extends ts.Type>(type: TType): Type<TType> {
    if ((type.flags & TypeFlags.TypeParameter) === TypeFlags.TypeParameter)
      return this.getTypeParameter(type as any as ts.TypeParameter) as any as Type<TType>;
    let item = this.#typeCache?.get(type) as Type<TType> | undefined;
    if (item == null) {
      item = new Type<TType>(this.#context, type);
      (this.#typeCache ??= new WeakMap()).set(type, item);
    }
    return item;
  }

  /**
   * Gets a wrapped type parameter from a compiler type parameter.
   * @param typeParameter - Compiler type parameter
   */
  getTypeParameter(typeParameter: ts.TypeParameter): TypeParameter {
    let item = this.#typeParameterCache?.get(typeParameter);
    if (item == null) {
      item = new TypeParameter(this.#context, typeParameter);
      (this.#typeParameterCache ??= new WeakMap()).set(typeParameter, item);
    }
    return item;
  }

  /**
   * Gets a wrapped type predicate from a compiler type predicate.
   * @param typePredicate - Compiler type predicate.
   */
  getTypePredicate(typePredicate: ts.TypePredicate): TypePredicate {
    let item = this.#typePredicateCache?.get(typePredicate);
    if (item == null) {
      item = new TypePredicate(this.#context, typePredicate);
      (this.#typePredicateCache ??= new WeakMap()).set(typePredicate, item);
    }
    return item;
  }

  /**
   * Gets a wrapped index info from a compiler index info.
   * @param indexInfo - Compiler index info.
   */
  getIndexInfo(indexInfo: ts.IndexInfo): IndexInfo {
    let item = this.#indexInfoCache?.get(indexInfo);
    if (item == null) {
      item = new IndexInfo(this.#context, indexInfo);
      (this.#indexInfoCache ??= new WeakMap()).set(indexInfo, item);
    }
    return item;
  }

  /**
   * Gets a wrapped signature from a compiler signature.
   * @param signature - Compiler signature.
   */
  getSignature(signature: ts.Signature): Signature {
    let item = this.#signatureCache?.get(signature);
    if (item == null) {
      item = new Signature(this.#context, signature);
      (this.#signatureCache ??= new WeakMap()).set(signature, item);
    }
    return item;
  }

  /**
   * Gets a wrapped symbol from a compiler symbol.
   * @param symbol - Compiler symbol.
   */
  getSymbol(symbol: ts.Symbol): Symbol {
    let item = this.#symbolCache?.get(symbol);
    if (item == null) {
      item = new Symbol(this.#context, symbol);
      (this.#symbolCache ??= new WeakMap()).set(symbol, item);
    }
    return item;
  }

  /**
   * Gets a wrapped definition info from a compiler object.
   * @param compilerObject - Compiler definition info.
   */
  getDefinitionInfo(compilerObject: ts.DefinitionInfo): DefinitionInfo {
    let item = this.#definitionInfoCache?.get(compilerObject);
    if (item == null) {
      item = new DefinitionInfo(this.#context, compilerObject);
      (this.#definitionInfoCache ??= new WeakMap()).set(compilerObject, item);
    }
    return item;
  }

  /**
   * Gets a wrapped document span from a compiler object.
   * @param compilerObject - Compiler document span.
   */
  getDocumentSpan(compilerObject: ts.DocumentSpan): DocumentSpan {
    let item = this.#documentSpanCache?.get(compilerObject);
    if (item == null) {
      item = new DocumentSpan(this.#context, compilerObject);
      (this.#documentSpanCache ??= new WeakMap()).set(compilerObject, item);
    }
    return item;
  }

  /**
   * Gets a wrapped referenced entry from a compiler object.
   * @param compilerObject - Compiler referenced entry.
   */
  getReferencedSymbolEntry(compilerObject: ts.ReferencedSymbolEntry): ReferencedSymbolEntry {
    let item = this.#referencedSymbolEntryCache?.get(compilerObject);
    if (item == null) {
      item = new ReferencedSymbolEntry(this.#context, compilerObject);
      (this.#referencedSymbolEntryCache ??= new WeakMap()).set(compilerObject, item);
    }
    return item;
  }

  /**
   * Gets a wrapped referenced symbol from a compiler object.
   * @param compilerObject - Compiler referenced symbol.
   */
  getReferencedSymbol(compilerObject: ts.ReferencedSymbol): ReferencedSymbol {
    let item = this.#referencedSymbolCache?.get(compilerObject);
    if (item == null) {
      item = new ReferencedSymbol(this.#context, compilerObject);
      (this.#referencedSymbolCache ??= new WeakMap()).set(compilerObject, item);
    }
    return item;
  }

  /**
   * Gets a wrapped referenced symbol definition info from a compiler object.
   * @param compilerObject - Compiler referenced symbol definition info.
   */
  getReferencedSymbolDefinitionInfo(compilerObject: ts.ReferencedSymbolDefinitionInfo): ReferencedSymbolDefinitionInfo {
    let item = this.#referencedSymbolDefinitionInfoCache?.get(compilerObject);
    if (item == null) {
      item = new ReferencedSymbolDefinitionInfo(this.#context, compilerObject);
      (this.#referencedSymbolDefinitionInfoCache ??= new WeakMap()).set(compilerObject, item);
    }
    return item;
  }

  /**
   * Gets a wrapped diagnostic from a compiler diagnostic.
   * @param diagnostic - Compiler diagnostic.
   */
  getDiagnostic(diagnostic: ts.Diagnostic): Diagnostic {
    let item = this.#diagnosticCache?.get(diagnostic);
    if (item == null) {
      item = diagnostic.fileName != null
          && diagnostic.pos >= 0
          && this.containsSourceFileAtPath(this.#context.fileSystemWrapper.getStandardizedAbsolutePath(diagnostic.fileName))
        ? new DiagnosticWithLocation(this.#context, diagnostic as ts.DiagnosticWithLocation)
        : new Diagnostic(this.#context, diagnostic);
      (this.#diagnosticCache ??= new WeakMap()).set(diagnostic, item);
    }
    return item;
  }

  /**
   * Gets a wrapped diagnostic with location from a compiler diagnostic.
   * @param diagnostic - Compiler diagnostic.
   */
  getDiagnosticWithLocation(diagnostic: ts.DiagnosticWithLocation): DiagnosticWithLocation {
    let item = this.#diagnosticCache?.get(diagnostic) as DiagnosticWithLocation | undefined;
    if (item == null) {
      item = new DiagnosticWithLocation(this.#context, diagnostic);
      (this.#diagnosticCache ??= new WeakMap()).set(diagnostic, item);
    }
    return item;
  }

  /**
   * Gets a wrapped diagnostic message chain from a compiler diagnostic message chain.
   * @param diagnosticMessageChain - Compiler diagnostic message chain.
   */
  getDiagnosticMessageChain(compilerObject: ts.Diagnostic): DiagnosticMessageChain {
    let item = this.#diagnosticMessageChainCache?.get(compilerObject);
    if (item == null) {
      item = new DiagnosticMessageChain(compilerObject);
      (this.#diagnosticMessageChainCache ??= new WeakMap()).set(compilerObject, item);
    }
    return item;
  }

  /**
   * Gets a warpped JS doc tag info from a compiler object.
   * @param jsDocTagInfo - Compiler object.
   */
  getJSDocTagInfo(jsDocTagInfo: ts.JSDocTagInfo): JSDocTagInfo {
    let item = this.#jsDocTagInfoCache?.get(jsDocTagInfo);
    if (item == null) {
      item = new JSDocTagInfo(jsDocTagInfo);
      (this.#jsDocTagInfoCache ??= new WeakMap()).set(jsDocTagInfo, item);
    }
    return item;
  }

  /**
   * Replaces a compiler node in the cache.
   * @param oldNode - Old node to remove.
   * @param newNode - New node to use.
   */
  replaceCompilerNode(oldNode: ts.Node | Node, newNode: ts.Node) {
    const nodeToReplace = oldNode instanceof Node ? oldNode.compilerNode : oldNode;
    const node = oldNode instanceof Node ? oldNode : this.#nodeCache.get(oldNode);

    if (nodeToReplace.kind === SyntaxKind.SourceFile && (nodeToReplace as ts.SourceFile).fileName !== (newNode as ts.SourceFile).fileName) {
      const sourceFile = node! as SourceFile;
      // the file is moving off this path, so the compiler drops what it holds for
      // it rather than reading the copy still sitting on the file system
      this.#removeCompilerNodeFromCache(nodeToReplace, { discardContents: true, isMove: true });
      // register newNode in #nodeCache before firing onModified so re-entrant edits can replaceKey(newNode, ...)
      this.#nodeCache.set(newNode, sourceFile);
      sourceFile._replaceCompilerNodeFromFactory(newNode as ts.SourceFile, false);
      this.#addSourceFileToCache(sourceFile, true);
      sourceFile._fireModified();
      this.#sourceFileMovedEventContainer.fire(sourceFile);
    } else {
      this.#nodeCache.replaceKey(nodeToReplace, newNode);
      if (node != null)
        node._replaceCompilerNodeFromFactory(newNode);
    }
  }

  /**
   * Removes a node from the cache.
   * @param node - Node to remove.
   * @param options - How a source file's removal is reported to the compiler.
   */
  removeNodeFromCache(node: Node, options?: RemoveSourceFileOptions) {
    this.#removeCompilerNodeFromCache(node.compilerNode, options);
  }

  /**
   * Ensures a parent node lives at least as long in the forget stack as a child node.
   */
  syncParentForgetPoint(parent: Node, child: Node) {
    this.#nodeCache.syncParentForgetPoint(parent, child);
  }

  /**
   * Removes a compiler node from the cache.
   * @param compilerNode - Compiler node to remove.
   * @param options - How a source file's removal is reported to the compiler.
   */
  #removeCompilerNodeFromCache(compilerNode: ts.Node, options?: RemoveSourceFileOptions & { isMove?: boolean }) {
    this.#nodeCache.removeByKey(compilerNode);

    if (compilerNode.kind === SyntaxKind.SourceFile) {
      const sourceFile = compilerNode as ts.SourceFile;
      this.#forgottenSourceFiles.add(sourceFile);
      // a lib file the compiler carries is cached under the name the compiler gave
      // it, and standardizing that would look for a different file — see
      // #addSourceFileToCache, which keeps it out of the file system's caches
      if (isCompilerOwnedPath(sourceFile.fileName)) {
        const wrappedLibFile = this.#sourceFileCacheByFilePath.get(sourceFile.fileName as string as StandardizedFilePath);
        this.#sourceFileCacheByFilePath.delete(sourceFile.fileName as string as StandardizedFilePath);
        if (wrappedLibFile != null)
          this.#sourceFileRemovedEventContainer.fire(wrappedLibFile);
        return;
      }
      const standardizedFilePath = this.#context.fileSystemWrapper.getStandardizedAbsolutePath(sourceFile.fileName);
      this.#directoryCache.removeSourceFile(standardizedFilePath);
      const wrappedSourceFile = this.#sourceFileCacheByFilePath.get(standardizedFilePath);
      this.#sourceFileCacheByFilePath.delete(standardizedFilePath);
      this.documentRegistry.removeSourceFile(standardizedFilePath, options);
      if (wrappedSourceFile != null && !options?.isMove)
        this.#sourceFileRemovedEventContainer.fire(wrappedSourceFile);
    }
  }

  /**
   * Adds the specified directory to the cache.
   * @param directory - Directory
   */
  addDirectoryToCache(directory: Directory) {
    this.#directoryCache.addDirectory(directory);
  }

  /**
   * Removes the directory from the cache.
   * @param dirPath - Directory path.
   */
  removeDirectoryFromCache(dirPath: StandardizedFilePath) {
    this.#directoryCache.remove(dirPath);
  }

  /**
   * Forgets the nodes created in the block.
   * @param block - Block of code to run.
   */
  forgetNodesCreatedInBlock<T = void>(block: (remember: (...node: Node[]) => void) => T): T;
  /**
   * Asynchronously forgets the nodes created in the block.
   * @param block - Block of code to run.
   */
  forgetNodesCreatedInBlock<T = void>(block: (remember: (...node: Node[]) => void) => Promise<T>): Promise<T>;
  forgetNodesCreatedInBlock<T = void>(block: (remember: (...node: Node[]) => void) => T | Promise<T>): Promise<T> | T {
    // can't use the async keyword here because exceptions that happen when doing this synchronously need to be thrown
    this.#nodeCache.setForgetPoint();
    let wasPromise = false;
    let result: T | Promise<T>;
    try {
      const rememberNodes = this.#rememberNodesFunc ??= (...nodes: Node[]) => {
        for (let i = 0; i < nodes.length; i++)
          this.#nodeCache.rememberNode(nodes[i]);
      };
      result = block(rememberNodes);

      if (Node.isNode(result))
        this.#nodeCache.rememberNode(result);

      if (isPromise(result)) {
        wasPromise = true;
        return result.then(value => {
          try {
            if (Node.isNode(value))
              this.#nodeCache.rememberNode(value);
          } finally {
            this.#nodeCache.forgetLastPoint();
          }
          return value;
        }, err => {
          this.#nodeCache.forgetLastPoint();
          throw err;
        });
      }
    } finally {
      if (!wasPromise)
        this.#nodeCache.forgetLastPoint();
    }
    return result;
  }

  /**
   * Disposes all cached nodes, source files, directories, and event listeners.
   */
  dispose() {
    this.#isDisposed = true;
    this.#context.compilerOptions.onModified(this.#onCompilerOptionsModified, false);
    this.#sourceFileAddedEventContainer.clear();
    this.#sourceFileRemovedEventContainer.clear();
    this.#sourceFileMovedEventContainer.clear();
    for (const node of this.#nodeCache.getValues())
      node._dispose();
    for (const sourceFile of this.#sourceFileCacheByFilePath.values()) {
      if (!sourceFile.wasForgotten())
        sourceFile._dispose();
    }
    this.#nodeCache.clear();
    this.#sourceFileCacheByFilePath.clear();
    this.#directoryCache.clear();
    this.documentRegistry.dispose();
  }

  #createNode<NodeType extends ts.Node>(compilerNode: NodeType, sourceFile: SourceFile | undefined): Node<NodeType> {
    const kind = compilerNode.kind;
    // todo: improve kind to wrapper mappings to handle this scenario
    if ((kind === SyntaxKind.SingleLineCommentTrivia || kind === SyntaxKind.MultiLineCommentTrivia) && isCommentNode(compilerNode)) {
      if (CommentNodeParser.isCommentStatement(compilerNode))
        return new CommentStatement(this.#context, compilerNode, sourceFile) as any as Node<NodeType>;
      if (CommentNodeParser.isCommentClassElement(compilerNode))
        return new CommentClassElement(this.#context, compilerNode, sourceFile) as any as Node<NodeType>;
      if (CommentNodeParser.isCommentTypeElement(compilerNode))
        return new CommentTypeElement(this.#context, compilerNode, sourceFile) as any as Node<NodeType>;
      if (CommentNodeParser.isCommentObjectLiteralElement(compilerNode))
        return new CommentObjectLiteralElement(this.#context, compilerNode, sourceFile) as any as Node<NodeType>;
      if (CommentNodeParser.isCommentEnumMember(compilerNode))
        return new CommentEnumMember(this.#context, compilerNode, sourceFile) as any as Node<NodeType>;
      return errors.throwNotImplementedForNeverValueError(compilerNode);
    }

    const wrappers = this.#kindToWrapperArray;
    const ctor = kind < wrappers.length ? wrappers[kind] : Node;
    return new ctor(this.#context, compilerNode, sourceFile) as Node<NodeType>;
  }

  #initializeNode(compilerNode: ts.Node, sourceFile: SourceFile | undefined) {
    // ensure the parent is created and increment its wrapped child count
    const parent = compilerNode.parent;
    if (parent != null) {
      const parentNode = (sourceFile != null && parent === sourceFile.compilerNode)
        ? sourceFile
        : (this.#nodeCache.get(parent) ?? this.getNodeFromCompilerNode(parent, sourceFile));
      parentNode._wrappedChildCount++;
    }
  }
}

/**
 * The compiler options the tsgo project is opened with.
 *
 * `skipLoadingLibFiles` used to work by leaving the lib files off the file system,
 * which no longer says anything: the compiler's copies are embedded in the wasm
 * module and are what it reads by default. `noLib` is the option that keeps them
 * out of the program, so the translation happens here rather than being exposed on
 * the project's own compiler options.
 */
function getRegistryCompilerOptions(context: ProjectContext): ts.CompilerOptions {
  const compilerOptions = getNormalizedCompilerOptions(context.compilerOptions.get(), context.fileSystemWrapper);
  if (context.skipLoadingLibFiles)
    return { ...compilerOptions, noLib: true };
  return compilerOptions;
}

type NodeConstructor = new(context: ProjectContext, compilerNode: any, sourceFile: SourceFile | undefined) => Node;

const NO_MARK_IN_PROJECT_OPTIONS = { markInProject: false } as const;

let cachedKindToWrapperArray: readonly NodeConstructor[] | undefined;

function getKindToWrapperArray(): readonly NodeConstructor[] {
  if (cachedKindToWrapperArray == null) {
    const len = SyntaxKind.Count;
    const arr = new Array<NodeConstructor>(len);
    for (let i = 0; i < len; i++)
      arr[i] = (kindToWrapperMappings[i] as NodeConstructor | undefined) ?? Node;
    cachedKindToWrapperArray = arr;
  }
  return cachedKindToWrapperArray;
}

function getTokenTrackingHost(compilerNode: ts.Node): ts.Node | undefined {
  if (compilerNode.kind === SyntaxKind.SyntaxList || compilerNode.kind === SyntaxKind.JSDoc)
    return compilerNode.parent;
  if (compilerNode.kind >= SyntaxKind.FirstJSDocTagNode && compilerNode.kind <= SyntaxKind.LastJSDocTagNode)
    return compilerNode.parent.kind === SyntaxKind.JSDoc ? compilerNode.parent.parent : undefined;
  if (isPunctuationOrKeywordToken(compilerNode.kind) && !isDirectForEachChild(compilerNode.parent, compilerNode))
    return compilerNode.parent;
  return undefined;
}

function isPunctuationOrKeywordToken(kind: SyntaxKind) {
  return (kind >= SyntaxKind.FirstPunctuation && kind <= SyntaxKind.LastPunctuation)
    || (kind >= SyntaxKind.FirstKeyword && kind <= SyntaxKind.LastKeyword);
}

function isDirectForEachChild(parent: ts.Node, child: ts.Node) {
  return parent.forEachChild(c => c === child ? true : undefined) === true;
}

function isCommentNode(node: ts.Node): node is CompilerCommentNode {
  return (node as CompilerCommentNode)._commentKind != null;
}

function isReconstructedChild(node: ts.Node, sourceFile: ts.SourceFile): boolean {
  const parent = node.parent;
  if (parent == null)
    return false;
  // @code-fence-allow(getChildren): Ok, not searching for comments.
  for (const child of parent.getChildren(sourceFile)) {
    if (child === node)
      return true;
    // @code-fence-allow(getChildren): Ok, not searching for comments.
    if (child.kind === SyntaxKind.SyntaxList && child.getChildren(sourceFile).includes(node))
      return true;
  }
  return false;
}

function isPromise<TValue>(value: unknown): value is Promise<TValue> {
  return value != null && typeof (value as any).then === "function";
}

function findMatchingCompilerNode(sourceFile: ts.SourceFile, target: ts.Node): ts.Node | undefined {
  let current: ts.Node = sourceFile;
  while (true) {
    if (current.kind === target.kind && current.pos === target.pos && current.end === target.end)
      return current;
    let next: ts.Node | undefined;
    // @code-fence-allow(getChildren): Ok, not searching for comments.
    for (const child of current.getChildren(sourceFile)) {
      if (child.pos <= target.pos && child.end >= target.end) {
        if (child.kind === target.kind && child.pos === target.pos && child.end === target.end)
          return child;
        if (child.pos < child.end || (target.pos === target.end && child.pos === target.pos))
          next = child;
      }
    }
    if (next == null || next === current)
      return undefined;
    current = next;
  }
}
