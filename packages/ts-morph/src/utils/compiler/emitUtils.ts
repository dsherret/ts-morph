import { FileUtils, StandardizedFilePath } from "@ts-morph/common";
import { decodeBase64Utf8, encodeBase64Utf8 } from "../base64";

export function isJsOutputFile(filePath: string): boolean {
  return jsOutputFileRegex.test(filePath);
}

export function isJsonOutputFile(filePath: string): boolean {
  return jsonOutputFileRegex.test(filePath);
}

export function isJsMapOutputFile(filePath: string): boolean {
  return jsMapOutputFileRegex.test(filePath);
}

export function isDtsOutputFile(filePath: string): boolean {
  return dtsOutputFileRegex.test(filePath);
}

export function isDtsMapOutputFile(filePath: string): boolean {
  return dtsMapOutputFileRegex.test(filePath);
}

export function updateSourceMapSources(
  sourceMapText: string,
  originalFilePath: StandardizedFilePath,
  newFilePath: StandardizedFilePath,
): string {
  const originalDirPath = FileUtils.getDirPath(originalFilePath);
  const newDirPath = FileUtils.getDirPath(newFilePath);
  if (originalDirPath === newDirPath)
    return sourceMapText;

  let sourceMap: unknown;
  try {
    sourceMap = JSON.parse(sourceMapText);
  } catch {
    return sourceMapText;
  }

  if (sourceMap == null || typeof sourceMap !== "object")
    return sourceMapText;

  const map = sourceMap as { sourceRoot?: unknown; sources?: unknown };
  // when sourceRoot is set, sources are resolved relative to sourceRoot rather than the map file's directory
  if (typeof map.sourceRoot === "string" && map.sourceRoot.length > 0)
    return sourceMapText;

  if (!Array.isArray(map.sources))
    return sourceMapText;

  let changed = false;
  const updatedSources = map.sources.map(source => {
    if (typeof source !== "string" || source.length === 0 || isUrlOrAbsolutePath(source))
      return source;

    const absoluteSourcePath = FileUtils.pathJoin(originalDirPath, FileUtils.standardizeSlashes(source));
    let updatedSource: string = FileUtils.getRelativePathTo(newDirPath, absoluteSourcePath);
    if (FileUtils.pathIsAbsolute(updatedSource))
      updatedSource = (updatedSource.startsWith("/") ? "file://" : "file:///") + updatedSource;

    if (updatedSource !== source)
      changed = true;
    return updatedSource;
  });

  if (!changed)
    return sourceMapText;

  map.sources = updatedSources;
  return JSON.stringify(map);
}

export function updateInlineSourceMapSources(
  fileText: string,
  originalFilePath: StandardizedFilePath,
  newFilePath: StandardizedFilePath,
): string {
  const match = inlineSourceMapRegex.exec(fileText);
  if (match == null)
    return fileText;

  let decodedSourceMap: string;
  try {
    decodedSourceMap = decodeBase64Utf8(match[3]);
  } catch {
    return fileText;
  }

  const updatedSourceMap = updateSourceMapSources(decodedSourceMap, originalFilePath, newFilePath);
  if (updatedSourceMap === decodedSourceMap)
    return fileText;

  const encodedSourceMap = encodeBase64Utf8(updatedSourceMap);
  return fileText.slice(0, match.index) + match[1] + match[2] + encodedSourceMap + match[4];
}

export function isUrlOrAbsolutePath(source: string): boolean {
  return FileUtils.pathIsAbsolute(source) || urlSchemeRegex.test(source);
}

const jsOutputFileRegex = /\.([cm]?js|jsx)$/i;
const jsonOutputFileRegex = /\.json$/i;
const jsMapOutputFileRegex = /\.([cm]?js|jsx)\.map$/i;
const dtsOutputFileRegex = /\.d\.([cm]?ts|json\.ts)$/i;
const dtsMapOutputFileRegex = /\.d\.([cm]?ts|json\.ts)\.map$/i;
const inlineSourceMapRegex = /(^|\r?\n)(\/\/[#@] sourceMappingURL=data:application\/json(?:;charset=[^;,]+)?;base64,)([A-Za-z0-9+/=]+)(\r?\n?)$/;
const urlSchemeRegex = /^(?:[a-z][a-z0-9+.-]*:\/\/|data:)/i;
