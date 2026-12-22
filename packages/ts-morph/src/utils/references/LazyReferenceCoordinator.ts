import {
  CompilerOptions,
  FileUtils,
  getEmitModuleResolutionKind,
  getNormalizedCompilerOptions,
  isCompilerOwnedPath,
  ModuleResolutionKind,
  StandardizedFilePath,
  TransactionalFileSystem,
  ts,
} from "@ts-morph/common";
import { SourceFile, StringLiteral } from "../../compiler";
import { ProjectContext } from "../../ProjectContext";
import { ModuleUtils } from "../compiler";

export interface MovedSourceFileInfo {
  sourceFile: SourceFile;
  oldFilePath: StandardizedFilePath;
  oldDirPath: StandardizedFilePath;
  oldExt: string;
  oldImpliedNodeFormat: ts.ModuleKind | undefined;
}

interface PackageJsonExportsInfo {
  name: string | undefined;
  hasExports: boolean;
}

interface UnresolvedIndexEntry {
  fileStemKeys: string[];
  targetDirKeys: string[];
  classicStemKeys: string[];
  hasNodeModules: boolean;
  alwaysCheck: boolean;
}

/**
 * Updates all the source file's reference containers.
 */
export class LazyReferenceCoordinator {
  readonly #context: ProjectContext;
  readonly #dirtySourceFiles = new Set<SourceFile>();
  readonly #unresolvedIndexBySourceFile = new Map<SourceFile, UnresolvedIndexEntry>();
  readonly #unresolvedByFileStem = new Map<string, Set<SourceFile>>();
  readonly #unresolvedByTargetDir = new Map<string, Set<SourceFile>>();
  readonly #unresolvedByClassicStem = new Map<string, Set<SourceFile>>();
  readonly #unresolvedNodeModules = new Set<SourceFile>();
  readonly #unresolvedAlwaysCheck = new Set<SourceFile>();
  // tracks per-file progress in #addedFilePaths when refreshSourceFileIfDirty runs before refreshDirtySourceFiles
  readonly #perFileCheckedIndex = new Map<SourceFile, number>();
  readonly #addedFilePaths: StandardizedFilePath[] = [];
  readonly #onSourceFileModified: (sourceFile: SourceFile) => void;
  #suppressedMoveModificationSourceFile: SourceFile | undefined;

  constructor(context: ProjectContext) {
    this.#context = context;
    const factory = context.compilerFactory;

    this.#onSourceFileModified = (sourceFile: SourceFile) => {
      if (this.#suppressedMoveModificationSourceFile === sourceFile) {
        // suppress only the single expected edit for this file so listener-triggered edits are still tracked
        this.#suppressedMoveModificationSourceFile = undefined;
        return;
      }
      if (!sourceFile.wasForgotten()) {
        this.#dirtySourceFiles.add(sourceFile);
        const isCaseSensitive = this.#context.fileSystemWrapper.getFileSystem().isCaseSensitive?.() ?? true;
        const filePath = sourceFile.getFilePath();
        if (isPackageJsonFilePath(filePath, isCaseSensitive))
          this.#recordAddedFilePath(filePath);
      }
    };

