import { errors } from "../errors";
import { FileUtils, StandardizedFilePath, TransactionalFileSystem } from "../fileSystem";
import { getLibFiles, getLibFolderPath, libFolderInMemoryPath } from "../getLibFiles";
import { CompilerOptionsContainer } from "../options";
import { getSettingsVersion } from "../options/settingsVersion";
import { runtime } from "../runtimes";
import { readDirectory } from "../tsconfig/readDirectory";
import { ScriptTarget, ts } from "../typescript";
import { nameof } from "../utils";
import { getHostDirectories } from "./getHostDirectories";
import { getNormalizedCompilerOptions } from "./getNormalizedCompilerOptions";
import { ResolutionHost } from "./ResolutionHost";
import { TsSourceFileContainer } from "./TsSourceFileContainer";

/**
 * Options for creating the hosts.
 */
export interface CreateHostsOptions {
  /** The transactional file system to use. */
  transactionalFileSystem: TransactionalFileSystem;
  /** Container of source files to use. */
  sourceFileContainer: TsSourceFileContainer;
  /** Compiler options container to use. */
  compilerOptions: CompilerOptionsContainer;
  /** Newline kind to use. */
  getNewLine: () => "\r\n" | "\n";
  /** The resolution host used for resolving modules and type reference directives. */
  resolutionHost: ResolutionHost;
  /** Provides the current project version to be used to tell if source files have
   * changed. Provide this for a performance improvement. */
  getProjectVersion?: () => string;
  /** Provides project references for the language service. */
  getProjectReferences?: () => ReadonlyArray<ts.ProjectReference> | undefined;
  isKnownTypesPackageName?: ts.LanguageServiceHost["isKnownTypesPackageName"];
  /**
   * Set this to true to not load the typescript lib files.
   * @default false
   */
  skipLoadingLibFiles?: boolean;
  /**
   * Specify this to use a custom folder to load the lib files from.
   * @remarks skipLoadingLibFiles cannot be explicitly false if this is set.
   */
  libFolderPath?: string;
}

/**
 * Creates a language service host and compiler host.
 * @param options - Options for creating the hosts.
 */
