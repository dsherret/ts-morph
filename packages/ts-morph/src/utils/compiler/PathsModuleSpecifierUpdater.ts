import {
  CompilerOptions,
  FileUtils,
  getEmitModuleResolutionKind,
  getNormalizedCompilerOptions,
  ModuleResolutionKind,
  StandardizedFilePath,
  TransactionalFileSystem,
  ts,
} from "@ts-morph/common";
import { SourceFile, StringLiteral } from "../../compiler";
import { ProjectContext } from "../../ProjectContext";
import { ModuleUtils } from "./ModuleUtils";

export interface PathsModuleSpecifierUpdateResult {
  specifier: string;
  verified: boolean;
}

export interface MovedFileOldInfo {
  oldFilePath: StandardizedFilePath;
  oldImpliedNodeFormat: ts.ResolutionMode;
  oldPackageJsonScope?: unknown;
}

interface ParsedPathSubstitution {
  raw: string;
  hasWildcard: boolean;
  requiresDirectory: boolean;
  prefix: string;
  suffix: string;
  canonicalPrefix: string;
  canonicalSuffix: string;
  hasExplicitExtension: boolean;
}

interface ParsedPathEntry {
  pattern: string;
  order: number;
  hasWildcard: boolean;
  prefix: string;
  suffix: string;
  substitutions: ParsedPathSubstitution[];
}

interface OldPathsMatch {
  entry: ParsedPathEntry;
  matchedSubstitution: ParsedPathSubstitution;
  matchedWildcard: string | undefined;
  matchedCandidateBasePath: StandardizedFilePath;
}

interface PackageJsonScope {
  packageDirectory: StandardizedFilePath;
  contents: {
    packageJsonContent: Record<string, unknown>;
  };
}

interface OldSpecifierStyle {
  hadExplicitExtension: boolean;
  usedTsExtension: boolean;
  wasIndexFile: boolean;
  includedExplicitIndex: boolean;
  omittedModuleSuffix: string | undefined;
}

interface RankedCandidateGroup {
  specifiers: string[];
  isExact: boolean;
  matchedStarLength: number;
  subFixedLength: number;
  patternFixedLength: number;
  entryOrder: number;
  substitutionOrder: number;
}

const DIRECT_FILE_EXTENSIONS = [".ts", ".tsx", ".d.ts", ".mts", ".d.mts", ".cts", ".d.cts", ".js", ".jsx", ".mjs", ".cjs", ".json"];
const INDEX_FILE_EXTENSIONS = [".ts", ".tsx", ".d.ts", ".mts", ".d.mts", ".cts", ".d.cts", ".js", ".jsx", ".mjs", ".cjs"];

/**
 * Updates `compilerOptions.paths`-aliased module specifiers when target source files move.
 */
export class PathsModuleSpecifierUpdater {
  readonly #context: ProjectContext;
  readonly #compilerOptions: CompilerOptions;
  readonly #pathsBasePath: StandardizedFilePath | undefined;
  readonly #isCaseSensitive: boolean;
  readonly #entries: ReadonlyArray<ParsedPathEntry>;
  readonly #hasEntries: boolean;
  readonly #movedFileOldInfos: ReadonlyMap<SourceFile, MovedFileOldInfo>;
  readonly #moduleResolutionHost: ts.ModuleResolutionHost | undefined;
  readonly #moduleResolutionCache: ts.ModuleResolutionCache | undefined;
  #singleFileHosts: Map<string, ts.ModuleResolutionHost> | undefined;
  #oldPathsVerificationCache: Map<string, boolean> | undefined;
  #postMovePackageJsonScopeCache: Map<string, PackageJsonScope | null> | undefined;
  #oldPackageJsonScopeCache: Map<string, PackageJsonScope | null> | undefined;

