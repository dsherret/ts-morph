import { Memoize } from "../decorators";
import { errors } from "../errors";
import { FileUtils, StandardizedFilePath, TransactionalFileSystem } from "../fileSystem";
import { createFileSystemAdapter } from "../tsgo/fileSystemAdapter";
import { type API, createInProcessApi } from "../tsgo/inProcessApi";
import { ts } from "../typescript";

interface ParsedConfig {
  parsedCommandLine: ts.ParsedCommandLine;
  rawConfig: unknown;
  walkedDirectories: string[];
}

export class TsConfigResolver {
  readonly #encoding: string;
  readonly #fileSystem: TransactionalFileSystem;
  readonly #tsConfigFilePath: StandardizedFilePath;
  readonly #tsConfigDirPath: StandardizedFilePath;
  #parsedConfig: ParsedConfig | undefined;
  #defaultPaths: { filePaths: StandardizedFilePath[]; directoryPaths: StandardizedFilePath[] } | undefined;

  constructor(fileSystem: TransactionalFileSystem, tsConfigFilePath: StandardizedFilePath, encoding: string) {
    this.#tsConfigFilePath = fileSystem.getStandardizedAbsolutePath(tsConfigFilePath);
    this.#tsConfigDirPath = FileUtils.getDirPath(this.#tsConfigFilePath);
    this.#fileSystem = fileSystem;
    this.#encoding = encoding;
  }

  /**
   * Gets the parsed command line from the tsconfig.json file.
   * @param existingOptions - Optional compiler options to override those in the tsconfig.json file.
   */
  getParsedCommandLine(existingOptions?: ts.CompilerOptions): ts.ParsedCommandLine {
    return this.#parseJsonConfigFileContent(existingOptions).parsedCommandLine;
  }

  getCompilerOptions() {
    return this.getParsedCommandLine().options;
  }

  /** Gets the diagnostics from parsing the tsconfig. */
  getErrors(): ts.Diagnostic[] {
    return this.getParsedCommandLine().errors;
  }

  @Memoize
  getProjectReferences(): ReadonlyArray<ts.ProjectReference> | undefined {
    const projectReferences = this.getParsedCommandLine().projectReferences;
    if (projectReferences == null || projectReferences.length === 0)
      return undefined;
    return projectReferences.map(ref => ({
      ...ref,
      path: this.#fileSystem.getStandardizedAbsolutePath(ref.path),
    }));
  }

  getPaths(compilerOptions?: ts.CompilerOptions) {
    if (compilerOptions == null || this.#isDefaultCompilerOptions(compilerOptions)) {
      if (this.#defaultPaths == null)
        this.#defaultPaths = this.#getPathsForConfig(this.#parseJsonConfigFileContent());
      return this.#defaultPaths;
    }

    return this.#getPathsForConfig(this.#parseJsonConfigFileContent(compilerOptions));
  }

  #isDefaultCompilerOptions(compilerOptions: ts.CompilerOptions) {
    if (this.#parsedConfig == null)
      return false;
    const defaultOptions = this.#parsedConfig.parsedCommandLine.options;
    return compilerOptions === defaultOptions || areCompilerOptionsShallowEqual(compilerOptions, defaultOptions);
  }

  #getPathsForConfig(config: ParsedConfig) {
    const files = new Set<StandardizedFilePath>();
    const fileSystem = this.#fileSystem;
    const directories = new Set<StandardizedFilePath>();

    for (const dirName of this.#getIncludedDirectories(config)) {
      const dirPath = fileSystem.getStandardizedAbsolutePath(dirName);
      if (fileSystem.directoryExistsSync(dirPath))
        directories.add(dirPath);
    }

    for (const fileName of config.parsedCommandLine.fileNames) {
      const filePath = fileSystem.getStandardizedAbsolutePath(fileName);
      const parentDirPath = FileUtils.getDirPath(filePath);
      if (fileSystem.fileExistsSync(filePath)) {
        directories.add(parentDirPath);
        files.add(filePath);
      }
    }

    return {
      filePaths: Array.from(files.values()),
      directoryPaths: Array.from(directories.values()),
    };
  }

  /**
   * Parses the tsconfig through tsgo, which reads the project's files through the
   * adapted file system so it sees the same state ts-morph does.
   */
  #parseJsonConfigFileContent(existingOptions?: ts.CompilerOptions): ParsedConfig {
    if (existingOptions == null) {
      if (this.#parsedConfig == null)
        this.#parsedConfig = this.#parseJsonConfigFileContentUncached(undefined);
      return this.#parsedConfig;
    }

    return this.#parseJsonConfigFileContentUncached(existingOptions);
  }

