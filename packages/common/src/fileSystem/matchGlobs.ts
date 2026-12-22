import { runtime } from "../runtimes";
import { FileUtils } from "./FileUtils";

/** Checks the specified file paths to see if the match any of the specified patterns. */
export function matchGlobs(paths: ReadonlyArray<string>, patterns: string | ReadonlyArray<string>, cwd: string) {
  if (paths.length === 0)
    return [];

  let parsedPatterns: { pattern: string; isNegated: boolean }[];
  if (typeof patterns === "string")
    parsedPatterns = [parsePattern(patterns, cwd)];
  else {
    parsedPatterns = new Array(patterns.length);
    for (let i = 0; i < patterns.length; i++)
      parsedPatterns[i] = parsePattern(patterns[i], cwd);
  }

  const result: string[] = [];
  let seen: Set<string> | undefined;
  for (let i = 0; i < paths.length; i++) {
    const path = paths[i];
    let isMatched = false;

    for (let j = 0; j < parsedPatterns.length; j++) {
      const parsed = parsedPatterns[j];
      if (parsed.isNegated) {
        if (isMatched && runtime.getPathMatchesPattern(path, parsed.pattern))
          isMatched = false;
      } else if (!isMatched && runtime.getPathMatchesPattern(path, parsed.pattern)) {
        isMatched = true;
      }
    }

    if (!isMatched)
      continue;

    if (seen != null) {
      if (!seen.has(path)) {
        seen.add(path);
        result.push(path);
      }
    } else if (result.length >= 16) {
      seen = new Set(result);
      if (!seen.has(path)) {
        seen.add(path);
        result.push(path);
      }
    } else if (result.indexOf(path) === -1) {
      result.push(path);
    }
  }

  return result;
}

function parsePattern(rawPattern: string, cwd: string) {
  const absolute = FileUtils.toAbsoluteGlob(rawPattern, cwd);
  if (FileUtils.isNegatedGlob(absolute))
    return { pattern: absolute.slice(1), isNegated: true };
  return { pattern: absolute, isNegated: false };
}
