import { FileUtils, StandardizedFilePath, TransactionalFileSystem } from "../fileSystem";
import { TsSourceFileContainer } from "./TsSourceFileContainer";

export function getHostDirectories(
  transactionalFileSystem: TransactionalFileSystem,
  sourceFileContainer: TsSourceFileContainer,
  dirName: string,
): StandardizedFilePath[] {
  const dirPath = transactionalFileSystem.getStandardizedAbsolutePath(dirName);
  const dirs = new Set<StandardizedFilePath>(getDirectoriesFromFileSystem(transactionalFileSystem, dirPath));
  for (const childDirPath of sourceFileContainer.getChildDirectoriesOfDirectory(dirPath))
    dirs.add(childDirPath);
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