  #parseJsonConfigFileContentUncached(existingOptions: ts.CompilerOptions | undefined): ParsedConfig {
    const walkedDirectories: string[] = [];
    const { rawConfig, result } = this.#withApi(api => {
      const read = api.readConfigFile(this.#tsConfigFilePath);
      if (read.error != null)
        throw new Error(read.error.text);
      const configToParse = mergeExistingOptionsIntoConfig(read.config, existingOptions);
      const parsed = api.parseJsonConfigFileContent(configToParse, { configFileName: this.#tsConfigFilePath });
      return { rawConfig: configToParse, result: parsed };
    }, { walkedDirectories });

    // the config's own syntax used to be checked by a separate JSON parse that
    // threw; tsgo folds those errors in with the rest, so they are raised here
    const syntaxError = result.errors?.find(error => error.code >= 1000 && error.code < 2000);
    if (syntaxError != null)
      throw new Error(syntaxError.text);
    const parsedErrors = (result.errors ?? []) as ts.Diagnostic[];
    const parsedCommandLine: ts.ParsedCommandLine = {
      options: withRejectedValuesAsUndefined(result.options as ts.CompilerOptions, parsedErrors),
      fileNames: result.fileNames,
      errors: parsedErrors,
      ...(result.buildOptions !== undefined ? { buildOptions: result.buildOptions } : {}),
      ...(result.projectReferences !== undefined ? { projectReferences: result.projectReferences } : {}),
      ...(result.typeAcquisition !== undefined ? { typeAcquisition: result.typeAcquisition } : {}),
      ...(result.compileOnSave !== undefined ? { compileOnSave: result.compileOnSave } : {}),
      ...(result.raw !== undefined ? { raw: result.raw } : {}),
    };
    return { parsedCommandLine, rawConfig, walkedDirectories };
  }

  /**
   * Gets the directories the tsconfig matches, including the ones that hold no files.
   *
   * tsgo returns only the resolved file names, so a directory matched by the config
   * but containing no file has nothing to be derived from. They are recovered by
   * asking tsgo the question directly: expanding the include globs reports every
   * directory the walk reached, and a second parse with a synthetic TypeScript file
   * placed in each of them keeps the ones whose synthetic file the config picked up.
   * A directory belongs to the project exactly when a file written in it would.
   */
  #getIncludedDirectories(config: ParsedConfig): string[] {
    if (config.walkedDirectories.length === 0)
      return []; // no include globs were expanded, so there is nothing to recover

    const probeDirectories = new Set(config.walkedDirectories);
    const result = this.#withApi(
      api => api.parseJsonConfigFileContent(config.rawConfig, { configFileName: this.#tsConfigFilePath }),
      { probeDirectories },
    );
    const included: string[] = [];
    for (const fileName of result.fileNames) {
      const path = fileName as string as StandardizedFilePath;
      if (FileUtils.getBaseName(path) === directoryProbeFileName)
        included.push(FileUtils.getDirPath(path));
    }
    return included;
  }

  #withApi<T>(action: (api: API) => T, hooks: { walkedDirectories?: string[]; probeDirectories?: Set<string> }): T {
    if (!this.#fileSystem.fileExistsSync(this.#tsConfigFilePath))
      throw new errors.FileNotFoundError(this.#tsConfigFilePath);

    const fs = createFileSystemAdapter(this.#fileSystem, { encoding: this.#encoding });
    const api = createInProcessApi({
      fs: {
        ...fs,
        getAccessibleEntries: dirPath => {
          const entries = fs.getAccessibleEntries!(dirPath);
          if (entries == null)
            return entries;
          hooks.walkedDirectories?.push(dirPath);
          if (hooks.probeDirectories?.has(dirPath))
            return { ...entries, files: [...entries.files, directoryProbeFileName] };
          return entries;
        },
      },
      cwd: this.#tsConfigDirPath,
      // short-lived resolver session only parses one tsconfig; skip the 512 MiB heap reserve
      initialHeapSize: 0,
    });
    try {
      return action(api);
    } finally {
      api.close();
    }
  }
}

/** Name of the file {@link TsConfigResolver} uses to ask whether a directory is in the project. */
const directoryProbeFileName = "__ts_morph_directory_probe__.ts";

/**
 * Compiler options whose value the config declared but tsgo could not use.
 *
 * tsgo omits such an option entirely, where ts-morph's contract is that the option
 * is present and `undefined` — a config that names an option has an opinion about
 * it, even when the value makes no sense.
 */
const rejectedValueMessages: ReadonlyArray<{ code: number; pattern: RegExp }> = [
  // Compiler option '{0}' requires a value of type {1}.
  { code: 5024, pattern: /^Compiler option '([^']+)'/ },
  // Argument for '{0}' option must be: {1}.
  { code: 6046, pattern: /^Argument for '--([^']+)'/ },
];

function withRejectedValuesAsUndefined(options: ts.CompilerOptions, errors: ReadonlyArray<ts.Diagnostic>): ts.CompilerOptions {
  const rejected: Record<string, undefined> = {};
  for (const error of errors) {
    const message = rejectedValueMessages.find(m => m.code === error.code);
    const name = message?.pattern.exec(error.text)?.[1];
    if (name != null && !(name in options))
      rejected[name] = undefined;
  }
  return { ...rejected, ...options };
}