  constructor(context: ProjectContext, movedFileOldInfos: ReadonlyMap<SourceFile, MovedFileOldInfo>) {
    this.#context = context;
    this.#movedFileOldInfos = movedFileOldInfos;
    this.#compilerOptions = getNormalizedCompilerOptions(context.compilerOptions.get(), context.fileSystemWrapper);
    this.#isCaseSensitive = context.fileSystemWrapper.getFileSystem().isCaseSensitive?.() ?? true;
    this.#pathsBasePath = getPathsBasePath(this.#compilerOptions, context.fileSystemWrapper);
    this.#entries = this.#pathsBasePath != null
      ? parsePathEntries(this.#compilerOptions.paths, this.#pathsBasePath, context.fileSystemWrapper, this.#isCaseSensitive)
      : [];
    this.#hasEntries = this.#entries.some(e => e.substitutions.length > 0);
    this.#moduleResolutionHost = this.#hasEntries
      ? createMoveAwareModuleResolutionHost(context, movedFileOldInfos, this.#isCaseSensitive)
      : undefined;
    this.#moduleResolutionCache = this.#hasEntries
      ? ts.createModuleResolutionCache(
        context.fileSystemWrapper.getCurrentDirectory(),
        fileName => canonicalizePath(fileName, this.#isCaseSensitive),
        this.#compilerOptions,
      )
      : undefined;
  }

  hasEntries() {
    return this.#hasEntries;
  }

  getUpdatedSpecifier(
    importer: SourceFile,
    literal: StringLiteral,
    target: SourceFile,
    oldTargetFilePath: StandardizedFilePath,
  ): PathsModuleSpecifierUpdateResult | undefined {
    if (this.#pathsBasePath == null || this.#moduleResolutionHost == null || !this.#hasEntries)
      return undefined;

    const moduleResolutionHost = this.#moduleResolutionHost;
    const hasCustomResolutionHost = this.#context.hasCustomResolutionHost();
    const literalText = literal.getLiteralText();
    const resolutionMode = getResolutionModeForLiteral(
      importer,
      literal,
      this.#compilerOptions,
      moduleResolutionHost,
      this.#isCaseSensitive,
      this.#postMovePackageJsonScopeCache ??= new Map(),
      this.#moduleResolutionCache?.getPackageJsonInfoCache(),
    );
    const oldImporterInfo = this.#movedFileOldInfos.get(importer);
    const oldImporterFilePath = oldImporterInfo?.oldFilePath ?? importer.getFilePath();
    const oldResolutionMode = oldImporterInfo != null
      ? getResolutionModeForLiteral(
        importer,
        literal,
        this.#compilerOptions,
        this.#context.getModuleResolutionHost(),
        this.#isCaseSensitive,
        this.#oldPackageJsonScopeCache ??= new Map(),
        undefined,
        {
          filePath: oldImporterInfo.oldFilePath,
          impliedNodeFormat: oldImporterInfo.oldImpliedNodeFormat,
          packageJsonScope: oldImporterInfo.oldPackageJsonScope,
        },
      )
      : resolutionMode;

    const oldMatch = matchOldPathsEntry(
      this.#entries,
      literalText,
      oldTargetFilePath,
      oldImporterFilePath,
      oldResolutionMode,
      this.#pathsBasePath,
      this.#compilerOptions,
      this.#context.fileSystemWrapper,
      this.#isCaseSensitive,
      hasCustomResolutionHost,
      this.#singleFileHosts ??= new Map(),
      this.#oldPathsVerificationCache ??= new Map(),
    );
    if (oldMatch == null)
      return undefined;

    const newTargetFilePath = target.getFilePath();
    const extensionRequired = isModuleSpecifierExtensionRequired(this.#compilerOptions, resolutionMode);
    const oldStyle = analyzeOldSpecifierStyle(
      oldMatch,
      oldTargetFilePath,
      this.#compilerOptions.moduleSuffixes,
      this.#isCaseSensitive,
    );
    const resolveCandidate = (specifier: string) =>
      resolveModuleSpecifierToFilePath(
        specifier,
        importer.getFilePath(),
        this.#compilerOptions,
        moduleResolutionHost,
        this.#context.fileSystemWrapper,
        resolutionMode,
        this.#moduleResolutionCache,
      );

    // prefer preserving the current alias prefix when the moved destination still falls under it
    const sameEntryResult = findCandidateInEntry(
      this.#entries,
      oldMatch.entry,
      oldMatch.matchedSubstitution,
      literalText,
      newTargetFilePath,
      oldStyle,
      extensionRequired,
      this.#compilerOptions,
      this.#isCaseSensitive,
      resolveCandidate,
    );
    if (sameEntryResult.verifiedSpecifier != null)
      return { specifier: sameEntryResult.verifiedSpecifier, verified: true };

    // switch to the most specific matching paths alias when the destination moved under another alias
    const otherCandidateGroups = collectCandidatesInOtherEntries(
      this.#entries,
      oldMatch.entry,
      newTargetFilePath,
      oldStyle,
      extensionRequired,
      this.#compilerOptions,
      this.#isCaseSensitive,
    );
    otherCandidateGroups.sort(compareCandidateGroups);

    let firstUnverifiedOther: string | undefined;
    const testedSpecifiers = new Set<string>();
    for (const group of otherCandidateGroups) {
      for (const specifier of group.specifiers) {
        if (testedSpecifiers.has(specifier))
          continue;
        testedSpecifiers.add(specifier);

        const resolvedPath = resolveCandidate(specifier);
        if (resolvedPath != null) {
          if (arePathsEqual(resolvedPath, newTargetFilePath, this.#isCaseSensitive))
            return { specifier, verified: true };
          // shadowed by a different file
          continue;
        }

        if (firstUnverifiedOther == null)
          firstUnverifiedOther = specifier;
      }
    }

    const unverifiedPathsSpecifier = sameEntryResult.unverifiedSpecifier ?? firstUnverifiedOther;
    if (hasCustomResolutionHost && unverifiedPathsSpecifier != null)
      return { specifier: unverifiedPathsSpecifier, verified: false };

    // fall back to a relative module specifier when no verified paths alias covers the moved destination
    const relativeCandidates = getRelativeFallbackSpecifiers(
      importer,
      target,
      oldStyle,
      extensionRequired,
      this.#compilerOptions,
      this.#isCaseSensitive,
    );
    for (const relativeSpecifier of relativeCandidates) {
      const resolvedRelative = resolveCandidate(relativeSpecifier);
      if (resolvedRelative != null && arePathsEqual(resolvedRelative, newTargetFilePath, this.#isCaseSensitive))
        return { specifier: relativeSpecifier, verified: true };
    }

    if (unverifiedPathsSpecifier != null)
      return { specifier: unverifiedPathsSpecifier, verified: false };

    return {
      specifier: relativeCandidates[0],
      verified: false,
    };
  }
}

function getPathsBasePath(
  compilerOptions: CompilerOptions,
  fileSystemWrapper: TransactionalFileSystem,
): StandardizedFilePath | undefined {
  if (compilerOptions.paths == null)
    return undefined;
  const rawBasePath = compilerOptions.pathsBasePath
    ?? fileSystemWrapper.getCurrentDirectory();
  return fileSystemWrapper.getStandardizedAbsolutePath(FileUtils.standardizeSlashes(rawBasePath));
}

function parsePathEntries(
  paths: ts.MapLike<string[]> | undefined,
  pathsBasePath: StandardizedFilePath,
  fileSystemWrapper: TransactionalFileSystem,
  isCaseSensitive: boolean,
): ParsedPathEntry[] {
  if (paths == null)
    return [];

  const entries: ParsedPathEntry[] = [];
  let order = 0;

  for (const pattern of Object.keys(paths)) {
    const firstStar = pattern.indexOf("*");
    // typescript ignores patterns with more than one wildcard
    if (firstStar !== -1 && pattern.indexOf("*", firstStar + 1) !== -1)
      continue;

    const hasWildcard = firstStar !== -1;
    const prefix = hasWildcard ? pattern.slice(0, firstStar) : pattern;
    const suffix = hasWildcard ? pattern.slice(firstStar + 1) : "";
    const rawSubstitutions = paths[pattern];
    const substitutions: ParsedPathSubstitution[] = [];

    if (Array.isArray(rawSubstitutions)) {
      for (const rawSub of rawSubstitutions) {
        if (typeof rawSub !== "string" || rawSub.length === 0)
          continue;
        const parsedSub = parsePathSubstitution(rawSub, hasWildcard, pathsBasePath, fileSystemWrapper, isCaseSensitive);
        if (parsedSub != null)
          substitutions.push(parsedSub);
      }
    }

    // retain patterns even with empty substitutions so blocking entries still shadow broader wildcards
    entries.push({
      pattern,
      order: order++,
      hasWildcard,
      prefix,
      suffix,
      substitutions,
    });
  }

  return entries;
}

function parsePathSubstitution(
  rawSub: string,
  entryHasWildcard: boolean,
  pathsBasePath: StandardizedFilePath,
  fileSystemWrapper: TransactionalFileSystem,
  isCaseSensitive: boolean,
): ParsedPathSubstitution | undefined {
  const rawWithForwardSlashes = rawSub.replace(/\\/g, "/");
  const requiresDirectory = rawWithForwardSlashes.endsWith("/");
  const standardizedSub = FileUtils.standardizeSlashes(rawWithForwardSlashes);
  const starIndex = entryHasWildcard ? standardizedSub.indexOf("*") : -1;

  if (starIndex === -1) {
    const resolved = resolvePathAgainstBase(pathsBasePath, standardizedSub, fileSystemWrapper);
    return {
      raw: rawWithForwardSlashes,
      hasWildcard: false,
      requiresDirectory,
      prefix: resolved,
      suffix: "",
      canonicalPrefix: canonicalizePath(resolved, isCaseSensitive),
      canonicalSuffix: "",
      hasExplicitExtension: !requiresDirectory && hasKnownModuleExtension(standardizedSub),
    };
  }

  // normalize through a unique sentinel so trailing slashes and `..` segments around `*` are preserved accurately
  let sentinel = "__ts_morph_paths_wildcard__";
  while (standardizedSub.includes(sentinel) || pathsBasePath.includes(sentinel))
    sentinel += "_";

  const withSentinel = standardizedSub.slice(0, starIndex) + sentinel + standardizedSub.slice(starIndex + 1);
  const resolvedWithSentinel = resolvePathAgainstBase(pathsBasePath, withSentinel, fileSystemWrapper);
  const sentinelIndex = resolvedWithSentinel.indexOf(sentinel);
  if (sentinelIndex === -1)
    return undefined;

  const prefix = resolvedWithSentinel.slice(0, sentinelIndex);
  const suffix = resolvedWithSentinel.slice(sentinelIndex + sentinel.length);
  return {
    raw: rawWithForwardSlashes,
    hasWildcard: true,
    requiresDirectory,
    prefix,
    suffix,
    canonicalPrefix: canonicalizePath(prefix, isCaseSensitive),
    canonicalSuffix: canonicalizePath(suffix, isCaseSensitive),
    hasExplicitExtension: !requiresDirectory && hasKnownModuleExtension(suffix),
  };
}

function matchOldPathsEntry(
  entries: ReadonlyArray<ParsedPathEntry>,
  literalText: string,
  oldTargetFilePath: StandardizedFilePath,
  oldImporterFilePath: StandardizedFilePath,
  oldResolutionMode: ts.ResolutionMode,
  pathsBasePath: StandardizedFilePath,
  compilerOptions: CompilerOptions,
  fileSystemWrapper: TransactionalFileSystem,
  isCaseSensitive: boolean,
  hasCustomResolutionHost: boolean,
  singleFileHosts: Map<string, ts.ModuleResolutionHost>,
  verificationCache: Map<string, boolean>,
): OldPathsMatch | undefined {
  if (isRelativeModuleSpecifier(literalText))
    return undefined;

  const entry = findBestMatchingPathsEntry(entries, literalText);
  // keep filesystem-absolute specifiers untouched unless matched by an explicit leading-slash paths pattern
  if (entry == null || (FileUtils.pathIsAbsolute(literalText) && !entry.pattern.startsWith("/")))
    return undefined;

  const matchedWildcard = entry.hasWildcard
    ? literalText.slice(entry.prefix.length, literalText.length - entry.suffix.length)
    : undefined;

  const canonicalOldTarget = canonicalizePath(oldTargetFilePath, isCaseSensitive);
  let singleFileHost: ts.ModuleResolutionHost | undefined;

  for (const sub of entry.substitutions) {
    // typescript's tryLoadModuleUsingPaths only substitutes `*` when matchedWildcard is non-empty
    const substituted = sub.hasWildcard && matchedWildcard != null && matchedWildcard.length > 0
      ? sub.raw.replace("*", matchedWildcard)
      : sub.raw;
    const candidateBasePath = resolvePathAgainstBase(pathsBasePath, FileUtils.standardizeSlashes(substituted), fileSystemWrapper);
    if (!doesCandidateBasePathMatchFile(candidateBasePath, oldTargetFilePath, sub.requiresDirectory, compilerOptions.moduleSuffixes, isCaseSensitive))
      continue;

    if (!hasCustomResolutionHost) {
      if (singleFileHost == null) {
        singleFileHost = singleFileHosts.get(canonicalOldTarget);
        if (singleFileHost == null) {
          singleFileHost = createSingleFileModuleResolutionHost(oldTargetFilePath, fileSystemWrapper, isCaseSensitive);
          singleFileHosts.set(canonicalOldTarget, singleFileHost);
        }
      }
      if (
        !verifyOldPathsSubstitution(
          literalText,
          entry.pattern,
          sub.raw,
          oldTargetFilePath,
          canonicalOldTarget,
          oldImporterFilePath,
          oldResolutionMode,
          pathsBasePath,
          compilerOptions,
          singleFileHost,
          fileSystemWrapper,
          isCaseSensitive,
          verificationCache,
        )
      ) {
        continue;
      }
    }

    return { entry, matchedSubstitution: sub, matchedWildcard, matchedCandidateBasePath: candidateBasePath };
  }

  return undefined;
}

/** Matches TypeScript's `matchPatternOrExact`: exact keys take precedence, then longest wildcard prefix. */
function findBestMatchingPathsEntry(
  entries: ReadonlyArray<ParsedPathEntry>,
  moduleName: string,
): ParsedPathEntry | undefined {
  let bestWildcard: ParsedPathEntry | undefined;
  let longestPrefixLength = -1;

  for (const entry of entries) {
    if (!entry.hasWildcard) {
      if (entry.pattern === moduleName)
        return entry;
      continue;
    }

    if (
      entry.prefix.length > longestPrefixLength
      && moduleName.length >= entry.prefix.length + entry.suffix.length
      && moduleName.startsWith(entry.prefix)
      && moduleName.endsWith(entry.suffix)
    ) {
      longestPrefixLength = entry.prefix.length;
      bestWildcard = entry;
    }
  }

  return bestWildcard;
}

function doesCandidateBasePathMatchFile(
  candidateBasePath: StandardizedFilePath,
  targetFilePath: StandardizedFilePath,
  requiresDirectory: boolean,
  moduleSuffixes: ReadonlyArray<string> | undefined,
  isCaseSensitive: boolean,
) {
  const canonTarget = canonicalizePath(targetFilePath, isCaseSensitive);
  const canonCand = canonicalizePath(candidateBasePath, isCaseSensitive);
  if (!requiresDirectory && canonTarget === canonCand)
    return true;

  const suffixes = moduleSuffixes != null && moduleSuffixes.length > 0
    ? moduleSuffixes.map(s => canonicalizePath(s, isCaseSensitive))
    : EMPTY_SUFFIX_ARRAY;
  const canonTargetDir = canonicalizePath(FileUtils.getDirPath(targetFilePath), isCaseSensitive);
  const canonTargetBase = canonicalizePath(FileUtils.getBaseName(targetFilePath), isCaseSensitive);

  // direct file match (extensionless, mapped extension, moduleSuffixes, or arbitrary extension declaration)
  if (!requiresDirectory && canonTargetDir === canonicalizePath(FileUtils.getDirPath(candidateBasePath), isCaseSensitive)) {
    const canonCandBase = canonicalizePath(FileUtils.getBaseName(candidateBasePath), isCaseSensitive);

    for (const suffix of suffixes) {
      for (const ext of DIRECT_FILE_EXTENSIONS) {
        if (canonTargetBase === canonCandBase + suffix + ext)
          return true;
      }
    }

    const dotIndex = canonCandBase.lastIndexOf(".");
    if (dotIndex > 0) {
      const stem = canonCandBase.slice(0, dotIndex);
      const ext = canonCandBase.slice(dotIndex + 1);
      const extLower = ext.toLowerCase();

      for (const suffix of suffixes) {
        const suffixedStem = stem + suffix;
        if (
          canonTargetBase === `${suffixedStem}.d.${ext}.ts`
          || canonTargetBase === `${suffixedStem}.d.${ext}.mts`
          || canonTargetBase === `${suffixedStem}.d.${ext}.cts`
        ) {
          return true;
        }
      }

      const mappedExtensions = getMappedModuleExtensions(extLower);
      if (mappedExtensions != null) {
        for (const suffix of suffixes) {
          const suffixedStem = stem + suffix;
          for (const mappedExt of mappedExtensions) {
            if (canonTargetBase === suffixedStem + mappedExt)
              return true;
          }
        }
      }
    }
  }

  // directory index match
  if (canonTargetDir === canonCand) {
    for (const suffix of suffixes) {
      for (const ext of INDEX_FILE_EXTENSIONS) {
        if (canonTargetBase === `index${suffix}${ext}`)
          return true;
      }
    }
  }

  return false;
}

function verifyOldPathsSubstitution(
  literalText: string,
  pattern: string,
  rawSubstitution: string,
  oldTargetFilePath: StandardizedFilePath,
  canonicalOldTarget: string,
  oldImporterFilePath: StandardizedFilePath,
  oldResolutionMode: ts.ResolutionMode,
  pathsBasePath: StandardizedFilePath,
  compilerOptions: CompilerOptions,
  singleFileHost: ts.ModuleResolutionHost,
  fileSystemWrapper: TransactionalFileSystem,
  isCaseSensitive: boolean,
  verificationCache: Map<string, boolean>,
) {
  const moduleResolution = getEmitModuleResolutionKind(compilerOptions);
  const includeImporterDir = moduleResolution === ModuleResolutionKind.Classic
    || /(?:^|\/)node_modules(?:\/|$)/i.test(oldTargetFilePath);
  const cacheKey = `${oldResolutionMode ?? ""}\0${pattern}\0${rawSubstitution}\0${literalText}\0${canonicalOldTarget}${
    includeImporterDir ? `\0${canonicalizePath(FileUtils.getDirPath(oldImporterFilePath), isCaseSensitive)}` : ""
  }`;
  const cached = verificationCache.get(cacheKey);
  if (cached !== undefined)
    return cached;

  const singlePathOptions: CompilerOptions = {
    ...compilerOptions,
    paths: { [pattern]: [rawSubstitution] },
    pathsBasePath,
  };
  const resolved = resolveModuleSpecifierToFilePath(
    literalText,
    oldImporterFilePath,
    singlePathOptions,
    singleFileHost,
    fileSystemWrapper,
    oldResolutionMode,
    undefined,
  );
  const result = resolved != null && arePathsEqual(resolved, oldTargetFilePath, isCaseSensitive);
  verificationCache.set(cacheKey, result);
  return result;
}

function createSingleFileModuleResolutionHost(
  targetFilePath: StandardizedFilePath,
  fileSystemWrapper: TransactionalFileSystem,
  isCaseSensitive: boolean,
): ts.ModuleResolutionHost {
  const canonicalTargetPath = canonicalizePath(targetFilePath, isCaseSensitive);
  const existingDirs = new Set<string>();
  let currentDir = FileUtils.getDirPath(targetFilePath);
  while (true) {
    existingDirs.add(canonicalizePath(currentDir, isCaseSensitive));
    const parentDir = FileUtils.getDirPath(currentDir);
    if (parentDir === currentDir)
      break;
    currentDir = parentDir;
  }

  return {
    fileExists: fileName => canonicalizePath(fileSystemWrapper.getStandardizedAbsolutePath(fileName), isCaseSensitive) === canonicalTargetPath,
    directoryExists: dirName => existingDirs.has(canonicalizePath(fileSystemWrapper.getStandardizedAbsolutePath(dirName), isCaseSensitive)),
    // return undefined so package.json exports/imports cannot resolve during single-path verification
    readFile: () => undefined,
    getCurrentDirectory: () => fileSystemWrapper.getCurrentDirectory(),
  };
}

function analyzeOldSpecifierStyle(
  oldMatch: OldPathsMatch,
  oldTargetFilePath: StandardizedFilePath,
  moduleSuffixes: ReadonlyArray<string> | undefined,
  isCaseSensitive: boolean,
): OldSpecifierStyle {
  const wildcardText = oldMatch.matchedWildcard;
  const oldIndexDirPath = getIndexFileDirPath(oldTargetFilePath, moduleSuffixes, isCaseSensitive);
  const wasIndexFile = oldIndexDirPath != null;
  const wasCollapsedIndexDir = oldIndexDirPath != null
    && arePathsEqual(oldMatch.matchedCandidateBasePath, oldIndexDirPath, isCaseSensitive);
  const oldLiteralExt = wildcardText != null ? /\.([cm]?[jt]sx?|json)$/i.exec(wildcardText)?.[0] : undefined;
  const wildcardBeforeExt = oldLiteralExt != null && wildcardText != null
    ? wildcardText.slice(0, wildcardText.length - oldLiteralExt.length)
    : undefined;
  const oldStem = ModuleUtils.removeFileExtension(FileUtils.getBaseName(oldTargetFilePath));
  const canonOldStem = canonicalizePath(oldStem, isCaseSensitive);
  const isExplicitIndexPath = (text: string) => {
    const lastSlash = text.lastIndexOf("/");
    const lastSegment = lastSlash === -1 ? text : text.slice(lastSlash + 1);
    return lastSegment.toLowerCase() === "index"
      || canonicalizePath(lastSegment, isCaseSensitive) === canonOldStem;
  };
  // collapsed directory index specifiers cannot have an explicit file extension (ex. `foo.js` -> `foo.js/index.ts`)
  const isIndexDirExtension = wasCollapsedIndexDir && wildcardBeforeExt != null;
  const hadExplicitExtension = oldLiteralExt != null
    && !isIndexDirExtension
    && !isExtensionPartOfFilePath(oldTargetFilePath, wildcardText!, oldLiteralExt);
  const usedTsExtension = hadExplicitExtension && /\.[cm]?tsx?$/i.test(oldLiteralExt!);

  let includedExplicitIndex = false;
  let omittedModuleSuffix: string | undefined;

  if (wildcardText != null) {
    const wildcardWithoutExt = hadExplicitExtension ? wildcardBeforeExt! : wildcardText;
    includedExplicitIndex = wasIndexFile && !wasCollapsedIndexDir && isExplicitIndexPath(wildcardWithoutExt);

    if (moduleSuffixes != null && moduleSuffixes.length > 0) {
      const canonWildcardWithoutExt = canonicalizePath(wildcardWithoutExt, isCaseSensitive);
      for (const suffix of moduleSuffixes) {
        if (suffix.length === 0)
          continue;
        const canonSuffix = canonicalizePath(suffix, isCaseSensitive);
        if (canonOldStem.endsWith(canonSuffix) && !canonWildcardWithoutExt.endsWith(canonSuffix)) {
          omittedModuleSuffix = suffix;
          break;
        }
      }
    }
  }

  return {
    hadExplicitExtension,
    usedTsExtension,
    wasIndexFile,
    includedExplicitIndex,
    omittedModuleSuffix,
  };
}

function findCandidateInEntry(
  allEntries: ReadonlyArray<ParsedPathEntry>,
  entry: ParsedPathEntry,
  preferredSubstitution: ParsedPathSubstitution,
  oldLiteralText: string,
  newTargetFilePath: StandardizedFilePath,
  oldStyle: OldSpecifierStyle,
  extensionRequired: boolean,
  compilerOptions: CompilerOptions,
  isCaseSensitive: boolean,
  resolveCandidate: (specifier: string) => StandardizedFilePath | undefined,
): { verifiedSpecifier?: string; unverifiedSpecifier?: string } {
  const orderedSubstitutions = [
    preferredSubstitution,
    ...entry.substitutions.filter(s => s !== preferredSubstitution),
  ];

  let unverifiedSpecifier: string | undefined;
  const testedSpecifiers = new Set<string>();

  for (const sub of orderedSubstitutions) {
    const targetPathForms = getTargetPathForms(
      newTargetFilePath,
      sub,
      oldStyle,
      extensionRequired,
      compilerOptions,
      isCaseSensitive,
    );

    for (const candidatePath of targetPathForms) {
      const match = matchSubstitutionToSpecifier(
        entry,
        sub,
        candidatePath,
        oldLiteralText,
        isCaseSensitive,
      );
      if (match == null || testedSpecifiers.has(match.specifier))
        continue;
      testedSpecifiers.add(match.specifier);

      // reject candidates intercepted by a more specific paths pattern
      if (findBestMatchingPathsEntry(allEntries, match.specifier) !== entry)
        continue;

      const resolvedPath = resolveCandidate(match.specifier);
      if (resolvedPath != null) {
        if (arePathsEqual(resolvedPath, newTargetFilePath, isCaseSensitive))
          return { verifiedSpecifier: match.specifier };
        // shadowed by another file (e.g. an earlier fallback substitution)
        continue;
      }

      if (unverifiedSpecifier == null)
        unverifiedSpecifier = match.specifier;
    }
  }

  return { unverifiedSpecifier };
}

function collectCandidatesInOtherEntries(
  allEntries: ReadonlyArray<ParsedPathEntry>,
  excludedEntry: ParsedPathEntry,
  newTargetFilePath: StandardizedFilePath,
  oldStyle: OldSpecifierStyle,
  extensionRequired: boolean,
  compilerOptions: CompilerOptions,
  isCaseSensitive: boolean,
): RankedCandidateGroup[] {
  const groups: RankedCandidateGroup[] = [];

  for (const entry of allEntries) {
    if (entry === excludedEntry)
      continue;

    for (let subIndex = 0; subIndex < entry.substitutions.length; subIndex++) {
      const sub = entry.substitutions[subIndex];
      // skip wildcard entries with non-wildcard substitutions since no wildcard text can be derived
      if (entry.hasWildcard && !sub.hasWildcard)
        continue;

      const targetPathForms = getTargetPathForms(
        newTargetFilePath,
        sub,
        oldStyle,
        extensionRequired,
        compilerOptions,
        isCaseSensitive,
      );

      const specifiers: string[] = [];
      let bestMatchedStarLength = Number.POSITIVE_INFINITY;

      for (const candidatePath of targetPathForms) {
        const match = matchSubstitutionToSpecifier(
          entry,
          sub,
          candidatePath,
          undefined,
          isCaseSensitive,
        );
        if (match == null)
          continue;

        if (findBestMatchingPathsEntry(allEntries, match.specifier) !== entry)
          continue;

        if (!specifiers.includes(match.specifier))
          specifiers.push(match.specifier);
        if (match.matchedStarLength < bestMatchedStarLength)
          bestMatchedStarLength = match.matchedStarLength;
      }

      if (specifiers.length > 0) {
        groups.push({
          specifiers,
          isExact: !entry.hasWildcard,
          matchedStarLength: bestMatchedStarLength,
          subFixedLength: sub.prefix.length + sub.suffix.length,
          patternFixedLength: entry.prefix.length + entry.suffix.length,
          entryOrder: entry.order,
          substitutionOrder: subIndex,
        });
      }
    }
  }

  return groups;
}

function matchSubstitutionToSpecifier(
  entry: ParsedPathEntry,
  sub: ParsedPathSubstitution,
  candidatePath: string,
  fallbackLiteralTextForFixedSub: string | undefined,
  isCaseSensitive: boolean,
): { specifier: string; matchedStarLength: number } | undefined {
  const allowLeadingSlash = entry.pattern.startsWith("/");
  if (!sub.hasWildcard) {
    if (!arePathsEqual(candidatePath, sub.prefix, isCaseSensitive))
      return undefined;
    const specifier = entry.hasWildcard ? fallbackLiteralTextForFixedSub : entry.pattern;
    return isValidPathsModuleSpecifier(specifier, allowLeadingSlash) ? { specifier, matchedStarLength: 0 } : undefined;
  }

  if (candidatePath.length < sub.prefix.length + sub.suffix.length)
    return undefined;

  const prefixSlice = candidatePath.slice(0, sub.prefix.length);
  const suffixSlice = sub.suffix.length > 0 ? candidatePath.slice(candidatePath.length - sub.suffix.length) : "";
  if (
    canonicalizePath(prefixSlice, isCaseSensitive) !== sub.canonicalPrefix
    || canonicalizePath(suffixSlice, isCaseSensitive) !== sub.canonicalSuffix
  ) {
    return undefined;
  }

  const matchedStar = candidatePath.slice(sub.prefix.length, candidatePath.length - sub.suffix.length);
  // typescript never substitutes `*` when the matched wildcard is empty
  if (matchedStar.length === 0)
    return undefined;

  const specifier = entry.prefix + matchedStar + entry.suffix;
  return isValidPathsModuleSpecifier(specifier, allowLeadingSlash) ? { specifier, matchedStarLength: matchedStar.length } : undefined;
}

function isValidPathsModuleSpecifier(specifier: string | undefined, allowLeadingSlash: boolean): specifier is string {
  if (specifier == null || specifier.length === 0 || isRelativeModuleSpecifier(specifier))
    return false;
  if (FileUtils.pathIsAbsolute(specifier))
    return allowLeadingSlash && specifier.startsWith("/");
  return true;
}

function compareCandidateGroups(a: RankedCandidateGroup, b: RankedCandidateGroup) {
  if (a.isExact !== b.isExact)
    return a.isExact ? -1 : 1;
  if (a.matchedStarLength !== b.matchedStarLength)
    return a.matchedStarLength - b.matchedStarLength;
  if (a.subFixedLength !== b.subFixedLength)
    return b.subFixedLength - a.subFixedLength;
  if (a.patternFixedLength !== b.patternFixedLength)
    return b.patternFixedLength - a.patternFixedLength;
  if (a.entryOrder !== b.entryOrder)
    return a.entryOrder - b.entryOrder;
  return a.substitutionOrder - b.substitutionOrder;
}

function getTargetPathForms(
  newTargetFilePath: StandardizedFilePath,
  sub: ParsedPathSubstitution,
  oldStyle: OldSpecifierStyle,
  extensionRequired: boolean,
  compilerOptions: CompilerOptions,
  isCaseSensitive: boolean,
): string[] {
  const forms: string[] = [];
  const addForm = (path: string | undefined) => {
    if (path != null && !forms.includes(path))
      forms.push(path);
  };
  const addForms = (paths: ReadonlyArray<string>) => {
    for (const path of paths)
      addForm(path);
  };

  const collapsedIndexDirPath = getIndexFileDirPath(newTargetFilePath, compilerOptions.moduleSuffixes, isCaseSensitive);
  if (sub.requiresDirectory) {
    addForm(collapsedIndexDirPath);
    return forms;
  }

  const extensionlessPath = ModuleUtils.removeFileExtension(newTargetFilePath);
  const suffixStrippedExtensionlessPaths = getSuffixStrippedPaths(
    extensionlessPath,
    compilerOptions.moduleSuffixes,
    isCaseSensitive,
  );
  const preferSuffixStripped = oldStyle.omittedModuleSuffix != null;
  const orderedExtensionlessPaths = preferSuffixStripped
    ? [...suffixStrippedExtensionlessPaths, extensionlessPath]
    : [extensionlessPath, ...suffixStrippedExtensionlessPaths];

  const getExplicitExtensionForms = (useTsExtension: boolean) =>
    orderedExtensionlessPaths.map(basePath => getPathWithExplicitExtension(newTargetFilePath, basePath, useTsExtension, compilerOptions));

  if (sub.hasExplicitExtension) {
    const actualExt = newTargetFilePath.slice(extensionlessPath.length);
    addForm(newTargetFilePath);
    for (const stripped of suffixStrippedExtensionlessPaths)
      addForm(stripped + actualExt);
    addForms(getExplicitExtensionForms(oldStyle.usedTsExtension));
    addForms(getExplicitExtensionForms(false));
    if (/\.tsx$/i.test(newTargetFilePath)) {
      for (const basePath of orderedExtensionlessPaths)
        addForm(basePath + ".jsx");
    }
    return forms;
  }

  const moduleResolution = getEmitModuleResolutionKind(compilerOptions);
  const explicitExtensionForms = getExplicitExtensionForms(oldStyle.usedTsExtension);

  if (oldStyle.hadExplicitExtension) {
    addForms(explicitExtensionForms);
    if (!sub.hasWildcard || sub.suffix.length > 0) {
      addForms(orderedExtensionlessPaths);
      addForm(collapsedIndexDirPath);
    }
    return forms;
  }

  if (collapsedIndexDirPath != null) {
    const preferCollapsedIndex = oldStyle.wasIndexFile
      ? !oldStyle.includedExplicitIndex
      : moduleResolution === ModuleResolutionKind.Node10;
    if (preferCollapsedIndex) {
      addForm(collapsedIndexDirPath);
      addForms(orderedExtensionlessPaths);
    } else {
      addForms(orderedExtensionlessPaths);
      addForm(collapsedIndexDirPath);
    }
  } else {
    addForms(orderedExtensionlessPaths);
  }

  if (extensionRequired || doesTargetExtensionRequireExplicitSpecifier(newTargetFilePath))
    addForms(explicitExtensionForms);

  return forms;
}

function getSuffixStrippedPaths(
  extensionlessPath: string,
  moduleSuffixes: ReadonlyArray<string> | undefined,
  isCaseSensitive: boolean,
): string[] {
  if (moduleSuffixes == null || moduleSuffixes.length === 0)
    return [];

  const result: string[] = [];
  const baseName = FileUtils.getBaseName(extensionlessPath as StandardizedFilePath);
  const canonBase = canonicalizePath(baseName, isCaseSensitive);
  for (const suffix of moduleSuffixes) {
    if (suffix.length === 0)
      continue;
    const canonSuffix = canonicalizePath(suffix, isCaseSensitive);
    if (canonBase.endsWith(canonSuffix) && baseName.length > suffix.length) {
      const stripped = extensionlessPath.slice(0, extensionlessPath.length - suffix.length);
      if (!result.includes(stripped))
        result.push(stripped);
    }
  }
  return result;
}

function getPathWithExplicitExtension(
  newTargetFilePath: StandardizedFilePath,
  basePathWithoutExt: string,
  usedTsExtension: boolean,
  compilerOptions: CompilerOptions,
) {
  const outputExtension = ModuleUtils.getModuleSpecifierExtension(newTargetFilePath, compilerOptions);
  if (outputExtension == null)
    return basePathWithoutExt;
  const isDeclarationFile = /\.d\.[cm]?ts$/i.test(newTargetFilePath);
  const actualExtension = newTargetFilePath.slice(ModuleUtils.removeFileExtension(newTargetFilePath).length);
  return basePathWithoutExt + (usedTsExtension && !isDeclarationFile ? actualExtension : outputExtension);
}

function doesTargetExtensionRequireExplicitSpecifier(filePath: StandardizedFilePath) {
  return /\.(d\.[cm]ts|[cm][jt]s|json)$/i.test(filePath);
}

function getRelativeFallbackSpecifiers(
  importer: SourceFile,
  target: SourceFile,
  oldStyle: OldSpecifierStyle,
  extensionRequired: boolean,
  compilerOptions: CompilerOptions,
  isCaseSensitive: boolean,
): string[] {
  const directory = importer.getDirectory();
  const baseSpecifier = directory.getRelativePathAsModuleSpecifierTo(target);
  const targetPath = target.getFilePath();
  const rawRelativeNoExt = ModuleUtils.removeFileExtension(directory.getRelativePathTo(target));
  const explicitSpecifier = rawRelativeNoExt.startsWith("../") ? rawRelativeNoExt : `./${rawRelativeNoExt}`;
  const isCollapsedNode10Index = baseSpecifier !== explicitSpecifier;

  const strippedSpecifiers = getSuffixStrippedPaths(explicitSpecifier, compilerOptions.moduleSuffixes, isCaseSensitive);
  const preferStripped = oldStyle.omittedModuleSuffix != null
    || (compilerOptions.moduleSuffixes != null && compilerOptions.moduleSuffixes.length > 0 && !compilerOptions.moduleSuffixes.includes(""));
  const explicitBaseForms = preferStripped
    ? [...strippedSpecifiers, explicitSpecifier]
    : [explicitSpecifier, ...strippedSpecifiers];

  const outputExtension = ModuleUtils.getModuleSpecifierExtension(targetPath, compilerOptions);
  const isDeclarationFile = /\.d\.[cm]?ts$/i.test(targetPath);
  const actualExtension = targetPath.slice(ModuleUtils.removeFileExtension(targetPath).length);
  const extToAppend = outputExtension != null
    ? (oldStyle.usedTsExtension && !isDeclarationFile ? actualExtension : outputExtension)
    : undefined;

  const explicitWithExtForms = extToAppend != null ? explicitBaseForms.map(spec => spec + extToAppend) : explicitBaseForms;
  const preferExtension = oldStyle.hadExplicitExtension || extensionRequired || doesTargetExtensionRequireExplicitSpecifier(targetPath);
  const orderedExplicitForms = preferExtension
    ? [...explicitWithExtForms, ...explicitBaseForms]
    : [...explicitBaseForms, ...explicitWithExtForms];

  let ordered: string[];
  if (isCollapsedNode10Index) {
    // keep explicit index candidates available so shadowed directory indexes still resolve to the target
    const preferCollapsedIndex = !preferExtension && !(oldStyle.wasIndexFile && oldStyle.includedExplicitIndex);
    ordered = preferCollapsedIndex
      ? [baseSpecifier, ...orderedExplicitForms]
      : [...orderedExplicitForms, baseSpecifier];
  } else {
    ordered = orderedExplicitForms;
  }

  const result: string[] = [];
  for (const spec of ordered) {
    if (!result.includes(spec))
      result.push(spec);
  }
  return result;
}

function resolvePathAgainstBase(
  baseDir: StandardizedFilePath,
  standardizedPath: string,
  fileSystemWrapper: TransactionalFileSystem,
): StandardizedFilePath {
  // join relative paths against baseDir since FileUtils.getStandardizedAbsolutePath treats "./" as cwd-relative
  const joined = FileUtils.pathIsAbsolute(standardizedPath)
    ? standardizedPath
    : FileUtils.pathJoin(baseDir, standardizedPath);
  return fileSystemWrapper.getStandardizedAbsolutePath(joined);
}

function createMoveAwareModuleResolutionHost(
  context: ProjectContext,
  movedFileOldInfos: ReadonlyMap<SourceFile, MovedFileOldInfo>,
  isCaseSensitive: boolean,
): ts.ModuleResolutionHost {
  const baseHost = context.getModuleResolutionHost();
  if (movedFileOldInfos.size === 0)
    return baseHost;

  const canonicalOldPaths = new Set<string>();
  for (const { oldFilePath } of movedFileOldInfos.values())
    canonicalOldPaths.add(canonicalizePath(oldFilePath, isCaseSensitive));

  const { compilerFactory, fileSystemWrapper } = context;
  const isStaleMovedDiskPath = (filePath: StandardizedFilePath) =>
    !compilerFactory.containsSourceFileAtPath(filePath)
    && canonicalOldPaths.has(canonicalizePath(filePath, isCaseSensitive));

  return {
    ...baseHost,
    fileExists: fileName => {
      const filePath = fileSystemWrapper.getStandardizedAbsolutePath(fileName);
      if (compilerFactory.containsSourceFileAtPath(filePath))
        return true;
      // hide pre-move disk paths during moveImmediately before the file system rename runs
      if (isStaleMovedDiskPath(filePath))
        return false;
      return baseHost.fileExists(fileName);
    },
    readFile: fileName => {
      const filePath = fileSystemWrapper.getStandardizedAbsolutePath(fileName);
      if (isStaleMovedDiskPath(filePath))
        return undefined;
      return baseHost.readFile(fileName);
    },
  };
}

function resolveModuleSpecifierToFilePath(
  specifier: string,
  containingFile: StandardizedFilePath,
  compilerOptions: CompilerOptions,
  moduleResolutionHost: ts.ModuleResolutionHost,
  fileSystemWrapper: TransactionalFileSystem,
  resolutionMode: ts.ResolutionMode,
  moduleResolutionCache: ts.ModuleResolutionCache | undefined,
): StandardizedFilePath | undefined {
  const resolved = ts.resolveModuleName(
    specifier,
    containingFile,
    compilerOptions,
    moduleResolutionHost,
    moduleResolutionCache,
    undefined,
    resolutionMode,
  ).resolvedModule;
  if (resolved == null)
    return undefined;
  return fileSystemWrapper.getStandardizedAbsolutePath(resolved.resolvedFileName);
}

function getResolutionModeForLiteral(
  sourceFile: SourceFile,
  literal: StringLiteral,
  compilerOptions: CompilerOptions,
  moduleResolutionHost: ts.ModuleResolutionHost,
  isCaseSensitive: boolean,
  packageJsonScopeCache: Map<string, PackageJsonScope | null>,
  _packageJsonInfoCache: ts.PackageJsonInfoCache | undefined,
  overrideFileInfo?: { filePath: StandardizedFilePath; impliedNodeFormat: ts.ResolutionMode; packageJsonScope?: unknown },
): ts.ResolutionMode {
  const effectiveFilePath = overrideFileInfo?.filePath ?? sourceFile.getFilePath();
  const explicitMode = getExplicitResolutionModeForUsage(literal.compilerNode);
  if (explicitMode != null)
    return explicitMode;

  const moduleResolution = getEmitModuleResolutionKind(compilerOptions);
  if (moduleResolution !== ModuleResolutionKind.Node16 && moduleResolution !== ModuleResolutionKind.NodeNext) {
    const moduleKind = compilerOptions.module;
    if (moduleKind == null || moduleKind < ts.ModuleKind.Node16 || moduleKind > ts.ModuleKind.NodeNext)
      return undefined;
  }

  const syntacticMode = getSyntacticResolutionModeForUsage(literal.compilerNode);
  if (syntacticMode != null)
    return syntacticMode;

  if (overrideFileInfo?.impliedNodeFormat != null)
    return overrideFileInfo.impliedNodeFormat;

  return getImpliedNodeFormatForPath(effectiveFilePath, moduleResolutionHost, isCaseSensitive, packageJsonScopeCache);
}

function getExplicitResolutionModeForUsage(literal: ts.StringLiteral): ts.ResolutionMode {
  const parent = literal.parent;
  if (parent == null)
    return undefined;

  // import("...", { with: { "resolution-mode": "import" | "require" } })
  if (ts.isCallExpression(parent) && parent.expression.kind === ts.SyntaxKind.ImportKeyword && parent.arguments[0] === literal) {
    const optionsArg = parent.arguments[1];
    if (optionsArg != null && ts.isObjectLiteralExpression(optionsArg)) {
      const attrsProp = optionsArg.properties.find(p =>
        ts.isPropertyAssignment(p) && getPropertyNameText(p.name) === "with"
      );
      if (attrsProp != null && ts.isPropertyAssignment(attrsProp) && ts.isObjectLiteralExpression(attrsProp.initializer)) {
        const modeProp = attrsProp.initializer.properties.find(p =>
          ts.isPropertyAssignment(p) && getPropertyNameText(p.name) === "resolution-mode"
        );
        if (modeProp != null && ts.isPropertyAssignment(modeProp) && ts.isStringLiteral(modeProp.initializer))
          return parseResolutionModeValue(modeProp.initializer.text);
      }
    }
    return undefined;
  }

  // import type ... from "..." with { "resolution-mode": "import" | "require" }
  // export type ... from "..." with { "resolution-mode": "import" | "require" }
  if (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent))
    return getResolutionModeFromImportAttributes(parent.attributes);

  // type T = import("...", { with: { "resolution-mode": "import" | "require" } })
  if (ts.isLiteralTypeNode(parent) && parent.parent != null && ts.isImportTypeNode(parent.parent))
    return getResolutionModeFromImportAttributes(parent.parent.attributes);

  return undefined;
}

function getResolutionModeFromImportAttributes(attributes: ts.ImportAttributes | undefined): ts.ResolutionMode {
  if (attributes == null)
    return undefined;
  for (const attr of attributes.attributes) {
    if (getPropertyNameText(attr.name) === "resolution-mode" && ts.isStringLiteral(attr.value))
      return parseResolutionModeValue(attr.value.text);
  }
  return undefined;
}

function getPropertyNameText(name: ts.Node): string | undefined {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name))
    return name.text;
  return undefined;
}

function parseResolutionModeValue(text: string): ts.ResolutionMode {
  if (text === "import")
    return ts.ModuleKind.ESNext;
  if (text === "require")
    return ts.ModuleKind.CommonJS;
  return undefined;
}

function getSyntacticResolutionModeForUsage(literal: ts.StringLiteral): ts.ResolutionMode {
  const parent = literal.parent;
  if (parent == null)
    return undefined;
  if (ts.isExternalModuleReference(parent))
    return ts.ModuleKind.CommonJS;
  if (ts.isCallExpression(parent) && parent.arguments[0] === literal) {
    if (parent.expression.kind === ts.SyntaxKind.ImportKeyword)
      return ts.ModuleKind.ESNext;
    if (ts.isIdentifier(parent.expression) && parent.expression.text === "require")
      return ts.ModuleKind.CommonJS;
  }
  return undefined;
}

function getImpliedNodeFormatForPath(
  filePath: StandardizedFilePath,
  moduleResolutionHost: ts.ModuleResolutionHost,
  isCaseSensitive: boolean,
  packageJsonScopeCache: Map<string, PackageJsonScope | null>,
): ts.ResolutionMode {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".d.mts") || lower.endsWith(".mts") || lower.endsWith(".mjs"))
    return ts.ModuleKind.ESNext;
  if (lower.endsWith(".d.cts") || lower.endsWith(".cts") || lower.endsWith(".cjs"))
    return ts.ModuleKind.CommonJS;
  if (lower.endsWith(".d.ts") || lower.endsWith(".ts") || lower.endsWith(".tsx") || lower.endsWith(".js") || lower.endsWith(".jsx")) {
    const scope = lookupPackageJsonScope(filePath, moduleResolutionHost, isCaseSensitive, packageJsonScopeCache);
    return scope?.contents.packageJsonContent.type === "module" ? ts.ModuleKind.ESNext : ts.ModuleKind.CommonJS;
  }
  return undefined;
}

function lookupPackageJsonScope(
  filePath: StandardizedFilePath,
  moduleResolutionHost: ts.ModuleResolutionHost,
  isCaseSensitive: boolean,
  cache: Map<string, PackageJsonScope | null>,
): PackageJsonScope | undefined {
  let dir = FileUtils.getDirPath(filePath);
  const visited: string[] = [];
  let found: PackageJsonScope | null = null;

  while (true) {
    const canonDir = canonicalizePath(dir, isCaseSensitive);
    if (cache.has(canonDir)) {
      found = cache.get(canonDir)!;
      break;
    }
    visited.push(canonDir);

    const pkgPath = FileUtils.pathJoin(dir, "package.json") as StandardizedFilePath;
    if (moduleResolutionHost.fileExists(pkgPath)) {
      const text = moduleResolutionHost.readFile(pkgPath);
      let packageJsonContent: Record<string, unknown> = {};
      if (text != null) {
        try {
          const parsed = JSON.parse(text);
          if (parsed != null && typeof parsed === "object")
            packageJsonContent = parsed as Record<string, unknown>;
        } catch {
          // malformed package.json stops the scope search with empty content, matching typescript
        }
      }
      found = { packageDirectory: dir, contents: { packageJsonContent } };
      break;
    }

    const parent = FileUtils.getDirPath(dir);
    if (parent === dir)
      break;
    dir = parent;
  }

  for (const canonDir of visited)
    cache.set(canonDir, found);
  return found ?? undefined;
}

function isModuleSpecifierExtensionRequired(
  compilerOptions: CompilerOptions,
  resolutionMode: ts.ResolutionMode,
) {
  const moduleResolution = getEmitModuleResolutionKind(compilerOptions);
  return (moduleResolution === ModuleResolutionKind.Node16 || moduleResolution === ModuleResolutionKind.NodeNext)
    && resolutionMode === ts.ModuleKind.ESNext;
}

function isRelativeModuleSpecifier(text: string) {
  return text.startsWith("./") || text.startsWith("../") || text === "." || text === "..";
}

function isExtensionPartOfFilePath(targetFilePath: StandardizedFilePath, literalText: string, literalExtension: string) {
  const extension = literalExtension.toLowerCase();
  const targetName = ModuleUtils.removeFileExtension(FileUtils.getBaseName(targetFilePath)).toLowerCase();
  const literalName = literalText.slice(0, literalText.length - extension.length).toLowerCase();
  return targetName.endsWith(extension) && !literalName.endsWith(extension);
}

function hasKnownModuleExtension(pathText: string) {
  return /\.d\.[^/.]+\.[cm]?ts$|\.d\.[cm]?ts$|\.([cm]?[jt]sx?|json)$/i.test(pathText);
}

function getIndexFileDirPath(
  filePath: StandardizedFilePath,
  moduleSuffixes: ReadonlyArray<string> | undefined,
  isCaseSensitive: boolean,
): StandardizedFilePath | undefined {
  const ext = ModuleUtils.getModuleFileExtension(filePath);
  if (!INDEX_FILE_EXTENSIONS.includes(ext))
    return undefined;

  const baseName = FileUtils.getBaseName(filePath);
  const stem = baseName.slice(0, baseName.length - ext.length);
  const stemLower = stem.toLowerCase();
  if (stemLower === "index")
    return FileUtils.getDirPath(filePath);

  if (moduleSuffixes != null && moduleSuffixes.length > 0) {
    const canonStem = canonicalizePath(stem, isCaseSensitive);
    for (const suffix of moduleSuffixes) {
      if (suffix.length === 0)
        continue;
      const canonSuffix = canonicalizePath(suffix, isCaseSensitive);
      if (canonStem.endsWith(canonSuffix) && stem.slice(0, stem.length - suffix.length).toLowerCase() === "index")
        return FileUtils.getDirPath(filePath);
    }
  }

  return undefined;
}

const EMPTY_SUFFIX_ARRAY: ReadonlyArray<string> = [""];
const MAPPED_JS_EXTENSIONS: ReadonlyArray<string> = [".ts", ".tsx", ".d.ts", ".js", ".jsx"];
const MAPPED_JSX_EXTENSIONS: ReadonlyArray<string> = [".tsx", ".ts", ".d.ts", ".jsx"];
const MAPPED_MJS_EXTENSIONS: ReadonlyArray<string> = [".mts", ".d.mts", ".mjs"];
const MAPPED_CJS_EXTENSIONS: ReadonlyArray<string> = [".cts", ".d.cts", ".cjs"];
const MAPPED_TS_EXTENSIONS: ReadonlyArray<string> = [".ts", ".d.ts"];
const MAPPED_TSX_EXTENSIONS: ReadonlyArray<string> = [".tsx", ".d.ts"];
const MAPPED_MTS_EXTENSIONS: ReadonlyArray<string> = [".mts", ".d.mts"];
const MAPPED_CTS_EXTENSIONS: ReadonlyArray<string> = [".cts", ".d.cts"];
const MAPPED_JSON_EXTENSIONS: ReadonlyArray<string> = [".json"];

function getMappedModuleExtensions(ext: string): ReadonlyArray<string> | undefined {
  switch (ext) {
    case "js":
      return MAPPED_JS_EXTENSIONS;
    case "jsx":
      return MAPPED_JSX_EXTENSIONS;
    case "mjs":
      return MAPPED_MJS_EXTENSIONS;
    case "cjs":
      return MAPPED_CJS_EXTENSIONS;
    case "ts":
      return MAPPED_TS_EXTENSIONS;
    case "tsx":
      return MAPPED_TSX_EXTENSIONS;
    case "mts":
      return MAPPED_MTS_EXTENSIONS;
    case "cts":
      return MAPPED_CTS_EXTENSIONS;
    case "json":
      return MAPPED_JSON_EXTENSIONS;
    default:
      return undefined;
  }
}

function arePathsEqual(a: string, b: string, isCaseSensitive: boolean) {
  return isCaseSensitive ? a === b : a.toLowerCase() === b.toLowerCase();
}

function canonicalizePath(pathText: string, isCaseSensitive: boolean) {
  return isCaseSensitive ? pathText : pathText.toLowerCase();
}