export function createHosts(options: CreateHostsOptions) {
  const {
    transactionalFileSystem,
    sourceFileContainer,
    compilerOptions,
    getNewLine,
    resolutionHost,
    getProjectVersion,
    getProjectReferences,
    isKnownTypesPackageName,
  } = options;
  let version = 0;
  const snapshotCache = new WeakMap<ts.SourceFile, DiffingScriptSnapshot>();
  const libFolderPath = transactionalFileSystem.getStandardizedAbsolutePath(getLibFolderPath(options));
  const isFileSystemCaseSensitive = transactionalFileSystem.getFileSystem().isCaseSensitive?.() ?? true;

  const fileExistsSync = (path: StandardizedFilePath) =>
    sourceFileContainer.containsSourceFileAtPath(path)
    || transactionalFileSystem.fileExistsSync(path);
  const directoryExistsSync = (dirName: string) => {
    const dirPath = transactionalFileSystem.getStandardizedAbsolutePath(dirName);
    return sourceFileContainer.containsDirectoryAtPath(dirPath)
      || transactionalFileSystem.directoryExistsSync(dirPath);
  };
  const readFileSync = (path: string, encoding?: string) => {
    const standardizedPath = transactionalFileSystem.getStandardizedAbsolutePath(path);
    if (sourceFileContainer.containsSourceFileAtPath(standardizedPath))
      return sourceFileContainer.getSourceFileFromCacheFromFilePath(standardizedPath)!.getFullText();
    try {
      return transactionalFileSystem.readFileIfExistsSync(standardizedPath, encoding);
    } catch (err) {
      if (FileUtils.isNotExistsError(err))
        return undefined;
      throw err;
    }
  };
  const readDirectorySync = (
    rootDir: string,
    extensions?: ReadonlyArray<string>,
    excludes?: ReadonlyArray<string>,
    includes?: ReadonlyArray<string>,
    depth?: number,
  ) => readDirectory(transactionalFileSystem, isFileSystemCaseSensitive, rootDir, extensions, excludes, includes, depth).files;
  const realpathSync = (path: string) => transactionalFileSystem.realpathSync(transactionalFileSystem.getStandardizedAbsolutePath(path));

  const parseConfigHost: ts.ParseConfigHost = {
    useCaseSensitiveFileNames: isFileSystemCaseSensitive,
    readDirectory: readDirectorySync,
    fileExists: filePath => fileExistsSync(transactionalFileSystem.getStandardizedAbsolutePath(filePath)),
    readFile: path => readFileSync(path, compilerOptions.getEncoding()),
    directoryExists: directoryExistsSync,
    getCurrentDirectory: () => transactionalFileSystem.getCurrentDirectory(),
    realpath: realpathSync,
  };

  // keep separate caches per host because TypeScript mutates sourceFile.path using each host's canonicalizer:
  // languageServiceHost uses case-sensitive identity paths while compilerHost folds casing via transactionalFileSystem
  const getLanguageServiceParsedCommandLine = createParsedCommandLineGetter(
    fileName => FileUtils.getStandardizedAbsolutePath(transactionalFileSystem.getFileSystem(), fileName),
  );
  const getCompilerHostParsedCommandLine = createParsedCommandLineGetter(
    fileName => transactionalFileSystem.getStandardizedAbsolutePath(fileName),
  );

  const languageServiceHost: ts.LanguageServiceHost = {
    getCompilationSettings: () => {
      const settings = getNormalizedCompilerOptions(compilerOptions.get(), transactionalFileSystem);
      const projectReferences = getProjectReferences?.();
      if (
        projectReferences != null
        && projectReferences.length > 0
        && typeof settings.configFilePath === "string"
        && settings.configFile == null
      ) {
        attachConfigFile(settings, getLanguageServiceParsedCommandLine);
      }
      return settings;
    },
    getNewLine,
    getProjectVersion,
    getProjectReferences,
    getScriptFileNames: () => Array.from(sourceFileContainer.getSourceFilePaths()),
    getScriptVersion: fileName => {
      const filePath = transactionalFileSystem.getStandardizedAbsolutePath(fileName);
      const sourceFile = sourceFileContainer.getSourceFileFromCacheFromFilePath(filePath);
      if (sourceFile == null)
        return (version++).toString();
      return sourceFileContainer.getSourceFileVersion(sourceFile);
    },
    getScriptSnapshot: fileName => {
      const filePath = transactionalFileSystem.getStandardizedAbsolutePath(fileName);
      const sourceFile = sourceFileContainer.addOrGetSourceFileFromFilePathSync(filePath, NO_MARK_IN_PROJECT_OPTIONS);
      if (sourceFile == null)
        return undefined;
      let snapshot = snapshotCache.get(sourceFile);
      if (snapshot == null || snapshot.filePath !== filePath) {
        snapshot = new DiffingScriptSnapshot(filePath, sourceFile.getFullText());
        snapshotCache.set(sourceFile, snapshot);
      }
      return snapshot;
    },
    getCurrentDirectory: () => transactionalFileSystem.getCurrentDirectory(),
    getDefaultLibFileName: options => {
      return libFolderPath + "/" + ts.getDefaultLibFileName(options);
    },
    isKnownTypesPackageName,
    useCaseSensitiveFileNames: () => true,
    readFile: readFileSync,
    fileExists: filePath => {
      const standardizedFilePath = transactionalFileSystem.getStandardizedAbsolutePath(filePath);
      return fileExistsSync(standardizedFilePath);
    },
    directoryExists: directoryExistsSync,
    readDirectory: readDirectorySync,
    getParsedCommandLine: getLanguageServiceParsedCommandLine,
    resolveModuleNames: resolutionHost.resolveModuleNames,
    resolveTypeReferenceDirectives: resolutionHost.resolveTypeReferenceDirectives,
    getResolvedModuleWithFailedLookupLocationsFromCache: resolutionHost.getResolvedModuleWithFailedLookupLocationsFromCache,
    realpath: realpathSync,
  };

  const compilerHost: ts.CompilerHost = {
    getSourceFile: (fileName: string, languageVersion: ScriptTarget | ts.CreateSourceFileOptions, onError?: (message: string) => void) => {
      const filePath = transactionalFileSystem.getStandardizedAbsolutePath(fileName);
      return sourceFileContainer.addOrGetSourceFileFromFilePathSync(filePath, {
        markInProject: false,
        scriptKind: undefined,
        sourceFileOptions: languageVersion,
      });
    },
    // getSourceFileByPath: (...) => {}, // not providing these will force it to use the file name as the file path
    // getDefaultLibLocation: (...) => {},
    getDefaultLibFileName: languageServiceHost.getDefaultLibFileName,
    writeFile: (fileName, data, writeByteOrderMark, onError, sourceFiles) => {
      const filePath = transactionalFileSystem.getStandardizedAbsolutePath(fileName);
      transactionalFileSystem.writeFileSync(filePath, writeByteOrderMark ? "\uFEFF" + data : data);
    },
    getCurrentDirectory: () => languageServiceHost.getCurrentDirectory(),
    getDirectories: (path: string) => getHostDirectories(transactionalFileSystem, sourceFileContainer, path),
    fileExists: languageServiceHost.fileExists!,
    readFile: languageServiceHost.readFile!,
    readDirectory: readDirectorySync,
    getParsedCommandLine: getCompilerHostParsedCommandLine,
    getCanonicalFileName: (fileName: string) => transactionalFileSystem.getStandardizedAbsolutePath(fileName),
    useCaseSensitiveFileNames: languageServiceHost.useCaseSensitiveFileNames!,
    getNewLine: languageServiceHost.getNewLine!,
    getEnvironmentVariable: (name: string) => runtime.getEnvVar(name),
    directoryExists: dirName => languageServiceHost.directoryExists!(dirName),
    resolveModuleNames: resolutionHost.resolveModuleNames,
    resolveTypeReferenceDirectives: resolutionHost.resolveTypeReferenceDirectives,
    realpath: languageServiceHost.realpath!,
  };

  return { languageServiceHost, compilerHost };

  function createParsedCommandLineGetter(getCacheKey: (fileName: string) => StandardizedFilePath) {
    const cache = new Map<StandardizedFilePath, CachedConfigSourceFile>();
    let lastOptionsVersion = getSettingsVersion(compilerOptions);

    return (fileName: string): ts.ParsedCommandLine | undefined => {
      const currentOptionsVersion = getSettingsVersion(compilerOptions);
      if (currentOptionsVersion !== lastOptionsVersion) {
        cache.clear();
        lastOptionsVersion = currentOptionsVersion;
      }

      const cacheKey = getCacheKey(fileName);
      const standardizedFilePath = transactionalFileSystem.getStandardizedAbsolutePath(fileName);
      const encoding = compilerOptions.getEncoding();
      const fileText = readFileSync(standardizedFilePath, encoding);
      if (fileText == null) {
        cache.delete(cacheKey);
        return undefined;
      }

      const checkedExistence = new Map<StandardizedFilePath, boolean>();
      const readFiles = new Map<StandardizedFilePath, string | undefined>();
      let cached = cache.get(cacheKey);
      if (cached == null || cached.text !== fileText || !areConfigDependenciesUpToDate(cached, encoding)) {
        const sourceFile = ts.parseJsonText(cacheKey, fileText) as ts.TsConfigSourceFile;
        cached = {
          text: fileText,
          sourceFile,
          checkedExistence,
          readFiles,
        };
        cache.set(cacheKey, cached);
      } else {
        cached.checkedExistence = checkedExistence;
        cached.readFiles = readFiles;
      }

      const trackedParseConfigHost: ts.ParseConfigHost = {
        ...parseConfigHost,
        fileExists: path => {
          const depPath = transactionalFileSystem.getStandardizedAbsolutePath(path);
          const exists = fileExistsSync(depPath);
          checkedExistence.set(depPath, exists);
          return exists;
        },
        readFile: path => {
          const depPath = transactionalFileSystem.getStandardizedAbsolutePath(path);
          const text = readFileSync(depPath, encoding);
          readFiles.set(depPath, text);
          return text;
        },
      };

      return ts.parseJsonSourceFileConfigFileContent(
        cached.sourceFile,
        trackedParseConfigHost,
        FileUtils.getDirPath(cacheKey),
        undefined,
        cacheKey,
      );
    };
  }

  function areConfigDependenciesUpToDate(cached: CachedConfigSourceFile, encoding: string) {
    for (const [depPath, prevExists] of cached.checkedExistence) {
      if (fileExistsSync(depPath) !== prevExists)
        return false;
    }
    for (const [depPath, prevText] of cached.readFiles) {
      if (readFileSync(depPath, encoding) !== prevText)
        return false;
    }
    return true;
  }
}

