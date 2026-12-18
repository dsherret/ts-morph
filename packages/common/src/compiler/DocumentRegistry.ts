import { errors } from "../errors";
import { StandardizedFilePath, TransactionalFileSystem } from "../fileSystem";
import { getSetExternalModuleIndicator, ts } from "../typescript";
import { createCompilerSourceFile } from "./createCompilerSourceFile";

/**
 * An implementation of a ts.DocumentRegistry that uses a transactional file system.
 */
export class DocumentRegistry implements ts.DocumentRegistry {
  readonly #sourceFileCacheByFilePath = new Map<StandardizedFilePath, ts.SourceFile>();
  readonly #transactionalFileSystem: TransactionalFileSystem;
  readonly #moduleResolutionHost: ts.ModuleResolutionHost;
  static readonly #initialVersion = "0";

  /**
   * Constructor.
   * @param transactionalFileSystem - The transaction file system to use.
   */
  constructor(transactionalFileSystem: TransactionalFileSystem) {
    this.#transactionalFileSystem = transactionalFileSystem;
    this.#moduleResolutionHost = {
      // omit directoryExists so purely in-memory package.json entries are still found
      fileExists: path => {
        const standardizedPath = transactionalFileSystem.getStandardizedAbsolutePath(path);
        return this.#sourceFileCacheByFilePath.has(standardizedPath) || transactionalFileSystem.fileExistsSync(standardizedPath);
      },
      readFile: path => {
        const standardizedPath = transactionalFileSystem.getStandardizedAbsolutePath(path);
        const sourceFile = this.#sourceFileCacheByFilePath.get(standardizedPath);
        if (sourceFile != null)
          return sourceFile.text;
        return transactionalFileSystem.readFileIfExistsSync(standardizedPath, undefined);
      },
      getCurrentDirectory: () => transactionalFileSystem.getCurrentDirectory(),
      realpath: path => transactionalFileSystem.realpathSync(transactionalFileSystem.getStandardizedAbsolutePath(path)),
      useCaseSensitiveFileNames: () => transactionalFileSystem.getFileSystem().isCaseSensitive(),
    };
  }

  /**
   * Creates or updates a source file in the document registry.
   * @param fileName - File name to create or update.
   * @param compilationSettings - Compiler options to use.
   * @param scriptSnapshot - Script snapshot (text) of the file.
   * @param scriptKind - Script kind of the file.
   */
  createOrUpdateSourceFile(
    fileName: StandardizedFilePath,
    compilationSettings: ts.CompilerOptions,
    scriptSnapshot: ts.IScriptSnapshot,
    scriptKind: ts.ScriptKind | undefined,
  ) {
    let sourceFile = this.#sourceFileCacheByFilePath.get(fileName);
    if (sourceFile == null)
      sourceFile = this.#updateSourceFile(fileName, compilationSettings, scriptSnapshot, DocumentRegistry.#initialVersion, scriptKind);
    else
      sourceFile = this.#updateSourceFile(fileName, compilationSettings, scriptSnapshot, this.#getNextSourceFileVersion(sourceFile), scriptKind);
    return sourceFile;
  }

  /**
   * Removes the source file from the document registry.
   * @param fileName - File name to remove.
   */
  removeSourceFile(fileName: StandardizedFilePath) {
    this.#sourceFileCacheByFilePath.delete(fileName);
  }

  /**
   * Clears all source files from the document registry.
   */
  clear() {
    this.#sourceFileCacheByFilePath.clear();
  }

  /** @inheritdoc */
  acquireDocument(
    fileName: string,
    compilationSettingsOrHost: ts.CompilerOptions | ts.MinimalResolutionCacheHost,
    scriptSnapshot: ts.IScriptSnapshot,
    version: string,
    scriptKind?: ts.ScriptKind,
    sourceFileOptions?: ts.CreateSourceFileOptions | ts.ScriptTarget,
  ): ts.SourceFile {
    const standardizedFilePath = this.#transactionalFileSystem.getStandardizedAbsolutePath(fileName);
    let sourceFile = this.#sourceFileCacheByFilePath.get(standardizedFilePath);
    if (sourceFile == null || this.getSourceFileVersion(sourceFile) !== version)
      sourceFile = this.#updateSourceFile(standardizedFilePath, compilationSettingsOrHost, scriptSnapshot, version, scriptKind, sourceFileOptions);
    return sourceFile;
  }

  /** @inheritdoc */
  acquireDocumentWithKey(
    fileName: string,
    path: ts.Path,
    compilationSettingsOrHost: ts.CompilerOptions | ts.MinimalResolutionCacheHost,
    key: ts.DocumentRegistryBucketKey,
    scriptSnapshot: ts.IScriptSnapshot,
    version: string,
    scriptKind?: ts.ScriptKind,
    sourceFileOptions?: ts.CreateSourceFileOptions | ts.ScriptTarget,
  ): ts.SourceFile {
    // ignore the key because we only ever keep track of one key
    return this.acquireDocument(fileName, compilationSettingsOrHost, scriptSnapshot, version, scriptKind, sourceFileOptions);
  }

  /** @inheritdoc */
  updateDocument(
    fileName: string,
    compilationSettingsOrHost: ts.CompilerOptions | ts.MinimalResolutionCacheHost,
    scriptSnapshot: ts.IScriptSnapshot,
    version: string,
    scriptKind?: ts.ScriptKind,
    sourceFileOptions?: ts.CreateSourceFileOptions | ts.ScriptTarget,
  ): ts.SourceFile {
    // the compiler will call this even when it doesn't need to update for some reason
    return this.acquireDocument(fileName, compilationSettingsOrHost, scriptSnapshot, version, scriptKind, sourceFileOptions);
  }

  /** @inheritdoc */
  updateDocumentWithKey(
    fileName: string,
    path: ts.Path,
    compilationSettingsOrHost: ts.CompilerOptions | ts.MinimalResolutionCacheHost,
    key: ts.DocumentRegistryBucketKey,
    scriptSnapshot: ts.IScriptSnapshot,
    version: string,
    scriptKind?: ts.ScriptKind,
    sourceFileOptions?: ts.CreateSourceFileOptions | ts.ScriptTarget,
  ): ts.SourceFile {
    // ignore the key because we only ever keep track of one key
    return this.updateDocument(fileName, compilationSettingsOrHost, scriptSnapshot, version, scriptKind, sourceFileOptions);
  }

  /** @inheritdoc */
  getKeyForCompilationSettings(settings: ts.CompilerOptions): ts.DocumentRegistryBucketKey {
    return "defaultKey" as ts.DocumentRegistryBucketKey;
  }

  /** @inheritdoc */
  releaseDocument(fileName: string, compilationSettings: ts.CompilerOptions) {
  }

  /** @inheritdoc */
  releaseDocumentWithKey(path: ts.Path, key: ts.DocumentRegistryBucketKey) {
  }

  /** @inheritdoc */
  reportStats(): string {
    throw new errors.NotImplementedError();
  }

  /** @inheritdoc */
  getSourceFileVersion(sourceFile: ts.SourceFile): string {
    return (sourceFile as any).version || "0";
  }

  #getNextSourceFileVersion(sourceFile: ts.SourceFile) {
    const currentVersion = parseInt(this.getSourceFileVersion(sourceFile), 10) || 0;
    return (currentVersion + 1).toString();
  }

  #updateSourceFile(
    fileName: StandardizedFilePath,
    compilationSettingsOrHost: ts.CompilerOptions | ts.MinimalResolutionCacheHost,
    scriptSnapshot: ts.IScriptSnapshot,
    version: string,
    scriptKind: ts.ScriptKind | undefined,
    sourceFileOptions?: ts.CreateSourceFileOptions | ts.ScriptTarget,
  ): ts.SourceFile {
    const compilationSettings = getCompilationSettings(compilationSettingsOrHost);
    const createSourceFileOptions: ts.CreateSourceFileOptions = typeof sourceFileOptions === "object"
      ? {
        ...sourceFileOptions,
        languageVersion: sourceFileOptions.languageVersion ?? compilationSettings.target ?? ts.ScriptTarget.Latest,
        impliedNodeFormat: "impliedNodeFormat" in sourceFileOptions
          ? sourceFileOptions.impliedNodeFormat
          : this.#getImpliedNodeFormat(fileName, compilationSettingsOrHost, compilationSettings),
        setExternalModuleIndicator: sourceFileOptions.setExternalModuleIndicator ?? getSetExternalModuleIndicator(compilationSettings),
      }
      : {
        languageVersion: sourceFileOptions ?? compilationSettings.target ?? ts.ScriptTarget.Latest,
        impliedNodeFormat: this.#getImpliedNodeFormat(fileName, compilationSettingsOrHost, compilationSettings),
        setExternalModuleIndicator: getSetExternalModuleIndicator(compilationSettings),
      };
    const newSourceFile = createCompilerSourceFile(fileName, scriptSnapshot, createSourceFileOptions, version, true, scriptKind);
    this.#sourceFileCacheByFilePath.set(fileName, newSourceFile);
    return newSourceFile;
  }

  #getImpliedNodeFormat(
    fileName: StandardizedFilePath,
    compilationSettingsOrHost: ts.CompilerOptions | ts.MinimalResolutionCacheHost,
    compilationSettings: ts.CompilerOptions,
  ): ts.ResolutionMode {
    if (isMinimalResolutionCacheHost(compilationSettingsOrHost)) {
      const packageJsonInfoCache = compilationSettingsOrHost.getCompilerHost?.()?.getModuleResolutionCache?.()?.getPackageJsonInfoCache();
      return ts.getImpliedNodeFormatForFile(fileName, packageJsonInfoCache, compilationSettingsOrHost, compilationSettings);
    }
    return ts.getImpliedNodeFormatForFile(fileName, undefined, this.#moduleResolutionHost, compilationSettings);
  }
}

function getCompilationSettings(compilationSettingsOrHost: ts.CompilerOptions | ts.MinimalResolutionCacheHost): ts.CompilerOptions {
  if (isMinimalResolutionCacheHost(compilationSettingsOrHost))
    return compilationSettingsOrHost.getCompilationSettings();
  return compilationSettingsOrHost;
}

function isMinimalResolutionCacheHost(
  compilationSettingsOrHost: ts.CompilerOptions | ts.MinimalResolutionCacheHost,
): compilationSettingsOrHost is ts.MinimalResolutionCacheHost {
  return typeof (compilationSettingsOrHost as ts.MinimalResolutionCacheHost).getCompilationSettings === "function";
}
