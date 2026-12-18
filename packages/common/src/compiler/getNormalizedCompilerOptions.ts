import { FileUtils, StandardizedFilePath, TransactionalFileSystem } from "../fileSystem";
import { ts } from "../typescript";

/**
 * Resolves relative path-mapping base options (`baseUrl`, `pathsBasePath`) against the
 * tsconfig directory or current working directory so module resolution produces absolute paths.
 * @param compilerOptions - Compiler options to normalize.
 * @param transactionalFileSystem - File system to resolve paths against.
 */
export function getNormalizedCompilerOptions(
  compilerOptions: ts.CompilerOptions,
  transactionalFileSystem: TransactionalFileSystem,
): ts.CompilerOptions {
  const hasConfigFilePath = typeof compilerOptions.configFilePath === "string" && compilerOptions.configFilePath.length > 0;
  const hasRelativeBaseUrl = isRelativePathOption(compilerOptions.baseUrl);
  const hasRelativePathsBasePath = isRelativePathOption(compilerOptions.pathsBasePath);
  const needsConfigPathsBasePath = hasConfigFilePath && compilerOptions.paths != null && compilerOptions.pathsBasePath == null;

  if (!hasRelativeBaseUrl && !hasRelativePathsBasePath && !needsConfigPathsBasePath)
    return compilerOptions;

  const baseDir = getBaseDir(compilerOptions, transactionalFileSystem);
  const result = { ...compilerOptions };
  if (hasRelativeBaseUrl)
    result.baseUrl = resolveRelativeOptionPath(baseDir, compilerOptions.baseUrl!);
  if (hasRelativePathsBasePath)
    result.pathsBasePath = resolveRelativeOptionPath(baseDir, compilerOptions.pathsBasePath as string);
  else if (needsConfigPathsBasePath)
    result.pathsBasePath = baseDir;
  return result;
}

function isRelativePathOption(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && !FileUtils.pathIsAbsolute(value);
}

function resolveRelativeOptionPath(baseDir: StandardizedFilePath, relativePath: string): StandardizedFilePath {
  return FileUtils.pathJoin(baseDir, FileUtils.standardizeSlashes(relativePath));
}

function getBaseDir(
  compilerOptions: ts.CompilerOptions,
  transactionalFileSystem: TransactionalFileSystem,
): StandardizedFilePath {
  if (typeof compilerOptions.configFilePath === "string" && compilerOptions.configFilePath.length > 0)
    return FileUtils.getDirPath(transactionalFileSystem.getStandardizedAbsolutePath(FileUtils.standardizeSlashes(compilerOptions.configFilePath)));
  return transactionalFileSystem.getCurrentDirectory();
}