interface CachedConfigSourceFile {
  text: string;
  sourceFile: ts.TsConfigSourceFile;
  checkedExistence: Map<StandardizedFilePath, boolean>;
  readFiles: Map<StandardizedFilePath, string | undefined>;
}

function attachConfigFile(
  options: ts.CompilerOptions,
  getParsedCommandLine: (fileName: string) => ts.ParsedCommandLine | undefined,
) {
  const parsedCommandLine = getParsedCommandLine(options.configFilePath as string);
  if (parsedCommandLine?.options.configFile != null) {
    // attach configFile so TypeScript compares it by reference to avoid redirecting the root project
    // in circular references and to report transitive reference diagnostics from getOptionsDiagnostics()
    Object.defineProperty(options, "configFile", {
      enumerable: false,
      writable: false,
      value: parsedCommandLine.options.configFile,
    });
  }
}

const NO_MARK_IN_PROJECT_OPTIONS = {
  markInProject: false,
  scriptKind: undefined,
} as const;

class DiffingScriptSnapshot implements ts.IScriptSnapshot {
  readonly filePath: StandardizedFilePath;
  readonly #text: string;

  constructor(filePath: StandardizedFilePath, text: string) {
    this.filePath = filePath;
    this.#text = text;
  }

  getText(start: number, end: number): string {
    return start === 0 && end === this.#text.length ? this.#text : this.#text.substring(start, end);
  }

