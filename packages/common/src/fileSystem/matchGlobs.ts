import { runtime } from "../runtimes";
import { PathPatternMatcher, RuntimeWithCompiledPatternMatcher } from "../runtimes/compileGlobPattern";
import { FileUtils } from "./FileUtils";

interface CompiledPattern {
  match: PathPatternMatcher;
  isNegated: boolean;
}

/** Checks the specified file paths to see if the match any of the specified patterns. */
export function matchGlobs(paths: ReadonlyArray<string>, patterns: string | ReadonlyArray<string>, cwd: string) {
  if (paths.length === 0)
    return [];

  let compiledPatterns: CompiledPattern[];
  let hasPositivePattern = false;
  if (typeof patterns === "string") {
    const parsed = parsePattern(patterns, cwd);
    hasPositivePattern = !parsed.isNegated;
    compiledPatterns = [parsed];
  } else {
    if (patterns.length === 0)
      return [];
    compiledPatterns = new Array(patterns.length);
    for (let i = 0; i < patterns.length; i++) {
      const parsed = parsePattern(patterns[i], cwd);
      if (!parsed.isNegated)
        hasPositivePattern = true;
      compiledPatterns[i] = parsed;
    }
  }

  if (!hasPositivePattern)
    return [];

  const result: string[] = [];
  let seen: Set<string> | undefined;
  const patternCount = compiledPatterns.length;

  for (let i = 0; i < paths.length; i++) {
    const path = paths[i];
    let isMatched = false;

    for (let j = 0; j < patternCount; j++) {
      const parsed = compiledPatterns[j];
      if (parsed.isNegated) {
        if (isMatched && parsed.match(path))
          isMatched = false;
      } else if (!isMatched && parsed.match(path)) {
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

function parsePattern(rawPattern: string, cwd: string): CompiledPattern {
  const absolute = FileUtils.toAbsoluteGlob(rawPattern, cwd);
  const isNegated = FileUtils.isNegatedGlob(absolute);
  const pattern = isNegated ? absolute.slice(1) : absolute;
  return {
    match: createMatcher(pattern),
    isNegated,
  };
}

function createMatcher(pattern: string): PathPatternMatcher {
  const compiledRuntime = runtime as Partial<RuntimeWithCompiledPatternMatcher>;
  if (compiledRuntime.createPathPatternMatcher != null)
    return compiledRuntime.createPathPatternMatcher(pattern);
  return path => runtime.getPathMatchesPattern(path, pattern);
}
