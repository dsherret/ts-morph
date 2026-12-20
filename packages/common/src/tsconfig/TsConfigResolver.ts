import { Memoize } from "../decorators";
import { FileUtils, StandardizedFilePath, TransactionalFileSystem } from "../fileSystem";
import { ts } from "../typescript";
import { getTsParseConfigHost, TsParseConfigHostResult } from "./getTsParseConfigHost";

export class TsConfigResolver {
  readonly #encoding: string;
  readonly #fileSystem: TransactionalFileSystem;
  readonly #host: TsParseConfigHostResult;
  readonly #tsConfigFilePath: StandardizedFilePath;
  readonly #tsConfigDirPath: StandardizedFilePath;
  #parsedConfig: { parsedCommandLine: ts.ParsedCommandLine; directories: string[] } | undefined;
  #defaultPaths: { filePaths: StandardizedFilePath[]; directoryPaths: StandardizedFilePath[] } | undefined;

  constructor(fileSystem: TransactionalFileSystem, tsConfigFilePath: StandardizedFilePath, encoding: string) {
    this.#host = getTsParseConfigHost(fileSystem, { encoding });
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

  getErrors() {
    return this.getParsedCommandLine().errors || [];
  }

  @Memoize
  getProjectReferences(): ReadonlyArray<ts.ProjectReference> | undefined {
    const projectReferences = this.getParsedCommandLine().projectReferences;
    if (projectReferences == null)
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

  #getPathsForConfig({ parsedCommandLine, directories: configDirectories }: { parsedCommandLine: ts.ParsedCommandLine; directories: string[] }) {
    const files = new Set<StandardizedFilePath>();
    const fileSystem = this.#fileSystem;
    const directories = new Set<StandardizedFilePath>();

    for (const dirName of configDirectories) {
      const dirPath = fileSystem.getStandardizedAbsolutePath(dirName);
      if (fileSystem.directoryExistsSync(dirPath))
        directories.add(dirPath);
    }

    for (const fileName of parsedCommandLine.fileNames) {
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

  #parseJsonConfigFileContent(existingOptions?: ts.CompilerOptions) {
    if (existingOptions == null) {
      if (this.#parsedConfig == null)
        this.#parsedConfig = this.#parseJsonConfigFileContentUncached(undefined);
      return this.#parsedConfig;
    }

    return this.#parseJsonConfigFileContentUncached(existingOptions);
  }

  #parseJsonConfigFileContentUncached(existingOptions: ts.CompilerOptions | undefined) {
    this.#host.clearDirectories();
    const parsedCommandLine = ts.parseJsonConfigFileContent(
      this.#getTsConfigFileJson(),
      this.#host,
      this.#tsConfigDirPath,
      existingOptions,
      this.#tsConfigFilePath,
    );
    return { parsedCommandLine, directories: this.#host.getDirectories() };
  }

  #getTsConfigFileJson() {
    const text = this.#fileSystem.readFileSync(this.#tsConfigFilePath, this.#encoding);
    const parseResult = ts.parseConfigFileTextToJson(this.#tsConfigFilePath, text);
    if (parseResult.error != null)
      throw new Error(parseResult.error.messageText.toString());
    return parseResult.config;
  }
}

function areCompilerOptionsShallowEqual(a: ts.CompilerOptions, b: ts.CompilerOptions) {
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length)
    return false;
  for (const key of aKeys) {
    if (!Object.prototype.hasOwnProperty.call(b, key) || !Object.is(a[key], b[key]))
      return false;
  }
  return true;
}