    factory.onSourceFileAdded(sourceFile => {
      if (!isCompilerOwnedPath(sourceFile.getFilePath())) {
        this.#dirtySourceFiles.add(sourceFile);
        sourceFile.onModified(this.#onSourceFileModified);
      }
      this.#recordAddedFilePath(sourceFile.getFilePath());
    });
    factory.onSourceFileRemoved(sourceFile => {
      sourceFile._referenceContainer.clearForRemoval();
      this.#dirtySourceFiles.delete(sourceFile);
      this.unregisterUnresolvedSourceFile(sourceFile);
      sourceFile.onModified(this.#onSourceFileModified, false);
    });
    factory.onSourceFileMoved(sourceFile => {
      this.#recordAddedFilePath(sourceFile.getFilePath());
    });
  }

  refreshDirtySourceFiles() {
    while (this.#dirtySourceFiles.size > 0 || (this.#addedFilePaths.length > 0 && this.#unresolvedIndexBySourceFile.size > 0)) {
      this.#refreshAllDirtySourceFiles();

      if (this.#addedFilePaths.length > 0 && this.#unresolvedIndexBySourceFile.size > 0) {
        const addedPaths = this.#addedFilePaths.slice();
        const checkedByFile = this.#perFileCheckedIndex.size > 0 ? new Map(this.#perFileCheckedIndex) : EMPTY_CHECKED_MAP;
        this.#addedFilePaths.length = 0;
        this.#perFileCheckedIndex.clear();

        const candidates = this.#collectUnresolvedCandidatesForPaths(addedPaths, checkedByFile);
        if (candidates.size > 0) {
          let packageJsonCache: Map<StandardizedFilePath, PackageJsonExportsInfo | undefined> | undefined;
          for (const [sourceFile, matchingPaths] of candidates) {
            if (sourceFile.wasForgotten()) {
              this.unregisterUnresolvedSourceFile(sourceFile);
              continue;
            }
            packageJsonCache ??= new Map();
            this.#resolveUnresolvedForSourceFile(sourceFile, matchingPaths, packageJsonCache);
          }
        }
      }
    }
  }

  refreshSourceFileIfDirty(sourceFile: SourceFile) {
    if (this.#dirtySourceFiles.has(sourceFile)) {
      this.#dirtySourceFiles.delete(sourceFile);
      if (!sourceFile.wasForgotten())
        sourceFile._referenceContainer.refresh();
      return;
    }

    if (!this.#unresolvedIndexBySourceFile.has(sourceFile) || this.#addedFilePaths.length === 0)
      return;

    const checkedIndex = this.#perFileCheckedIndex.get(sourceFile) ?? 0;
    const currentAddedLength = this.#addedFilePaths.length;
    if (checkedIndex >= currentAddedLength)
      return;

    this.#perFileCheckedIndex.set(sourceFile, currentAddedLength);
    const pendingPaths = this.#addedFilePaths.slice(checkedIndex, currentAddedLength);
    const packageJsonCache = new Map<StandardizedFilePath, PackageJsonExportsInfo | undefined>();
    this.#resolveUnresolvedForSourceFile(sourceFile, pendingPaths, packageJsonCache);

    if (this.#dirtySourceFiles.has(sourceFile)) {
      this.#dirtySourceFiles.delete(sourceFile);
      if (!sourceFile.wasForgotten())
        sourceFile._referenceContainer.refresh();
    }
  }

  addDirtySourceFile(sourceFile: SourceFile) {
    if (!isCompilerOwnedPath(sourceFile.getFilePath()))
      this.#dirtySourceFiles.add(sourceFile);
  }

  clearDirtySourceFiles() {
    this.#dirtySourceFiles.clear();
  }

  clearDirtyForSourceFile(sourceFile: SourceFile) {
    this.#dirtySourceFiles.delete(sourceFile);
  }

  registerUnresolvedSourceFile(sourceFile: SourceFile) {
    this.#removeFromUnresolvedIndex(sourceFile);
    this.#addToUnresolvedIndex(sourceFile);
    if (this.#addedFilePaths.length > 0)
      this.#perFileCheckedIndex.set(sourceFile, this.#addedFilePaths.length);
  }

  unregisterUnresolvedSourceFile(sourceFile: SourceFile) {
    this.#removeFromUnresolvedIndex(sourceFile);
    this.#perFileCheckedIndex.delete(sourceFile);
    if (this.#unresolvedIndexBySourceFile.size === 0)
      this.#addedFilePaths.length = 0;
  }

  runSuppressingMoveModification<T>(sourceFile: SourceFile, action: () => T): T {
    const previous = this.#suppressedMoveModificationSourceFile;
    this.#suppressedMoveModificationSourceFile = sourceFile;
    try {
      return action();
    } finally {
      this.#suppressedMoveModificationSourceFile = previous;
    }
  }

  finalizeMovedSourceFile(info: MovedSourceFileInfo, dirCheckCache?: Map<StandardizedFilePath, boolean>) {
    const isCaseSensitive = this.#context.fileSystemWrapper.getFileSystem().isCaseSensitive?.() ?? true;
    const newFilePath = info.sourceFile.wasForgotten() ? undefined : info.sourceFile.getFilePath();
    if (isPackageJsonFilePath(info.oldFilePath, isCaseSensitive))
      this.#markSourceFilesUnderDirDirty(info.oldDirPath);
    if (newFilePath != null && isPackageJsonFilePath(newFilePath, isCaseSensitive))
      this.#markSourceFilesUnderDirDirty(info.sourceFile.getDirectoryPath());

    if (this.#dirtySourceFiles.has(info.sourceFile) || info.sourceFile.wasForgotten())
      return;

    if (this.#doesMovedSourceFileNeedRefresh(info, dirCheckCache))
      this.addDirtySourceFile(info.sourceFile);
    else if (info.oldDirPath !== info.sourceFile.getDirectoryPath() && this.#unresolvedIndexBySourceFile.has(info.sourceFile))
      this.#reindexUnresolvedSourceFile(info.sourceFile);
  }

  #markSourceFilesUnderDirDirty(dirPath: StandardizedFilePath) {
    for (const sourceFile of this.#context.compilerFactory.getSourceFilesByDirectoryDepth()) {
      if (!sourceFile.wasForgotten() && FileUtils.pathStartsWith(sourceFile.getFilePath(), dirPath))
        this.addDirtySourceFile(sourceFile);
    }
  }

  finalizeMovedSourceFiles(infos: ReadonlyArray<MovedSourceFileInfo>) {
    const dirCheckCache = infos.length > 1 ? new Map<StandardizedFilePath, boolean>() : undefined;
    for (let i = 0; i < infos.length; i++)
      this.finalizeMovedSourceFile(infos[i], dirCheckCache);
  }

  dispose() {
    this.#dirtySourceFiles.clear();
    this.#unresolvedIndexBySourceFile.clear();
    this.#unresolvedByFileStem.clear();
    this.#unresolvedByTargetDir.clear();
    this.#unresolvedByClassicStem.clear();
    this.#unresolvedNodeModules.clear();
    this.#unresolvedAlwaysCheck.clear();
    this.#perFileCheckedIndex.clear();
    this.#addedFilePaths.length = 0;
  }

  #recordAddedFilePath(filePath: StandardizedFilePath) {
    if (this.#unresolvedIndexBySourceFile.size > 0)
      this.#addedFilePaths.push(filePath);
  }

  #refreshAllDirtySourceFiles() {
    while (this.#dirtySourceFiles.size > 0) {
      const dirtyFiles = Array.from(this.#dirtySourceFiles);
      this.#dirtySourceFiles.clear();
      for (const sourceFile of dirtyFiles) {
        if (!sourceFile.wasForgotten())
          sourceFile._referenceContainer.refresh();
      }
    }
  }

  #reindexUnresolvedSourceFile(sourceFile: SourceFile) {
    const previousCheckedIndex = this.#perFileCheckedIndex.get(sourceFile);
    this.#removeFromUnresolvedIndex(sourceFile);
    this.#addToUnresolvedIndex(sourceFile);
    if (previousCheckedIndex != null)
      this.#perFileCheckedIndex.set(sourceFile, previousCheckedIndex);
  }

  #addToUnresolvedIndex(sourceFile: SourceFile) {
    const unresolvedLiterals = sourceFile._referenceContainer.getUnresolvedLiterals();
    if (unresolvedLiterals.length === 0)
      return;

    const entry: UnresolvedIndexEntry = {
      fileStemKeys: [],
      targetDirKeys: [],
      classicStemKeys: [],
      hasNodeModules: false,
      alwaysCheck: false,
    };

    let fileStemSet: Set<string> | undefined;
    let targetDirSet: Set<string> | undefined;
    let classicStemSet: Set<string> | undefined;

    if (this.#context.hasCustomResolutionHost() || this.#context.hasProjectReferences())
      entry.alwaysCheck = true;
    else {
      const { fileSystemWrapper } = this.#context;
      const compilerOptions = getNormalizedCompilerOptions(this.#context.compilerOptions.get(), fileSystemWrapper);
      const moduleResolution = getEmitModuleResolutionKind(compilerOptions);
      const importerDirPath = sourceFile.getDirectoryPath();
      const hasRootDirs = compilerOptions.rootDirs != null && compilerOptions.rootDirs.length > 0;
      const isClassic = moduleResolution === ModuleResolutionKind.Classic;
      const isModernNodeOrBundler = moduleResolution === ModuleResolutionKind.Node16
        || moduleResolution === ModuleResolutionKind.NodeNext
        || moduleResolution === ModuleResolutionKind.Bundler;
      const pathsBasePath = compilerOptions.paths != null
        ? fileSystemWrapper.getStandardizedAbsolutePath(
          (compilerOptions as { pathsBasePath?: string }).pathsBasePath ?? fileSystemWrapper.getCurrentDirectory(),
        )
        : undefined;
      let packageJsonCache: Map<StandardizedFilePath, PackageJsonExportsInfo | undefined> | undefined;

      const addTargetPathKeys = (targetBasePath: StandardizedFilePath) => {
        const targetBaseLower = targetBasePath.toLowerCase();
        (targetDirSet ??= new Set()).add(targetBaseLower);
        const stems = fileStemSet ??= new Set();
        stems.add(getFileStemKey(targetBasePath));
        if (compilerOptions.moduleSuffixes != null && compilerOptions.moduleSuffixes.length > 0)
          addModuleSuffixFileStemKeys(stems, targetBasePath, compilerOptions.moduleSuffixes);
      };

      for (const literal of unresolvedLiterals) {
        if (literal.wasForgotten()) {
          entry.alwaysCheck = true;
          continue;
        }

        const literalText = literal.getLiteralText();
        if (isRelativeModuleSpecifier(literalText)) {
          if (hasRootDirs)
            entry.alwaysCheck = true;
          else
            addTargetPathKeys(resolveTargetBasePath(fileSystemWrapper, importerDirPath, literalText));
          continue;
        }

        if (FileUtils.pathIsAbsolute(literalText)) {
          addTargetPathKeys(resolveTargetBasePath(fileSystemWrapper, importerDirPath, literalText));
          continue;
        }

        entry.hasNodeModules = true;

        if (literalText.startsWith("#") && isModernNodeOrBundler && compilerOptions.resolvePackageJsonImports !== false) {
          entry.alwaysCheck = true;
          continue;
        }

        if (isModernNodeOrBundler && compilerOptions.resolvePackageJsonExports !== false) {
          packageJsonCache ??= new Map();
          const pkgInfo = this.#getNearestPackageJsonExportsInfo(importerDirPath, packageJsonCache);
          if (pkgInfo != null && pkgInfo.hasExports && pkgInfo.name != null && getPackageNameFromSpecifier(literalText) === pkgInfo.name)
            entry.alwaysCheck = true;
        }

        if (pathsBasePath != null) {
          for (const targetBasePath of getPathsMappingTargetBasePaths(literalText, compilerOptions, pathsBasePath, fileSystemWrapper))
            addTargetPathKeys(targetBasePath);
        }

        if (isClassic)
          (classicStemSet ??= new Set()).add(getFirstSegmentLower(getSpecifierBaseName(literalText)));
      }
    }

    if (fileStemSet != null) {
      for (const key of fileStemSet) {
        entry.fileStemKeys.push(key);
        addToBucketMap(this.#unresolvedByFileStem, key, sourceFile);
      }
    }
    if (targetDirSet != null) {
      for (const key of targetDirSet) {
        entry.targetDirKeys.push(key);
        addToBucketMap(this.#unresolvedByTargetDir, key, sourceFile);
      }
    }
    if (classicStemSet != null) {
      for (const key of classicStemSet) {
        entry.classicStemKeys.push(key);
        addToBucketMap(this.#unresolvedByClassicStem, key, sourceFile);
      }
    }
    if (entry.hasNodeModules)
      this.#unresolvedNodeModules.add(sourceFile);
    if (entry.alwaysCheck)
      this.#unresolvedAlwaysCheck.add(sourceFile);

    this.#unresolvedIndexBySourceFile.set(sourceFile, entry);
  }

  #removeFromUnresolvedIndex(sourceFile: SourceFile) {
    const entry = this.#unresolvedIndexBySourceFile.get(sourceFile);
    if (entry == null)
      return;

    this.#unresolvedIndexBySourceFile.delete(sourceFile);
    for (const key of entry.fileStemKeys)
      removeFromBucketMap(this.#unresolvedByFileStem, key, sourceFile);
    for (const key of entry.targetDirKeys)
      removeFromBucketMap(this.#unresolvedByTargetDir, key, sourceFile);
    for (const key of entry.classicStemKeys)
      removeFromBucketMap(this.#unresolvedByClassicStem, key, sourceFile);
    if (entry.hasNodeModules)
      this.#unresolvedNodeModules.delete(sourceFile);
    if (entry.alwaysCheck)
      this.#unresolvedAlwaysCheck.delete(sourceFile);
  }

  #collectUnresolvedCandidatesForPaths(
    addedPaths: ReadonlyArray<StandardizedFilePath>,
    checkedByFile: ReadonlyMap<SourceFile, number>,
  ) {
    const candidates = new Map<SourceFile, StandardizedFilePath[]>();
    const isCaseSensitive = this.#context.fileSystemWrapper.getFileSystem().isCaseSensitive?.() ?? true;

    const addCandidate = (sourceFile: SourceFile, pathIndex: number, addedPath: StandardizedFilePath) => {
      const checkedIndex = checkedByFile.get(sourceFile);
      if (checkedIndex != null && checkedIndex > pathIndex)
        return;
      let list = candidates.get(sourceFile);
      if (list == null) {
        list = [];
        candidates.set(sourceFile, list);
      }
      list.push(addedPath);
    };

    for (let i = 0; i < addedPaths.length; i++) {
      const addedPath = addedPaths[i];
      if (isPackageJsonFilePath(addedPath, isCaseSensitive)) {
        for (const sourceFile of this.#unresolvedIndexBySourceFile.keys())
          addCandidate(sourceFile, i, addedPath);
        continue;
      }

      for (const sourceFile of this.#unresolvedAlwaysCheck)
        addCandidate(sourceFile, i, addedPath);

      const addedPathLower = addedPath.toLowerCase();
      if (addedPathLower.includes("/node_modules/")) {
        for (const sourceFile of this.#unresolvedNodeModules)
          addCandidate(sourceFile, i, addedPath);
      }

      const fileStemBucket = this.#unresolvedByFileStem.get(getFileStemKey(addedPath));
      if (fileStemBucket != null) {
        for (const sourceFile of fileStemBucket)
          addCandidate(sourceFile, i, addedPath);
      }

      if (this.#unresolvedByTargetDir.size > 0) {
        let currentDir = addedPath;
        while (true) {
          const dirBucket = this.#unresolvedByTargetDir.get(currentDir.toLowerCase());
          if (dirBucket != null) {
            for (const sourceFile of dirBucket)
              addCandidate(sourceFile, i, addedPath);
          }
          const parentDir = FileUtils.getDirPath(currentDir);
          if (parentDir === currentDir)
            break;
          currentDir = parentDir;
        }
      }

      if (this.#unresolvedByClassicStem.size > 0) {
        const classicBucket = this.#unresolvedByClassicStem.get(getFirstSegmentLower(FileUtils.getBaseName(addedPath)));
        if (classicBucket != null) {
          for (const sourceFile of classicBucket)
            addCandidate(sourceFile, i, addedPath);
        }
      }
    }

    return candidates;
  }

  #resolveUnresolvedForSourceFile(
    sourceFile: SourceFile,
    addedPaths: ReadonlyArray<StandardizedFilePath>,
    packageJsonCache: Map<StandardizedFilePath, PackageJsonExportsInfo | undefined>,
  ) {
    const referenceContainer = sourceFile._referenceContainer;
    const unresolvedLiterals = referenceContainer.getUnresolvedLiterals();
    if (unresolvedLiterals.length === 0) {
      this.unregisterUnresolvedSourceFile(sourceFile);
      return;
    }

    for (const literal of unresolvedLiterals) {
      if (literal.wasForgotten()) {
        this.addDirtySourceFile(sourceFile);
        return;
      }
    }

    if (this.#context.hasCustomResolutionHost() || this.#context.hasProjectReferences()) {
      referenceContainer.resolveUnresolved();
      return;
    }

    const compilerOptions = getNormalizedCompilerOptions(this.#context.compilerOptions.get(), this.#context.fileSystemWrapper);
    const moduleResolution = getEmitModuleResolutionKind(compilerOptions);
    const importerDirPath = sourceFile.getDirectoryPath();
    let matchingLiterals: Set<StringLiteral> | undefined;

    for (const literal of unresolvedLiterals) {
      if (
        this.#couldAddedPathsResolveLiteral(
          importerDirPath,
          literal.getLiteralText(),
          addedPaths,
          compilerOptions,
          moduleResolution,
          packageJsonCache,
        )
      ) {
        if (matchingLiterals == null)
          matchingLiterals = new Set();
        matchingLiterals.add(literal);
      }
    }

    const previousUnresolvedCount = unresolvedLiterals.length;
    if (matchingLiterals != null)
      referenceContainer.resolveUnresolved(matchingLiterals);

    // re-index if some unresolved literals were resolved or a package.json changed export mappings
    if (this.#unresolvedIndexBySourceFile.has(sourceFile)) {
      const isCaseSensitive = this.#context.fileSystemWrapper.getFileSystem().isCaseSensitive?.() ?? true;
      let hasPackageJson = false;
      for (let i = 0; i < addedPaths.length; i++) {
        if (isPackageJsonFilePath(addedPaths[i], isCaseSensitive)) {
          hasPackageJson = true;
          break;
        }
      }
      if (hasPackageJson || referenceContainer.getUnresolvedLiterals().length !== previousUnresolvedCount)
        this.#reindexUnresolvedSourceFile(sourceFile);
    }
  }

  #doesMovedSourceFileNeedRefresh(info: MovedSourceFileInfo, dirCheckCache: Map<StandardizedFilePath, boolean> | undefined) {
    const { sourceFile, oldFilePath, oldDirPath, oldExt, oldImpliedNodeFormat } = info;
    const newFilePath = sourceFile.getFilePath();
    const newDirPath = sourceFile.getDirectoryPath();
    const isCaseSensitive = this.#context.fileSystemWrapper.getFileSystem().isCaseSensitive?.() ?? true;

    if (oldExt !== ModuleUtils.getModuleFileExtension(newFilePath))
      return true;
    if (oldImpliedNodeFormat !== sourceFile._getImpliedNodeFormat())
      return true;
    if (isPackageJsonFilePath(oldFilePath, isCaseSensitive) || isPackageJsonFilePath(newFilePath, isCaseSensitive))
      return true;

    const referenceContainer = sourceFile._referenceContainer;
    if (referenceContainer.hasAnyForgottenLiteral())
      return true;

    if (this.#context.hasCustomResolutionHost() || this.#context.hasProjectReferences())
      return true;

    if (oldDirPath === newDirPath)
      return false;

    if (referenceContainer.hasDotOnlyResolvedLiteral())
      return true;

    const compilerOptions = getNormalizedCompilerOptions(this.#context.compilerOptions.get(), this.#context.fileSystemWrapper);
    const moduleResolution = getEmitModuleResolutionKind(compilerOptions);

    if (referenceContainer.hasNonRelativeLiterals()) {
      if (moduleResolution === ModuleResolutionKind.Classic)
        return true;
      if (this.#hasNodeModulesOrPackageJsonBetween(oldDirPath, newDirPath, dirCheckCache))
        return true;
    }

    const unresolvedRelativeLiterals = referenceContainer.getUnresolvedRelativeLiterals();
    if (unresolvedRelativeLiterals.length > 0) {
      const moduleResolutionHost = this.#context.getModuleResolutionHost();
      for (const literal of unresolvedRelativeLiterals) {
        if (doesRelativeSpecifierTargetExist(literal.getLiteralText(), newDirPath, moduleResolutionHost, this.#context.fileSystemWrapper))
          return true;
      }
    }

    return false;
  }

  #hasNodeModulesOrPackageJsonBetween(
    oldDirPath: StandardizedFilePath,
    newDirPath: StandardizedFilePath,
    dirCheckCache: Map<StandardizedFilePath, boolean> | undefined,
  ) {
    for (const dirPath of getChangedAncestorDirectories(oldDirPath, newDirPath)) {
      if (this.#hasNodeModulesOrPackageJson(dirPath, dirCheckCache))
        return true;
    }
    return false;
  }

  #hasNodeModulesOrPackageJson(dirPath: StandardizedFilePath, dirCheckCache: Map<StandardizedFilePath, boolean> | undefined) {
    const cached = dirCheckCache?.get(dirPath);
    if (cached != null)
      return cached;

    const { compilerFactory, fileSystemWrapper } = this.#context;
    const nodeModulesPath = fileSystemWrapper.getStandardizedAbsolutePath(FileUtils.pathJoin(dirPath, "node_modules"));
    const packageJsonPath = fileSystemWrapper.getStandardizedAbsolutePath(FileUtils.pathJoin(dirPath, "package.json"));
    const result = compilerFactory.containsDirectoryAtPath(nodeModulesPath)
      || fileSystemWrapper.directoryExistsSync(nodeModulesPath)
      || compilerFactory.containsSourceFileAtPath(packageJsonPath)
      || fileSystemWrapper.fileExistsSync(packageJsonPath);
    dirCheckCache?.set(dirPath, result);
    return result;
  }

  #couldAddedPathsResolveLiteral(
    importerDirPath: StandardizedFilePath,
    literalText: string,
    addedPaths: ReadonlyArray<StandardizedFilePath>,
    compilerOptions: CompilerOptions,
    moduleResolution: ModuleResolutionKind,
    packageJsonCache: Map<StandardizedFilePath, PackageJsonExportsInfo | undefined>,
  ) {
    const { fileSystemWrapper } = this.#context;
    const isCaseSensitive = fileSystemWrapper.getFileSystem().isCaseSensitive?.() ?? true;
    const moduleSuffixes = compilerOptions.moduleSuffixes;

    if (isRelativeModuleSpecifier(literalText)) {
      if (compilerOptions.rootDirs != null && compilerOptions.rootDirs.length > 0)
        return true;

      const targetBasePath = resolveTargetBasePath(fileSystemWrapper, importerDirPath, literalText);
      for (const addedPath of addedPaths) {
        if (matchesTargetBasePath(targetBasePath, addedPath, moduleSuffixes))
          return true;
      }
      return false;
    }

    if (FileUtils.pathIsAbsolute(literalText)) {
      const targetBasePath = resolveTargetBasePath(fileSystemWrapper, importerDirPath, literalText);
      for (const addedPath of addedPaths) {
        if (matchesTargetBasePath(targetBasePath, addedPath, moduleSuffixes))
          return true;
      }
      return false;
    }

    const isModernNodeOrBundler = moduleResolution === ModuleResolutionKind.Node16
      || moduleResolution === ModuleResolutionKind.NodeNext
      || moduleResolution === ModuleResolutionKind.Bundler;
    if (literalText.startsWith("#") && isModernNodeOrBundler && compilerOptions.resolvePackageJsonImports !== false)
      return true;

    if (isModernNodeOrBundler && compilerOptions.resolvePackageJsonExports !== false) {
      const pkgInfo = this.#getNearestPackageJsonExportsInfo(importerDirPath, packageJsonCache);
      if (pkgInfo != null && pkgInfo.hasExports && pkgInfo.name != null && getPackageNameFromSpecifier(literalText) === pkgInfo.name)
        return true;
    }

    const pathsBasePath = compilerOptions.paths != null
      ? fileSystemWrapper.getStandardizedAbsolutePath(
        (compilerOptions as { pathsBasePath?: string }).pathsBasePath ?? fileSystemWrapper.getCurrentDirectory(),
      )
      : undefined;
    const pathsTargets = pathsBasePath != null
      ? getPathsMappingTargetBasePaths(literalText, compilerOptions, pathsBasePath, fileSystemWrapper)
      : undefined;
    const classicBaseNameLower = moduleResolution === ModuleResolutionKind.Classic
      ? getFirstSegmentLower(getSpecifierBaseName(literalText))
      : undefined;

    for (const addedPath of addedPaths) {
      if (isPackageJsonFilePath(addedPath, isCaseSensitive))
        return true;

      const addedPathLower = addedPath.toLowerCase();
      if (addedPathLower.includes("/node_modules/"))
        return true;

      if (pathsTargets != null) {
        for (const targetBasePath of pathsTargets) {
          if (matchesTargetBasePath(targetBasePath, addedPath, moduleSuffixes))
            return true;
        }
      }

      if (classicBaseNameLower != null) {
        const addedBaseLower = FileUtils.getBaseName(addedPath).toLowerCase();
        if (addedBaseLower === classicBaseNameLower || addedBaseLower.startsWith(classicBaseNameLower + "."))
          return true;
      }
    }

    return false;
  }

  #getNearestPackageJsonExportsInfo(
    dirPath: StandardizedFilePath,
    cache: Map<StandardizedFilePath, PackageJsonExportsInfo | undefined>,
  ): PackageJsonExportsInfo | undefined {
    const visited: StandardizedFilePath[] = [];
    let current = dirPath;
    let found: PackageJsonExportsInfo | undefined;

    while (true) {
      if (cache.has(current)) {
        found = cache.get(current);
        break;
      }
      visited.push(current);

      const packageJsonPath = this.#context.fileSystemWrapper.getStandardizedAbsolutePath(FileUtils.pathJoin(current, "package.json"));
      const sourceFile = this.#context.compilerFactory.getSourceFileFromCacheFromFilePath(packageJsonPath);
      const text = sourceFile != null
        ? sourceFile.getFullText()
        : this.#context.fileSystemWrapper.readFileIfExistsSync(packageJsonPath, this.#context.getEncoding());
      if (text != null) {
        const info = parsePackageJsonExportsInfo(text);
        if (info.name != null) {
          found = info;
          break;
        }
      }

      const parent = FileUtils.getDirPath(current);
      if (parent === current)
        break;
      current = parent;
    }

    for (const dir of visited)
      cache.set(dir, found);

    return found;
  }
}

function addToBucketMap(map: Map<string, Set<SourceFile>>, key: string, sourceFile: SourceFile) {
  let bucket = map.get(key);
  if (bucket == null) {
    bucket = new Set();
    map.set(key, bucket);
  }
  bucket.add(sourceFile);
}

function removeFromBucketMap(map: Map<string, Set<SourceFile>>, key: string, sourceFile: SourceFile) {
  const bucket = map.get(key);
  if (bucket == null)
    return;
  bucket.delete(sourceFile);
  if (bucket.size === 0)
    map.delete(key);
}

function isRelativeModuleSpecifier(text: string) {
  return text.startsWith("./") || text.startsWith("../") || text === "." || text === "..";
}

function getSpecifierBaseName(specifier: string) {
  const lastSlash = specifier.lastIndexOf("/");
  return lastSlash === -1 ? specifier : specifier.substring(lastSlash + 1);
}

function getFirstSegmentLower(baseName: string) {
  const lower = baseName.toLowerCase();
  const dotIndex = lower.indexOf(".", 1);
  return dotIndex > 0 ? lower.substring(0, dotIndex) : lower;
}

function getFileStemKey(filePath: StandardizedFilePath) {
  const dirLower = FileUtils.getDirPath(filePath).toLowerCase();
  const stemLower = getFirstSegmentLower(FileUtils.getBaseName(filePath));
  return dirLower.endsWith("/") ? dirLower + stemLower : dirLower + "/" + stemLower;
}

function addModuleSuffixFileStemKeys(
  fileStemSet: Set<string>,
  targetBasePath: StandardizedFilePath,
  moduleSuffixes: ReadonlyArray<string>,
) {
  const dirLower = FileUtils.getDirPath(targetBasePath).toLowerCase();
  const dirPrefix = dirLower.endsWith("/") ? dirLower : dirLower + "/";
  const baseNameLower = FileUtils.getBaseName(targetBasePath).toLowerCase();
  const dotIndex = baseNameLower.lastIndexOf(".");
  const stem = dotIndex > 0 ? baseNameLower.substring(0, dotIndex) : undefined;

  for (const suffix of moduleSuffixes) {
    if (suffix.length === 0 || suffix.startsWith("."))
      continue;
    const suffixLower = suffix.toLowerCase();
    fileStemSet.add(dirPrefix + getFirstSegmentLower(baseNameLower + suffixLower));
    if (stem != null)
      fileStemSet.add(dirPrefix + getFirstSegmentLower(stem + suffixLower));
  }
}

function matchesTargetBasePath(
  targetBasePath: StandardizedFilePath,
  addedPath: StandardizedFilePath,
  moduleSuffixes?: ReadonlyArray<string>,
) {
  const addedPathLower = addedPath.toLowerCase();
  const targetBaseLower = targetBasePath.toLowerCase();
  if (addedPathLower === targetBaseLower || FileUtils.pathStartsWith(addedPathLower, targetBaseLower))
    return true;

  const targetDirLower = FileUtils.getDirPath(targetBasePath).toLowerCase();
  const addedDirLower = FileUtils.getDirPath(addedPath).toLowerCase();
  if (addedDirLower !== targetDirLower)
    return false;

  const targetNameLower = FileUtils.getBaseName(targetBasePath).toLowerCase();
  const addedBaseLower = FileUtils.getBaseName(addedPath).toLowerCase();
  if (addedBaseLower === targetNameLower || addedBaseLower.startsWith(targetNameLower + "."))
    return true;

  const suffixesLower = moduleSuffixes != null && moduleSuffixes.length > 0
    ? moduleSuffixes.map(s => s.toLowerCase())
    : EMPTY_SUFFIX_ARRAY;

  for (const suffix of suffixesLower) {
    if (suffix.length > 0) {
      const suffixedName = targetNameLower + suffix;
      if (addedBaseLower === suffixedName || addedBaseLower.startsWith(suffixedName + "."))
        return true;
    }
  }

  const dotIndex = targetNameLower.lastIndexOf(".");
  if (dotIndex <= 0)
    return false;

  const stem = targetNameLower.substring(0, dotIndex);
  const ext = targetNameLower.substring(dotIndex + 1);
  // allowArbitraryExtensions declaration files (ex. "styles.css" -> "styles.d.css.ts")
  for (const suffix of suffixesLower) {
    const suffixedStem = stem + suffix;
    if (
      addedBaseLower === `${suffixedStem}.d.${ext}.ts`
      || addedBaseLower === `${suffixedStem}.d.${ext}.mts`
      || addedBaseLower === `${suffixedStem}.d.${ext}.cts`
    ) {
      return true;
    }
  }

  // typescript maps javascript and typescript specifier extensions to corresponding source/declaration extensions
  const candidateExtensions = getMappedModuleExtensions(ext);
  if (candidateExtensions == null)
    return false;

  for (const suffix of suffixesLower) {
    const suffixedStem = stem + suffix;
    for (const candidateExt of candidateExtensions) {
      if (addedBaseLower === `${suffixedStem}${candidateExt}`)
        return true;
    }
  }

  return false;
}

const EMPTY_CHECKED_MAP: ReadonlyMap<SourceFile, number> = new Map();
const EMPTY_SUFFIX_ARRAY: ReadonlyArray<string> = [""];
const MAPPED_JS_EXTENSIONS: ReadonlyArray<string> = [".ts", ".tsx", ".d.ts", ".js", ".jsx"];
const MAPPED_JSX_EXTENSIONS: ReadonlyArray<string> = [".tsx", ".ts", ".d.ts", ".jsx"];
const MAPPED_MJS_EXTENSIONS: ReadonlyArray<string> = [".mts", ".d.mts", ".mjs"];
const MAPPED_CJS_EXTENSIONS: ReadonlyArray<string> = [".cts", ".d.cts", ".cjs"];
const MAPPED_TS_EXTENSIONS: ReadonlyArray<string> = [".ts", ".d.ts"];
const MAPPED_TSX_EXTENSIONS: ReadonlyArray<string> = [".tsx", ".d.ts"];
const MAPPED_MTS_EXTENSIONS: ReadonlyArray<string> = [".mts", ".d.mts"];
const MAPPED_CTS_EXTENSIONS: ReadonlyArray<string> = [".cts", ".d.cts"];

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
    default:
      return undefined;
  }
}

function resolveTargetBasePath(
  fileSystemWrapper: TransactionalFileSystem,
  baseDir: StandardizedFilePath,
  specifier: string,
): StandardizedFilePath {
  // join relative module specifiers against baseDir since FileUtils.getStandardizedAbsolutePath treats "./" as cwd-relative
  const joined = FileUtils.pathIsAbsolute(specifier) ? specifier : FileUtils.pathJoin(baseDir, specifier);
  return fileSystemWrapper.getStandardizedAbsolutePath(joined);
}

function getPathsMappingTargetBasePaths(
  literalText: string,
  compilerOptions: CompilerOptions,
  pathsBasePath: StandardizedFilePath,
  fileSystemWrapper: TransactionalFileSystem,
) {
  const result: StandardizedFilePath[] = [];
  const paths = compilerOptions.paths;
  if (paths == null)
    return result;

  for (const pattern of Object.keys(paths)) {
    const substitutions = paths[pattern];
    if (substitutions == null || substitutions.length === 0)
      continue;

    const starIndex = pattern.indexOf("*");
    let matchedWildcard: string | undefined;
    if (starIndex === -1) {
      if (literalText !== pattern)
        continue;
    } else {
      const prefix = pattern.substring(0, starIndex);
      const suffix = pattern.substring(starIndex + 1);
      if (literalText.length < prefix.length + suffix.length || !literalText.startsWith(prefix) || !literalText.endsWith(suffix))
        continue;
      matchedWildcard = literalText.substring(prefix.length, literalText.length - suffix.length);
    }

    for (const substitution of substitutions) {
      const substituted = matchedWildcard != null ? substitution.replace("*", matchedWildcard) : substitution;
      result.push(resolveTargetBasePath(fileSystemWrapper, pathsBasePath, substituted));
    }
  }

  return result;
}

function getChangedAncestorDirectories(oldDirPath: StandardizedFilePath, newDirPath: StandardizedFilePath): StandardizedFilePath[] {
  const oldAncestors = new Set<StandardizedFilePath>();
  let current = oldDirPath;
  while (true) {
    oldAncestors.add(current);
    const parent = FileUtils.getDirPath(current);
    if (parent === current)
      break;
    current = parent;
  }

  const changed: StandardizedFilePath[] = [];
  let commonAncestor: StandardizedFilePath | undefined;
  current = newDirPath;
  while (true) {
    if (oldAncestors.has(current)) {
      commonAncestor = current;
      break;
    }
    changed.push(current);
    const parent = FileUtils.getDirPath(current);
    if (parent === current)
      break;
    current = parent;
  }

  current = oldDirPath;
  while (current !== commonAncestor) {
    changed.push(current);
    const parent = FileUtils.getDirPath(current);
    if (parent === current)
      break;
    current = parent;
  }

  return changed;
}

function getPackageNameFromSpecifier(specifier: string) {
  if (specifier.startsWith("@")) {
    const firstSlash = specifier.indexOf("/");
    if (firstSlash === -1)
      return specifier;
    const secondSlash = specifier.indexOf("/", firstSlash + 1);
    return secondSlash === -1 ? specifier : specifier.substring(0, secondSlash);
  }
  const firstSlash = specifier.indexOf("/");
  return firstSlash === -1 ? specifier : specifier.substring(0, firstSlash);
}

function parsePackageJsonExportsInfo(text: string): PackageJsonExportsInfo {
  try {
    const parsed = JSON.parse(text);
    if (parsed == null || typeof parsed !== "object")
      return { name: undefined, hasExports: false };
    return {
      name: typeof parsed.name === "string" ? parsed.name : undefined,
      hasExports: parsed.exports != null,
    };
  } catch {
    return { name: undefined, hasExports: false };
  }
}

function isPackageJsonFilePath(filePath: StandardizedFilePath, isCaseSensitive: boolean) {
  const baseName = FileUtils.getBaseName(filePath);
  return isCaseSensitive ? baseName === "package.json" : baseName.toLowerCase() === "package.json";
}

function doesRelativeSpecifierTargetExist(
  specifier: string,
  baseDir: StandardizedFilePath,
  host: ts.ModuleResolutionHost,
  fileSystemWrapper: TransactionalFileSystem,
): boolean {
  const targetBase = resolveTargetBasePath(fileSystemWrapper, baseDir, specifier);
  if (host.fileExists(targetBase))
    return true;

  const baseName = FileUtils.getBaseName(targetBase);
  const dotIndex = baseName.lastIndexOf(".");
  if (dotIndex !== -1) {
    const ext = baseName.substring(dotIndex + 1).toLowerCase();
    const mappedExtensions = getMappedModuleExtensions(ext);
    if (mappedExtensions != null) {
      const stemPath = targetBase.substring(0, targetBase.length - (ext.length + 1));
      for (const candidateExt of mappedExtensions) {
        if (host.fileExists(stemPath + candidateExt))
          return true;
      }
    }
  }

  for (const candidateExt of extensionlessCandidateExtensions) {
    if (host.fileExists(targetBase + candidateExt))
      return true;
  }

  if (host.directoryExists?.(targetBase)) {
    if (host.fileExists(FileUtils.pathJoin(targetBase, "package.json")))
      return true;
    for (const candidateExt of extensionlessCandidateExtensions) {
      if (host.fileExists(FileUtils.pathJoin(targetBase, "index" + candidateExt)))
        return true;
    }
  }

  return false;
}

const extensionlessCandidateExtensions = [".ts", ".tsx", ".d.ts", ".mts", ".d.mts", ".cts", ".d.cts", ".js", ".jsx", ".mjs", ".cjs", ".json"];
