import {
  CompilerOptionsContainer,
  DocumentRegistry,
  errors,
  EventContainer,
  FileUtils,
  ScriptKind,
  StandardizedFilePath,
  StringUtils,
  SyntaxKind,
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
  SymbolDisplayPart,
  Type,
  TypeParameter,
  TypePredicate,
} from "../compiler";
import { CommentNodeParser, ExtendedParser } from "../compiler/ast/utils";
import { Directory } from "../fileSystem";
import { ForgetChangedNodeHandler, replaceSourceFileForCacheUpdate } from "../manipulation";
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
  #diagnosticMessageChainCache: WeakMap<ts.DiagnosticMessageChain, DiagnosticMessageChain> | undefined;
  #indexInfoCache: WeakMap<ts.IndexInfo, IndexInfo> | undefined;
  #jsDocTagInfoCache: WeakMap<ts.JSDocTagInfo, JSDocTagInfo> | undefined;
  #signatureCache: WeakMap<ts.Signature, Signature> | undefined;
  #symbolCache: WeakMap<ts.Symbol, Symbol> | undefined;
  #symbolDisplayPartCache: WeakMap<ts.SymbolDisplayPart, SymbolDisplayPart> | undefined;
  #referencedSymbolEntryCache: WeakMap<ts.ReferencedSymbolEntry, ReferencedSymbolEntry> | undefined;
  #referencedSymbolCache: WeakMap<ts.ReferencedSymbol, ReferencedSymbol> | undefined;
  #referencedSymbolDefinitionInfoCache: WeakMap<ts.ReferencedSymbolDefinitionInfo, ReferencedSymbolDefinitionInfo> | undefined;
  #typeCache: WeakMap<ts.Type, Type> | undefined;
  #typeParameterCache: WeakMap<ts.TypeParameter, TypeParameter> | undefined;
  #typePredicateCache: WeakMap<ts.TypePredicate, TypePredicate> | undefined;
  readonly #nodeCache = new ForgetfulNodeCache();
  readonly #kindToWrapperArray: readonly NodeConstructor[];
  readonly #directoryCache: DirectoryCache;
  readonly #sourceFileAddedEventContainer = new EventContainer<SourceFile>();
  readonly #sourceFileRemovedEventContainer = new EventContainer<SourceFile>();
  readonly #sourceFileMovedEventContainer = new EventContainer<SourceFile>();
  readonly #onCompilerOptionsModified: () => void;
  #cachedCompilerOptions: ts.CompilerOptions;
  #rememberNodesFunc: ((...nodes: Node[]) => void) | undefined;
  #isReplacingForMetadataUpdate = false;

  readonly documentRegistry: DocumentRegistry;

  /**
   * Initializes a new instance of CompilerFactory.
   * @param context - Project context.
   */
  constructor(context: ProjectContext) {
    this.documentRegistry = new DocumentRegistry(context.fileSystemWrapper);
    this.#directoryCache = new DirectoryCache(context);
    this.#kindToWrapperArray = getKindToWrapperArray();
    this.#cachedCompilerOptions = context.compilerOptions.get();

    // prevent memory leaks when the document registry key changes by just resetting it
    this.#onCompilerOptionsModified = () => {
      this.#cachedCompilerOptions = context.compilerOptions.get();
      // repopulate the cache
      const currentSourceFiles = Array.from(this.#sourceFileCacheByFilePath.values()); // store this to prevent modifying while iterating
      for (const sourceFile of currentSourceFiles) {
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
  addOrGetSourceFileFromFilePath(
    filePath: StandardizedFilePath,
    options: { markInProject: boolean; scriptKind: ScriptKind | undefined; sourceFileOptions?: ts.CreateSourceFileOptions | ts.ScriptTarget },
  ):
    | SourceFile
    | undefined
  {
    filePath = this.#context.fileSystemWrapper.getStandardizedAbsolutePath(filePath);
    const impliedNodeFormatOption = getImpliedNodeFormatOption(options.sourceFileOptions, this.#context.compilerOptions);
    let sourceFile = this.#sourceFileCacheByFilePath.get(filePath);
    if (sourceFile == null) {
      const fileText = this.#context.fileSystemWrapper.readFileIfExistsSync(filePath, this.#context.getEncoding());
      if (fileText != null) {
        this.#context.logger.log(`Loaded file: ${filePath}`);
        sourceFile = this.#createSourceFileFromTextInternal(filePath, fileText, {
          markInProject: options.markInProject,
          scriptKind: options.scriptKind,
          sourceFileOptions: impliedNodeFormatOption,
          queueMkdir: false,
        });
        sourceFile._setIsSaved(true); // source files loaded from the disk are saved to start with
      }
    } else if (impliedNodeFormatOption != null && sourceFile.compilerNode.impliedNodeFormat !== impliedNodeFormatOption.impliedNodeFormat) {
      this.#refreshSourceFileImpliedNodeFormat(sourceFile, impliedNodeFormatOption.impliedNodeFormat, { resetProgram: false });
    }

    if (sourceFile != null && options.markInProject)
      sourceFile._markAsInProject();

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

  #createSourceFileFromTextInternal(
    filePath: StandardizedFilePath,
    text: string,
    options: {
      markInProject: boolean;
      scriptKind: ScriptKind | undefined;
      sourceFileOptions?: ts.CreateSourceFileOptions | ts.ScriptTarget;
      queueMkdir: boolean;
    },
  ): SourceFile {
    const hasBom = StringUtils.hasBom(text);
    if (hasBom)
      text = StringUtils.stripBom(text);
    const sourceFile = this.getSourceFile(this.createCompilerSourceFileFromText(filePath, text, options.scriptKind, options.sourceFileOptions), options);
    if (hasBom)
      sourceFile._hasBom = true;
    return sourceFile;
  }

  createCompilerSourceFileFromText(
    filePath: StandardizedFilePath,
    text: string,
    scriptKind: ScriptKind | undefined,
    sourceFileOptions?: ts.CreateSourceFileOptions | ts.ScriptTarget,
  ): ts.SourceFile {
    return this.documentRegistry.createOrUpdateSourceFile(
      filePath,
      this.#cachedCompilerOptions,
      ts.ScriptSnapshot.fromString(text),
      scriptKind,
      sourceFileOptions,
    );
  }

  /**
   * Gets a wrapped source file from a compiler source file.
   * @param sourceFile - Compiler source file.
   */
  getSourceFile(compilerSourceFile: ts.SourceFile, options: { markInProject: boolean; queueMkdir?: boolean }): SourceFile {
    let wasAdded = false;
    // check the file path cache first in case this source file object is for an old manipulation (see issue 1164)
    let sourceFile = this.#sourceFileCacheByFilePath.get(compilerSourceFile.fileName as StandardizedFilePath)
      ?? this.#nodeCache.get(compilerSourceFile) as SourceFile | undefined;
    if (sourceFile == null) {
      sourceFile = new SourceFile(this.#context, compilerSourceFile);

      if (!options.markInProject)
        this.#context.inProjectCoordinator.setSourceFileNotInProject(sourceFile);

      this.#addSourceFileToCache(sourceFile, options.queueMkdir === true);
      this.#nodeCache.setAndTrack(compilerSourceFile, sourceFile);
      wasAdded = true;
    }

    if (options.markInProject)
      sourceFile._markAsInProject();

    if (wasAdded)
      this.#sourceFileAddedEventContainer.fire(sourceFile);

    return sourceFile;
  }

  #addSourceFileToCache(sourceFile: SourceFile, queueMkdir: boolean) {
    const filePath = sourceFile.getFilePath();
    this.#sourceFileCacheByFilePath.set(filePath, sourceFile);
    this.#context.fileSystemWrapper.removeFileDelete(filePath);
    this.#directoryCache.addSourceFile(sourceFile, queueMkdir);
    this.refreshImpliedNodeFormatsIfPackageJson(filePath);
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
   * Gets a warpped symbol display part form a compiler symbol display part.
   * @param compilerObject - Compiler symbol display part.
   */
  getSymbolDisplayPart(compilerObject: ts.SymbolDisplayPart) {
    let item = this.#symbolDisplayPartCache?.get(compilerObject);
    if (item == null) {
      item = new SymbolDisplayPart(compilerObject);
      (this.#symbolDisplayPartCache ??= new WeakMap()).set(compilerObject, item);
    }
    return item;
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
      item = diagnostic.start != null && !this.#isUnaddedTsConfigSourceFile(diagnostic.file)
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
  getDiagnosticMessageChain(compilerObject: ts.DiagnosticMessageChain): DiagnosticMessageChain {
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
      this.#removeCompilerNodeFromCache(nodeToReplace, { isMove: true });
      // register newNode in #nodeCache before firing onModified so re-entrant edits can replaceKey(newNode, ...)
      this.#nodeCache.set(newNode, sourceFile);
      sourceFile._replaceCompilerNodeFromFactory(newNode as ts.SourceFile);
      this.#addSourceFileToCache(sourceFile, true);
      this.#sourceFileMovedEventContainer.fire(sourceFile);
    } else {
      this.#nodeCache.replaceKey(nodeToReplace, newNode);
      if (node != null) {
        if (this.#isReplacingForMetadataUpdate && nodeToReplace.kind === SyntaxKind.SourceFile)
          (node as SourceFile)._replaceCompilerNodeForMetadataUpdateFromFactory(newNode as ts.SourceFile);
        else
          node._replaceCompilerNodeFromFactory(newNode);
      }
      if (!this.#isReplacingForMetadataUpdate && nodeToReplace.kind === SyntaxKind.SourceFile)
        this.refreshImpliedNodeFormatsIfPackageJson((newNode as ts.SourceFile).fileName as StandardizedFilePath);
    }
  }

  /**
   * Removes a node from the cache.
   * @param node - Node to remove.
   */
  removeNodeFromCache(node: Node) {
    this.#removeCompilerNodeFromCache(node.compilerNode);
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
   */
  #removeCompilerNodeFromCache(compilerNode: ts.Node, options?: { isMove?: boolean }) {
    this.#nodeCache.removeByKey(compilerNode);

    if (compilerNode.kind === SyntaxKind.SourceFile) {
      const sourceFile = compilerNode as ts.SourceFile;
      const standardizedFilePath = this.#context.fileSystemWrapper.getStandardizedAbsolutePath(sourceFile.fileName);
      this.#directoryCache.removeSourceFile(standardizedFilePath);
      const wrappedSourceFile = this.#sourceFileCacheByFilePath.get(standardizedFilePath);
      this.#sourceFileCacheByFilePath.delete(standardizedFilePath);
      this.documentRegistry.removeSourceFile(standardizedFilePath);
      this.refreshImpliedNodeFormatsIfPackageJson(standardizedFilePath);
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
   * Refreshes cached source files under a package.json directory when their impliedNodeFormat changes.
   */
  refreshImpliedNodeFormatsIfPackageJson(filePath: StandardizedFilePath) {
    const isCaseSensitive = this.#context.fileSystemWrapper.getFileSystem().isCaseSensitive?.() ?? true;
    if (!isPackageJsonFilePath(filePath, isCaseSensitive))
      return;

    const dirPath = FileUtils.getDirPath(filePath);
    const compilerOptions = this.#cachedCompilerOptions;
    for (const [sfPath, sourceFile] of Array.from(this.#sourceFileCacheByFilePath.entries())) {
      if (sfPath === filePath || !FileUtils.pathStartsWith(sfPath, dirPath))
        continue;
      const impliedNodeFormat = this.documentRegistry.getImpliedNodeFormat(sfPath, compilerOptions);
      if (sourceFile.compilerNode.impliedNodeFormat !== impliedNodeFormat)
        this.#refreshSourceFileImpliedNodeFormat(sourceFile, impliedNodeFormat, { resetProgram: true });
    }
  }

  /**
   * Disposes all cached nodes, source files, directories, and event listeners.
   */
  dispose() {
    this.#context.compilerOptions.onModified(this.#onCompilerOptionsModified, false);
    this.#sourceFileAddedEventContainer.clear();
    this.#sourceFileRemovedEventContainer.clear();
    this.#sourceFileMovedEventContainer.clear();
    for (const node of this.#nodeCache.getValues())
      node._dispose();
    this.#nodeCache.clear();
    this.#sourceFileCacheByFilePath.clear();
    this.#directoryCache.clear();
    this.documentRegistry.clear();
  }

  #refreshSourceFileImpliedNodeFormat(sourceFile: SourceFile, impliedNodeFormat: ts.ResolutionMode, options: { resetProgram: boolean }) {
    const replacementSourceFile = this.createCompilerSourceFileFromText(
      sourceFile.getFilePath(),
      sourceFile.getFullText(),
      sourceFile.getScriptKind(),
      {
        languageVersion: sourceFile.compilerNode.languageVersion,
        impliedNodeFormat,
      },
    );
    const previousReplacing = this.#isReplacingForMetadataUpdate;
    this.#isReplacingForMetadataUpdate = true;
    try {
      new ForgetChangedNodeHandler(this).handleNode(sourceFile, replacementSourceFile, replacementSourceFile);
    } finally {
      this.#isReplacingForMetadataUpdate = previousReplacing;
    }

    if (options.resetProgram)
      this.#context.lazyReferenceCoordinator.addDirtySourceFile(sourceFile);

    if (this.#context.hasLanguageService()) {
      if (options.resetProgram)
        this.#context.resetProgram();
      else
        this.#context.languageService._incrementProjectVersion();
    }
  }

  #getValidatedNodeFromCompilerNode<NodeType extends ts.Node>(
    compilerNode: NodeType | undefined,
    throwOnInvalid: boolean,
  ): CompilerNodeToWrappedType<NodeType> | undefined {
    if (compilerNode == null) {
      if (throwOnInvalid)
        throw new errors.InvalidOperationError("The provided compiler node cannot be null or undefined.");
      return undefined;
    }

    const cachedNode = this.#nodeCache.get(compilerNode);
    if (cachedNode != null)
      return cachedNode as CompilerNodeToWrappedType<NodeType>;

    if (compilerNode.kind === SyntaxKind.SourceFile) {
      if (throwOnInvalid)
        throw new errors.InvalidOperationError("The provided compiler node does not belong to a source file in this project or is out of date.");
      return undefined;
    }

    if ((compilerNode.flags & ts.NodeFlags.Synthesized) !== 0 || !(compilerNode.pos >= 0) || !(compilerNode.end >= compilerNode.pos)) {
      if (throwOnInvalid)
        throw new errors.InvalidOperationError("Cannot get a wrapped node from a synthesized or invalid compiler node.");
      return undefined;
    }

    let current: ts.Node | undefined = compilerNode.parent;
    let wrappedSourceFile: SourceFile | undefined;
    while (current != null) {
      const cachedAncestor = this.#nodeCache.get(current);
      if (cachedAncestor != null) {
        wrappedSourceFile = cachedAncestor._sourceFile;
        break;
      }
      current = current.parent;
    }

    if (wrappedSourceFile == null) {
      if (throwOnInvalid)
        throw new errors.InvalidOperationError("The provided compiler node does not belong to a source file in this project or is out of date.");
      return undefined;
    }

    // track parent tokens in ExtendedParser so wrapped tokens, syntax lists, and JSDoc nodes stay synced across manipulations and forget()
    const tokenHost = getTokenTrackingHost(compilerNode);
    if (tokenHost != null && !ExtendedParser.hasParsedTokens(tokenHost))
      ExtendedParser.getCompilerChildren(tokenHost, wrappedSourceFile.compilerNode);

    return this.getNodeFromCompilerNode(compilerNode, wrappedSourceFile);
  }

  #isUnaddedTsConfigSourceFile(file: ts.SourceFile | undefined) {
    return file != null
      && "configFileSpecs" in file
      && !this.containsSourceFileAtPath(file.fileName as StandardizedFilePath);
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

function isPromise<TValue>(value: unknown): value is Promise<TValue> {
  return value != null && typeof (value as any).then === "function";
}

function getImpliedNodeFormatOption(
  sourceFileOptions: ts.CreateSourceFileOptions | ts.ScriptTarget | undefined,
  compilerOptionsContainer: CompilerOptionsContainer,
): ts.CreateSourceFileOptions | undefined {
  if (sourceFileOptions != null && typeof sourceFileOptions === "object" && "impliedNodeFormat" in sourceFileOptions) {
    return {
      languageVersion: compilerOptionsContainer.get().target ?? ts.ScriptTarget.Latest,
      impliedNodeFormat: sourceFileOptions.impliedNodeFormat,
    };
  }
  return undefined;
}

function isPackageJsonFilePath(filePath: StandardizedFilePath, isCaseSensitive: boolean) {
  const len = filePath.length;
  if (len < 12)
    return false;
  const lastChar = filePath.charCodeAt(len - 1);
  if (lastChar !== 110 && lastChar !== 78) // 'n' or 'N'
    return false;
  const baseName = FileUtils.getBaseName(filePath);
  return isCaseSensitive ? baseName === "package.json" : baseName.toLowerCase() === "package.json";
}