function areCompilerOptionsShallowEqual(a: ts.CompilerOptions, b: ts.CompilerOptions) {
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length)
    return false;
  for (const key of aKeys) {
    if (!Object.prototype.hasOwnProperty.call(b, key) || !Object.is((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]))
      return false;
  }
  return true;
}

const internalOnlyCompilerOptionKeys = new Set(["configFilePath", "pathsBasePath", "configFile"]);

const enumOptionMaps: Record<string, Record<number, string>> = {
  target: {
    1: "es5",
    [ts.ScriptTarget.ES2015]: "es2015",
    [ts.ScriptTarget.ES2016]: "es2016",
    [ts.ScriptTarget.ES2017]: "es2017",
    [ts.ScriptTarget.ES2018]: "es2018",
    [ts.ScriptTarget.ES2019]: "es2019",
    [ts.ScriptTarget.ES2020]: "es2020",
    [ts.ScriptTarget.ES2021]: "es2021",
    [ts.ScriptTarget.ES2022]: "es2022",
    [ts.ScriptTarget.ES2023]: "es2023",
    [ts.ScriptTarget.ES2024]: "es2024",
    [ts.ScriptTarget.ES2025]: "es2025",
    [ts.ScriptTarget.ES2026]: "es2026",
    [ts.ScriptTarget.ESNext]: "esnext",
    [ts.ScriptTarget.JSON]: "json",
  },
  module: {
    [ts.ModuleKind.None]: "none",
    [ts.ModuleKind.CommonJS]: "commonjs",
    [ts.ModuleKind.ES2015]: "es2015",
    [ts.ModuleKind.ES2020]: "es2020",
    [ts.ModuleKind.ES2022]: "es2022",
    [ts.ModuleKind.ESNext]: "esnext",
    [ts.ModuleKind.Node16]: "node16",
    [ts.ModuleKind.Node18]: "node18",
    [ts.ModuleKind.Node20]: "node20",
    [ts.ModuleKind.NodeNext]: "nodenext",
    [ts.ModuleKind.Preserve]: "preserve",
  },
  moduleResolution: {
    [ts.ModuleResolutionKind.Node16]: "node16",
    [ts.ModuleResolutionKind.NodeNext]: "nodenext",
    [ts.ModuleResolutionKind.Bundler]: "bundler",
  },
  moduleDetection: {
    [ts.ModuleDetectionKind.Legacy]: "legacy",
    [ts.ModuleDetectionKind.Auto]: "auto",
    [ts.ModuleDetectionKind.Force]: "force",
  },
  jsx: {
    [ts.JsxEmit.None]: "none",
    [ts.JsxEmit.Preserve]: "preserve",
    [ts.JsxEmit.React]: "react",
    [ts.JsxEmit.ReactNative]: "react-native",
    [ts.JsxEmit.ReactJSX]: "react-jsx",
    [ts.JsxEmit.ReactJSXDev]: "react-jsxdev",
  },
  newLine: {
    [ts.NewLineKind.CRLF]: "crlf",
    [ts.NewLineKind.LF]: "lf",
  },
};

function mergeExistingOptionsIntoConfig(rawConfig: unknown, existingOptions: ts.CompilerOptions | undefined): unknown {
  if (existingOptions == null)
    return rawConfig;
  const overrides: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(existingOptions)) {
    if (value === undefined || internalOnlyCompilerOptionKeys.has(key))
      continue;
    if (typeof value === "number" && key in enumOptionMaps) {
      const mapped = enumOptionMaps[key][value];
      if (mapped != null)
        overrides[key] = mapped;
      continue;
    }
    const sanitized = toJsonSafeValue(value, new WeakSet());
    if (sanitized !== undefined)
      overrides[key] = sanitized;
  }
  const baseObj = rawConfig != null && typeof rawConfig === "object" && !Array.isArray(rawConfig)
    ? rawConfig as Record<string, unknown>
    : {};
  const baseCompilerOptions = baseObj.compilerOptions != null && typeof baseObj.compilerOptions === "object" && !Array.isArray(baseObj.compilerOptions)
    ? baseObj.compilerOptions as Record<string, unknown>
    : {};
  return {
    ...baseObj,
    compilerOptions: {
      ...baseCompilerOptions,
      ...overrides,
    },
  };
}

function toJsonSafeValue(value: unknown, seen: WeakSet<object>): unknown {
  if (value === null || typeof value === "boolean" || typeof value === "number" || typeof value === "string")
    return value;
  if (typeof value !== "object")
    return undefined;
  if (seen.has(value))
    return undefined;
  seen.add(value);
  if (Array.isArray(value)) {
    const result: unknown[] = [];
    for (const item of value) {
      const converted = toJsonSafeValue(item, seen);
      if (converted !== undefined)
        result.push(converted);
    }
    return result;
  }
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    const converted = toJsonSafeValue(v, seen);
    if (converted !== undefined)
      result[k] = converted;
  }
  return result;
}