  getLength(): number {
    return this.#text.length;
  }

  getChangeRange(oldSnapshot: ts.IScriptSnapshot): ts.TextChangeRange | undefined {
    if (!(oldSnapshot instanceof DiffingScriptSnapshot) || oldSnapshot.filePath !== this.filePath)
      return undefined;
    return computeTextChangeRange(oldSnapshot.#text, this.#text);
  }
}

function computeTextChangeRange(oldText: string, newText: string): ts.TextChangeRange {
  if (oldText === newText)
    return { span: { start: 0, length: 0 }, newLength: 0 };

  const oldLen = oldText.length;
  const newLen = newText.length;
  const minLen = oldLen < newLen ? oldLen : newLen;

  let prefixLen = 0;
  while (prefixLen < minLen && oldText.charCodeAt(prefixLen) === newText.charCodeAt(prefixLen))
    prefixLen++;
  if (prefixLen > 0) {
    const prevCode = oldText.charCodeAt(prefixLen - 1);
    if (prevCode >= 0xD800 && prevCode <= 0xDBFF)
      prefixLen--;
  }

  const maxSuffixLen = minLen - prefixLen;
  let suffixLen = 0;
  while (
    suffixLen < maxSuffixLen
    && oldText.charCodeAt(oldLen - 1 - suffixLen) === newText.charCodeAt(newLen - 1 - suffixLen)
  ) {
    suffixLen++;
  }
  if (suffixLen > 0) {
    const firstSuffixCode = oldText.charCodeAt(oldLen - suffixLen);
    if (firstSuffixCode >= 0xDC00 && firstSuffixCode <= 0xDFFF)
      suffixLen--;
  }

  return {
    span: { start: prefixLen, length: oldLen - prefixLen - suffixLen },
    newLength: newLen - prefixLen - suffixLen,
  };
}
