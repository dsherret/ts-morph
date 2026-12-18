import { errors } from "../errors";
import { FileUtils, StandardizedFilePath, TransactionalFileSystem } from "../fileSystem";
import { getLibFiles, getLibFolderPath, libFolderInMemoryPath } from "../getLibFiles";
import { CompilerOptionsContainer } from "../options";
import { runtime } from "../runtimes";
import { readDirectory } from "../tsconfig/readDirectory";
import { ScriptTarget, ts } from "../typescript";
import { nameof } from "../utils";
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
  let optionsVersion = 0;
  const libFolderPath = transactionalFileSystem.getStandardizedAbsolutePath(getLibFolderPath(options));
  // keep separate caches per host because TypeScript mutates sourceFile.path using each host's canonicalizer
  const languageServiceConfigCache = new Map<StandardizedFilePath, CachedConfigSourceFile>();
  const compilerHostConfigCache = new Map<StandardizedFilePath, CachedConfigSourceFile>();
  compilerOptions.onModified(() => {
    optionsVersion++;
    languageServiceConfigCache.clear();
    compilerHostConfigCache.clear();
  });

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
  ) => readDirectory(transactionalFileSystem, true, rootDir, extensions, excludes, includes, depth).files;
  const realpathSync = (path: string) => transactionalFileSystem.realpathSync(transactionalFileSystem.getStandardizedAbsolutePath(path));

  const parseConfigHost: ts.ParseConfigHost = {
    useCaseSensitiveFileNames: true,
    readDirectory: readDirectorySync,
    fileExists: filePath => fileExistsSync(transactionalFileSystem.getStandardizedAbsolutePath(filePath)),
    readFile: path => readFileSync(path, compilerOptions.getEncoding()),
    directoryExists: directoryExistsSync,
    getCurrentDirectory: () => transactionalFileSystem.getCurrentDirectory(),
    realpath: realpathSync,
  };

  const getLanguageServiceParsedCommandLine = createParsedCommandLineGetter(languageServiceConfigCache);
  const getCompilerHostParsedCommandLine = createParsedCommandLineGetter(compilerHostConfigCache);

  const languageServiceHost: ts.LanguageServiceHost = {
    getCompilationSettings: () => {
      const settings = compilerOptions.get();
      const projectReferences = getProjectReferences?.();
      if (projectReferences != null && projectReferences.length > 0 && typeof settings.configFilePath === "string")
        attachConfigFile(settings, getLanguageServiceParsedCommandLine);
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
      const sourceFile = sourceFileContainer.addOrGetSourceFileFromFilePathSync(filePath, {
        markInProject: false,
        scriptKind: undefined,
      });
      return sourceFile ? ts.ScriptSnapshot.fromString(sourceFile.getFullText()) : undefined;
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
    getDirectories: (path: string) => transactionalFileSystem.getDirectories(transactionalFileSystem.getStandardizedAbsolutePath(path)),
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

  function createParsedCommandLineGetter(cache: Map<StandardizedFilePath, CachedConfigSourceFile>) {
    return (fileName: string): ts.ParsedCommandLine | undefined => {
      const standardizedFilePath = transactionalFileSystem.getStandardizedAbsolutePath(fileName);
      const fileText = readFileSync(standardizedFilePath, compilerOptions.getEncoding());
      if (fileText == null) {
        cache.delete(standardizedFilePath);
        return undefined;
      }

      let cached = cache.get(standardizedFilePath);
      if (cached == null || cached.text !== fileText || cached.optionsVersion !== optionsVersion) {
        const sourceFile = ts.parseJsonText(standardizedFilePath, fileText) as ts.TsConfigSourceFile;
        cached = { text: fileText, optionsVersion, sourceFile };
        cache.set(standardizedFilePath, cached);
      }

      return ts.parseJsonSourceFileConfigFileContent(
        cached.sourceFile,
        parseConfigHost,
        FileUtils.getDirPath(standardizedFilePath),
        undefined,
        standardizedFilePath,
      );
    };
  }
}

interface CachedConfigSourceFile {
  text: string;
  optionsVersion: number;
  sourceFile: ts.TsConfigSourceFile;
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
