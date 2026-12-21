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
  #lastExternalModuleIndicatorOptions: ts.CompilerOptions | undefined;
  #lastExternalModuleIndicator: ((file: ts.SourceFile) => void) | undefined;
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
      useCaseSensitiveFileNames: () => transactionalFileSystem.getFileSystem().isCaseSensitive?.() ?? true,
    };
  }

  /**
   * Creates or updates a source file in the document registry.
   * @param fileName - File name to create or update.
   * @param compilationSettings - Compiler options to use.
   * @param scriptSnapshot - Script snapshot (text) of the file.
   * @param scriptKind - Script kind of the file.
   * @param sourceFileOptions - Optional source file options or script target.
   */
  createOrUpdateSourceFile(
    fileName: StandardizedFilePath,
    compilationSettings: ts.CompilerOptions,
    scriptSnapshot: ts.IScriptSnapshot,
    scriptKind: ts.ScriptKind | undefined,
    sourceFileOptions?: ts.CreateSourceFileOptions | ts.ScriptTarget,
  ) {
    const sourceFile = this.#sourceFileCacheByFilePath.get(fileName);
    const version = sourceFile == null
      ? DocumentRegistry.#initialVersion
      : this.#getNextSourceFileVersion(sourceFile);
    const impliedNodeFormat = this.#resolveImpliedNodeFormat(fileName, compilationSettings, compilationSettings, sourceFileOptions);
    return this.#updateSourceFile(fileName, compilationSettings, scriptSnapshot, version, scriptKind, sourceFileOptions, impliedNodeFormat);
  }

  /**
   * Gets the implied Node module format for a file path under the provided compilation settings.
   * @param fileName - Standardized file path to inspect.
   * @param compilationSettings - Compiler options to use.
   */
  getImpliedNodeFormat(fileName: StandardizedFilePath, compilationSettings: ts.CompilerOptions): ts.ResolutionMode {
    const fixedFormat = getFixedImpliedNodeFormatFromExtension(fileName);
    if (fixedFormat !== undefined)
      return fixedFormat;
    if (!usesNodeModuleResolution(compilationSettings) && !fileName.includes("/node_modules/"))
      return undefined;
    return ts.getImpliedNodeFormatForFile(fileName, undefined, this.#moduleResolutionHost, compilationSettings);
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
    const compilationSettings = getCompilationSettings(compilationSettingsOrHost);
    const impliedNodeFormat = this.#resolveImpliedNodeFormat(standardizedFilePath, compilationSettingsOrHost, compilationSettings, sourceFileOptions);
    let sourceFile = this.#sourceFileCacheByFilePath.get(standardizedFilePath);
    if (sourceFile == null || this.getSourceFileVersion(sourceFile) !== version || sourceFile.impliedNodeFormat !== impliedNodeFormat) {
      sourceFile = this.#updateSourceFile(
        standardizedFilePath,
        compilationSettings,
        scriptSnapshot,
        version,
        scriptKind,
        sourceFileOptions,
        impliedNodeFormat,
      );
    }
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
    compilationSettings: ts.CompilerOptions,
    scriptSnapshot: ts.IScriptSnapshot,
    version: string,
    scriptKind: ts.ScriptKind | undefined,
    sourceFileOptions: ts.CreateSourceFileOptions | ts.ScriptTarget | undefined,
    impliedNodeFormat: ts.ResolutionMode,
  ): ts.SourceFile {
    const createSourceFileOptions: ts.CreateSourceFileOptions = isCreateSourceFileOptions(sourceFileOptions)
      ? {
        ...sourceFileOptions,
        languageVersion: sourceFileOptions.languageVersion ?? compilationSettings.target ?? ts.ScriptTarget.Latest,
        impliedNodeFormat,
        setExternalModuleIndicator: sourceFileOptions.setExternalModuleIndicator ?? this.#getExternalModuleIndicator(compilationSettings),
      }
      : {
        languageVersion: sourceFileOptions ?? compilationSettings.target ?? ts.ScriptTarget.Latest,
        impliedNodeFormat,
        setExternalModuleIndicator: this.#getExternalModuleIndicator(compilationSettings),
      };
    const newSourceFile = createCompilerSourceFile(fileName, scriptSnapshot, createSourceFileOptions, version, true, scriptKind);
    this.#sourceFileCacheByFilePath.set(fileName, newSourceFile);
    return newSourceFile;
  }

  #getExternalModuleIndicator(compilationSettings: ts.CompilerOptions) {
    if (this.#lastExternalModuleIndicatorOptions !== compilationSettings) {
      this.#lastExternalModuleIndicatorOptions = compilationSettings;
      this.#lastExternalModuleIndicator = getSetExternalModuleIndicator(compilationSettings);
    }
    return this.#lastExternalModuleIndicator!;
  }

  #resolveImpliedNodeFormat(
    fileName: StandardizedFilePath,
    compilationSettingsOrHost: ts.CompilerOptions | ts.MinimalResolutionCacheHost,
    compilationSettings: ts.CompilerOptions,
    sourceFileOptions?: ts.CreateSourceFileOptions | ts.ScriptTarget,
  ): ts.ResolutionMode {
    if (isCreateSourceFileOptions(sourceFileOptions) && "impliedNodeFormat" in sourceFileOptions)
      return sourceFileOptions.impliedNodeFormat;

    const fixedFormat = getFixedImpliedNodeFormatFromExtension(fileName);
    if (fixedFormat !== undefined)
      return fixedFormat;

    // only Node16..NodeNext module resolution or files inside node_modules consult package.json
    if (!usesNodeModuleResolution(compilationSettings) && !fileName.includes("/node_modules/"))
      return undefined;

    if (isMinimalResolutionCacheHost(compilationSettingsOrHost)) {
      const packageJsonInfoCache = compilationSettingsOrHost.getCompilerHost?.()?.getModuleResolutionCache?.()?.getPackageJsonInfoCache();
      return ts.getImpliedNodeFormatForFile(fileName, packageJsonInfoCache, compilationSettingsOrHost, compilationSettings);
    }
    return ts.getImpliedNodeFormatForFile(fileName, undefined, this.#moduleResolutionHost, compilationSettings);
  }
}

function getFixedImpliedNodeFormatFromExtension(fileName: string): ts.ResolutionMode {
  if (fileName.length <= 4)
    return undefined;
  if (fileName.endsWith(".mts") || fileName.endsWith(".mjs"))
    return ts.ModuleKind.ESNext;
  if (fileName.endsWith(".cts") || fileName.endsWith(".cjs"))
    return ts.ModuleKind.CommonJS;
  return undefined;
}

function usesNodeModuleResolution(options: ts.CompilerOptions) {
  const moduleResolution = options.moduleResolution;
  if (moduleResolution !== undefined)
    return moduleResolution >= ts.ModuleResolutionKind.Node16 && moduleResolution <= ts.ModuleResolutionKind.NodeNext;
  const moduleKind = options.module;
  return moduleKind !== undefined && moduleKind >= ts.ModuleKind.Node16 && moduleKind <= ts.ModuleKind.NodeNext;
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

function isCreateSourceFileOptions(
  sourceFileOptions: ts.CreateSourceFileOptions | ts.ScriptTarget | undefined,
): sourceFileOptions is ts.CreateSourceFileOptions {
  return sourceFileOptions != null && typeof sourceFileOptions === "object";
}
