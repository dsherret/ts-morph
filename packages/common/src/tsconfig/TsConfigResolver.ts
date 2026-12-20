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

  constructor(fileSystem: TransactionalFileSystem, tsConfigFilePath: StandardizedFilePath, encoding: string) {
    this.#host = getTsParseConfigHost(fileSystem, { encoding });
    this.#tsConfigFilePath = fileSystem.getStandardizedAbsolutePath(tsConfigFilePath);
    this.#tsConfigDirPath = FileUtils.getDirPath(this.#tsConfigFilePath);
    this.#fileSystem = fileSystem;
    this.#encoding = encoding;
  }

  /**
   * Gets the parsed command line from the tsconfig.json file.
   */
  getParsedCommandLine(): ts.ParsedCommandLine {
    return this.#parseJsonConfigFileContent().parsedCommandLine;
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

  @Memoize
  getPaths(compilerOptions?: ts.CompilerOptions) {
    const files = new Set<StandardizedFilePath>();
    const fileSystem = this.#fileSystem;
    const directories = new Set<StandardizedFilePath>();

    compilerOptions = compilerOptions ?? this.getCompilerOptions();

    const { parsedCommandLine, directories: configDirectories } = this.#parseJsonConfigFileContent();

    for (let dirName of configDirectories) {
      const dirPath = fileSystem.getStandardizedAbsolutePath(dirName);
      if (fileSystem.directoryExistsSync(dirPath))
        directories.add(dirPath);
    }

    for (let fileName of parsedCommandLine.fileNames) {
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

  #parseJsonConfigFileContent() {
    if (this.#parsedConfig == null) {
      this.#host.clearDirectories();
      const parsedCommandLine = ts.parseJsonConfigFileContent(
        this.#getTsConfigFileJson(),
        this.#host,
        this.#tsConfigDirPath,
        undefined,
        this.#tsConfigFilePath,
      );
      this.#parsedConfig = { parsedCommandLine, directories: this.#host.getDirectories() };
    }
    return this.#parsedConfig;
  }

  #getTsConfigFileJson() {
    const text = this.#fileSystem.readFileSync(this.#tsConfigFilePath, this.#encoding);
    const parseResult = ts.parseConfigFileTextToJson(this.#tsConfigFilePath, text);
    if (parseResult.error != null)
      throw new Error(parseResult.error.messageText.toString());
    return parseResult.config;
  }
}
