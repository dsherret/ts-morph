import { FileUtils, StandardizedFilePath, TransactionalFileSystem } from "../fileSystem";
import { TsSourceFileContainer } from "./TsSourceFileContainer";

export function getHostDirectories(
  transactionalFileSystem: TransactionalFileSystem,
  sourceFileContainer: TsSourceFileContainer,
  dirName: string,
): StandardizedFilePath[] {
  const dirPath = transactionalFileSystem.getStandardizedAbsolutePath(dirName);
  const fsDirs = getDirectoriesFromFileSystem(transactionalFileSystem, dirPath);
  const containerDirs = sourceFileContainer.getChildDirectoriesOfDirectory(dirPath);
  if (containerDirs.length === 0)
    return fsDirs;
  if (fsDirs.length === 0)
    return Array.from(new Set(containerDirs));
  const dirs = new Set<StandardizedFilePath>(fsDirs);
  for (let i = 0; i < containerDirs.length; i++)
    dirs.add(containerDirs[i]);
  return Array.from(dirs);
}

function getDirectoriesFromFileSystem(transactionalFileSystem: TransactionalFileSystem, dirPath: StandardizedFilePath) {
  try {
    return transactionalFileSystem.getDirectories(dirPath);
  } catch (err) {
    // match the compiler API behavior when reading a non-existent directory
    if (FileUtils.isNotExistsError(err))
      return [];
    throw err;
  }
}
