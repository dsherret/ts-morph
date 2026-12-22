import {
  ArrayUtils,
  errors,
  EventContainer,
  FileUtils,
  getEmitModuleResolutionKind,
  getParseScriptTarget,
  isCompilerOwnedPath,
  LanguageVariant,
  ModuleResolutionKind,
  ResolutionMode,
  ScriptKind,
  ScriptTarget,
  StandardizedFilePath,
  StringUtils,
  SyntaxKind,
  ts,
} from "@ts-morph/common";
import { Directory } from "../../../fileSystem";
import {
  getTextFromTextChanges,
  insertIntoParentTextRange,
  insertIntoTextRange,
  replaceNodeText,
  replaceSourceFileForFilePathMove,
  replaceSourceFileTextForForgetChanged,
  replaceSourceFileTextForFormatting,
} from "../../../manipulation";
import { getNextMatchingPos, getPreviousMatchingPos } from "../../../manipulation/textSeek";
import { ProjectContext } from "../../../ProjectContext";
import { SourceFileSpecificStructure, SourceFileStructure, StructureKind } from "../../../structures";
import { Constructor } from "../../../types";
import { CharCodes, ModuleUtils, PathsModuleSpecifierUpdater, SourceFileReferenceContainer, SourceFileReferencingNodes } from "../../../utils";
import { Diagnostic, EmitOptionsBase, EmitOutput, EmitResult, FormatCodeSettings, TextChange } from "../../tools";
import { PreModificationSpanCache } from "../../tools/results/PreModificationSpanCache";
import { ModuledNode, TextInsertableNode } from "../base";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { Node, NodeTransformerFactory, TextRange, TransformRemoveResult, TransformTraversalControl } from "../common";
import { StringLiteral } from "../literal";
import { StatementedNode } from "../statement";
import { FileReference, FileSystemRefreshResult } from "./results";

export interface SourceFileCopyOptions {
  overwrite?: boolean;
}

export interface SourceFileMoveOptions {
  overwrite?: boolean;
}

/**
 * Options for emitting a source file.
 */
export interface SourceFileEmitOptions extends EmitOptionsBase {
}

/**
 * Options for resolving a module specifier.
 */
export interface ResolveModuleSpecifierOptions {
  /**
   * Resolution mode to use when resolving conditional exports (ex. under Node16, NodeNext, or Bundler module resolution).
   * Defaults to the containing file's implied module format.
   */
  resolutionMode?: ResolutionMode;
}

/** @internal */
export interface SourceFileReferences {
  literalReferences: [StringLiteral, SourceFile][];
  referencingLiterals: StringLiteral[];
}

// todo: not sure why I need to explicitly type this in order to get TS to not complain... (TS 2.4.1)
export const SourceFileBase: Constructor<ModuledNode> & Constructor<StatementedNode> & Constructor<TextInsertableNode> & typeof Node = ModuledNode(
  TextInsertableNode(StatementedNode(Node)),
);
export class SourceFile extends SourceFileBase<ts.SourceFile> {
  #isSaved = false;
  #isFromExternalLibrary: boolean | undefined;
  #hasMemoizedIsFromExternalLibrary = false;
  #modifiedEventContainer: EventContainer<SourceFile> | undefined;
  #preModifiedEventContainer: EventContainer<SourceFile> | undefined;
  // weak reference lets the cache be collected once no unresolved DocumentSpan or DefinitionInfo holds it
  #preModificationSpanCache: WeakRef<PreModificationSpanCache> | undefined;
  /** @internal */
  readonly _referenceContainer = new SourceFileReferenceContainer(this);
  #referencedFiles: FileReference[] | undefined;
  #libReferenceDirectives: FileReference[] | undefined;
  #typeReferenceDirectives: FileReference[] | undefined;
  #filePath: StandardizedFilePath | undefined;
  #directoryPath: StandardizedFilePath | undefined;
  #directoryPathFileName: string | undefined;

  /** @internal */
  _hasBom: true | undefined;

  /**
   * Initializes a new instance.
   * @private
   * @param context - Project context.
   * @param node - Underlying node, or a function producing it the first time it is
   * asked for — see the Node constructor.
   * @param filePath - Where the file is, for a file whose node has not been parsed
   * yet. The path is the one thing about a source file that is known before it is
   * parsed, and the one thing the caches it goes into ask for.
   */
  constructor(
    context: ProjectContext,
    node: ts.SourceFile | (() => ts.SourceFile),
    filePath?: StandardizedFilePath,
  ) {
    super(context, node, undefined);
    this.#filePath = filePath;
    // typescript doesn't allow calling `super` with `this`, so set this after
    this.__sourceFile = this;
  }

  /**
   * @internal
   *
   * WARNING: This should only be called by the compiler factory!
   */
  _replaceCompilerNodeFromFactory(compilerNode: ts.SourceFile, fireModified = true) {
    super._replaceCompilerNodeFromFactory(compilerNode);
    this.#filePath = compilerNode.fileName as string as StandardizedFilePath; // a file that moved is a new node at a new path
    this._context.resetProgram(); // make sure the program has the latest source file
    this.#isSaved = false;
    if (fireModified)
      this.#modifiedEventContainer?.fire(this);
  }

  /** @internal */
  _fireModified() {
    this.#modifiedEventContainer?.fire(this);
  }

  /**
   * Releases internal references when the owning project is disposed.
   * @internal
   */
  _dispose() {
    super._dispose();
    this._referenceContainer.dispose();
    this.#modifiedEventContainer?.clear();
    this.#preModifiedEventContainer?.clear();
    this.#preModificationSpanCache = undefined;
  }

  /** @internal */
  protected _clearInternals() {
    super._clearInternals();
    // a forgotten file has no path either, so asking for one says so rather than
    // answering from what was cached before it was forgotten
    this.#filePath = undefined;
    forgetTextRanges(this.#referencedFiles);
    forgetTextRanges(this.#typeReferenceDirectives);
    forgetTextRanges(this.#libReferenceDirectives);
    this.#referencedFiles = undefined;
    this.#typeReferenceDirectives = undefined;
    this.#libReferenceDirectives = undefined;
  }

  /**
   * Gets the file path.
   */
  getFilePath() {
    return this.#filePath ??= this.compilerNode.fileName as string as StandardizedFilePath;
  }

  /**
   * Gets the file path's base name.
   */
  getBaseName() {
    return FileUtils.getBaseName(this.getFilePath());
  }

  /**
   * Gets the file path's base name without the extension.
   */
  getBaseNameWithoutExtension() {
    const baseName = this.getBaseName();
    const extension = this.getExtension();
    return baseName.substring(0, baseName.length - extension.length);
  }

  /**
   * Gets the file path's extension.
   */
  getExtension() {
    return FileUtils.getExtension(this.getFilePath());
  }

  /**
   * Gets the directory that the source file is contained in.
   */
  getDirectory(): Directory {
    this.#throwIfCompilerOwned();
    return this._context.compilerFactory.getDirectoryFromCache(this.getDirectoryPath())!;
  }

  /**
   * Gets the directory path that the source file is contained in.
   */
  getDirectoryPath(): StandardizedFilePath {
    const fileName = this.getFilePath();
    if (this.#directoryPathFileName !== fileName) {
      this.#directoryPath = this._context.fileSystemWrapper.getStandardizedAbsolutePath(FileUtils.getDirPath(fileName));
      this.#directoryPathFileName = fileName;
    }
    return this.#directoryPath!;
  }

  /**
   * Gets the full text with leading trivia.
   */
  getFullText() {
    // return the string instead of letting Node.getFullText() do a substring to prevent an extra allocation
    return this.compilerNode.text;
  }

  /**
   * Gets the line and column number (1-indexed) at the provided position.
   * @param pos - Position in the source file.
   */
  getLineAndColumnAtPos(pos: number) {
    errors.throwIfOutOfRange(pos, [0, this.getFullText().length], "pos");
    const { line, character } = this.compilerNode.getLineAndCharacterOfPosition(pos);
    return {
      line: line + 1,
      column: character + 1,
    };
  }

  /**
   * Gets the position at the provided line and column number (1-indexed).
   * @param line - Line number in the source file (1-indexed).
   * @param column - Column number in the source file (1-indexed).
   */
  getPosAtLineAndColumn(line: number, column: number) {
    const lineStarts = this.compilerNode.getLineStarts();
    errors.throwIfOutOfRange(line, [1, lineStarts.length], "line");
    const lineIndex = line - 1;
    const maxColumn = lineIndex < lineStarts.length - 1
      ? lineStarts[lineIndex + 1] - lineStarts[lineIndex]
      : this.getFullText().length - lineStarts[lineIndex] + 1;
    errors.throwIfOutOfRange(column, [1, maxColumn], "column");
    return this.compilerNode.getPositionOfLineAndCharacter(lineIndex, column - 1);
  }

  /**
   * Gets the character count from the start of the line to the provided position.
   * @param pos - Position.
   */
  getLengthFromLineStartAtPos(pos: number) {
    return StringUtils.getLengthFromLineStartAtPos(this.getFullText(), pos);
  }

  /**
   * Copies this source file to the specified directory.
   *
   * This will modify the module specifiers in the new file, if necessary.
   * @param dirPathOrDirectory Directory path or directory object to copy the file to.
   * @param options Options for copying.
   * @returns The source file the copy was made to.
   */
  copyToDirectory(dirPathOrDirectory: string | Directory, options?: SourceFileCopyOptions) {
    const dirPath = typeof dirPathOrDirectory === "string" ? dirPathOrDirectory : dirPathOrDirectory.getPath();
    return this.copy(FileUtils.pathJoin(dirPath, this.getBaseName()), options);
  }

  /**
   * Copy this source file to a new file.
   *
   * This will modify the module specifiers in the new file, if necessary.
   * @param filePath - New file path. Can be relative to the original file or an absolute path.
   * @param options - Options for copying.
   */
  copy(filePath: string, options: SourceFileCopyOptions = {}): SourceFile {
    this.#throwIfCompilerOwned();
    const result = this._copyInternal(filePath, options);
    if (result === false)
      return this;

    const copiedSourceFile = result;

    if (copiedSourceFile.getDirectoryPath() !== this.getDirectoryPath())
      copiedSourceFile._updateReferencesForCopyInternal(this._getReferencesForCopyInternal());

    return copiedSourceFile;
  }

  /** @internal */
  _copyInternal(fileAbsoluteOrRelativePath: string, options: SourceFileCopyOptions = {}) {
    const { overwrite = false } = options;
    const { compilerFactory, fileSystemWrapper } = this._context;
    const standardizedFilePath = fileSystemWrapper.getStandardizedAbsolutePath(fileAbsoluteOrRelativePath, this.getDirectoryPath());

    if (standardizedFilePath === this.getFilePath())
      return false;

    return getCopiedSourceFile(this);

    function getCopiedSourceFile(currentFile: SourceFile) {
      try {
        return compilerFactory.createSourceFileFromText(standardizedFilePath, currentFile.getFullText(), { overwrite, markInProject: getShouldBeInProject() });
      } catch (err) {
        if (err instanceof errors.InvalidOperationError)
          throw new errors.InvalidOperationError(`Did you mean to provide the overwrite option? ` + err.message);
        else
          throw err;
      }

      function getShouldBeInProject() {
        if (currentFile._isInProject())
          return true;
        const destinationFile = compilerFactory.getSourceFileFromCacheFromFilePath(standardizedFilePath);
        return destinationFile != null && destinationFile._isInProject();
      }
    }
  }

  /** @internal */
  _getReferencesForCopyInternal(): [StringLiteral, SourceFile][] {
    return Array.from(this._referenceContainer.getLiteralsReferencingOtherSourceFilesEntries());
  }

  /** @internal */
  _updateReferencesForCopyInternal(literalReferences: ReadonlyArray<[StringLiteral, SourceFile]>) {
    // update the nodes in this list to point to the nodes in this copied source file
    for (const reference of literalReferences)
      reference[0] = this.getDescendantAtStartWithWidth(reference[0].getStart(), reference[0].getWidth())! as StringLiteral;
    // update the string literals in the copied file
    updateStringLiteralReferences(literalReferences.map(([stringLiteral, sourceFile]) => ({ stringLiteral, sourceFile })));
  }

  /**
   * Copy this source file to a new file and immediately saves it to the file system asynchronously.
   *
   * This will modify the module specifiers in the new file, if necessary.
   * @param filePath - New file path. Can be relative to the original file or an absolute path.
   * @param options - Options for copying.
   */
  async copyImmediately(filePath: string, options?: SourceFileCopyOptions): Promise<SourceFile> {
    const newSourceFile = this.copy(filePath, options);
    await newSourceFile.save();
    return newSourceFile;
  }

  /**
   * Copy this source file to a new file and immediately saves it to the file system synchronously.
   *
   * This will modify the module specifiers in the new file, if necessary.
   * @param filePath - New file path. Can be relative to the original file or an absolute path.
   * @param options - Options for copying.
   */
  copyImmediatelySync(filePath: string, options?: SourceFileCopyOptions): SourceFile {
    const newSourceFile = this.copy(filePath, options);
    newSourceFile.saveSync();
    return newSourceFile;
  }

  /**
   * Moves this source file to the specified directory.
   *
   * This will modify the module specifiers in other files that specify this file and the module specifiers in the current file, if necessary.
   * @param dirPathOrDirectory Directory path or directory object to move the file to.
   * @param options Options for moving.
   */
  moveToDirectory(dirPathOrDirectory: string | Directory, options?: SourceFileMoveOptions) {
    const dirPath = typeof dirPathOrDirectory === "string" ? dirPathOrDirectory : dirPathOrDirectory.getPath();
    return this.move(FileUtils.pathJoin(dirPath, this.getBaseName()), options);
  }

  /**
   * Moves this source file to a new file.
   *
   * This will modify the module specifiers in other files that specify this file and the module specifiers in the current file, if necessary.
   * @param filePath - New file path. Can be relative to the original file or an absolute path.
   * @param options - Options for moving.
   */
  move(filePath: string, options: SourceFileMoveOptions = {}): SourceFile {
    this.#throwIfCompilerOwned();
    const oldFilePath = this.getFilePath();
    const oldDirPath = this.getDirectoryPath();
    const standardizedNewFilePath = this._context.fileSystemWrapper.getStandardizedAbsolutePath(filePath, oldDirPath);
    if (standardizedNewFilePath === oldFilePath)
      return this;

    const oldExt = ModuleUtils.getModuleFileExtension(oldFilePath);
    const oldImpliedNodeFormat = this._getImpliedNodeFormat();
    const sourceFileReferences = this._getReferencesForMoveInternal();

    if (!this._moveInternal(standardizedNewFilePath, options))
      return this;

    this._context.fileSystemWrapper.queueFileDelete(oldFilePath);
    SourceFile._updateReferencesForBatchMoveInternal([{
      sourceFile: this,
      oldFilePath,
      oldDirPath,
      oldExt,
      oldImpliedNodeFormat,
      references: sourceFileReferences,
    }]);
    this._context.lazyReferenceCoordinator.finalizeMovedSourceFile({
      sourceFile: this,
      oldFilePath,
      oldDirPath,
      oldExt,
      oldImpliedNodeFormat,
    });

    return this;
  }

  /** @internal */
  _moveInternal(fileRelativeOrAbsolutePath: string, options: SourceFileMoveOptions = {}) {
    const { overwrite = false } = options;
    const filePath = this._context.fileSystemWrapper.getStandardizedAbsolutePath(fileRelativeOrAbsolutePath, this.getDirectoryPath());

    if (filePath === this.getFilePath())
      return false;

    let markAsInProject = false;
    if (overwrite) {
      // remove the past file if it exists
      const existingSourceFile = this._context.compilerFactory.getSourceFileFromCacheFromFilePath(filePath);
      if (existingSourceFile != null) {
        markAsInProject = existingSourceFile._isInProject();
        // the moved file takes the path next, so the copy on the file system must
        // not be read back in the meantime
        existingSourceFile._forgetDiscardingContents();
      }
    } else {
      this._context.compilerFactory.throwIfFileExists(filePath, "Did you mean to provide the overwrite option?");
    }

    this._context.lazyReferenceCoordinator.runSuppressingMoveModification(this, () => {
      replaceSourceFileForFilePathMove({
        newFilePath: filePath,
        sourceFile: this,
      });
    });

    if (markAsInProject)
      this._markAsInProject();
    if (this._isInProject())
      this.getDirectory()._markAsInProject();

    return true;
  }

  /** @internal */
  _getReferencesForMoveInternal(): SourceFileReferences {
    return {
      literalReferences: Array.from(this._referenceContainer.getLiteralsReferencingOtherSourceFilesEntries()),
      referencingLiterals: Array.from(this._referenceContainer.getReferencingLiteralsInOtherSourceFiles()),
    };
  }

  /** @internal */
  _getImpliedNodeFormat(): ts.ResolutionMode {
    return getImpliedNodeFormatForFile(this.getFilePath(), this._context.getModuleResolutionHost());
  }

  /** @internal */
  _updateReferencesForMoveInternal(sourceFileReferences: SourceFileReferences, oldDirPath: string) {
    SourceFile._updateReferencesForBatchMoveInternal([{
      sourceFile: this,
      oldFilePath: FileUtils.pathJoin(oldDirPath, this.getBaseName()) as StandardizedFilePath,
      oldDirPath,
      oldExt: ModuleUtils.getModuleFileExtension(this.getFilePath()),
      oldImpliedNodeFormat: this._getImpliedNodeFormat(),
      references: sourceFileReferences,
    }]);
  }

  /** @internal */
  static _updateReferencesForBatchMoveInternal(
    entries: ReadonlyArray<{
      sourceFile: SourceFile;
      oldFilePath: StandardizedFilePath;
      oldDirPath: string;
      oldExt: string;
      oldImpliedNodeFormat: ts.ResolutionMode;
      oldPackageJsonScope?: unknown;
      references: SourceFileReferences;
    }>,
  ) {
    if (entries.length === 0)
      return;

    const context = entries[0].sourceFile._context;
    const hasCustomResolutionHost = context.hasCustomResolutionHost();
    const literalUpdates: StringLiteralReferenceUpdate[] = [];
    const referencingSourceFilesToMarkDirty = new Set<SourceFile>();
    let pathsUpdater: PathsModuleSpecifierUpdater | null | undefined;

    const getPathsUpdater = () => {
      if (pathsUpdater === undefined) {
        if (context.compilerOptions.get().paths == null) {
          pathsUpdater = null;
          return null;
        }
        const movedFileOldInfos = new Map<SourceFile, {
          oldFilePath: StandardizedFilePath;
          oldImpliedNodeFormat: ts.ResolutionMode;
          oldPackageJsonScope?: unknown;
        }>();
        for (const e of entries) {
          movedFileOldInfos.set(e.sourceFile, {
            oldFilePath: e.oldFilePath,
            oldImpliedNodeFormat: e.oldImpliedNodeFormat,
            oldPackageJsonScope: e.oldPackageJsonScope,
          });
        }
        const updater = new PathsModuleSpecifierUpdater(context, movedFileOldInfos);
        pathsUpdater = updater.hasEntries() ? updater : null;
      }
      return pathsUpdater;
    };

    // process referencing literals first so self-imports and intra-directory moves update via target move info
    for (const { sourceFile, oldFilePath, oldExt, oldImpliedNodeFormat, references } of entries) {
      const targetChangedFormatOrExt = oldExt !== ModuleUtils.getModuleFileExtension(sourceFile.getFilePath())
        || oldImpliedNodeFormat !== sourceFile._getImpliedNodeFormat();

      // update the string literals in other files
      for (const referencingLiteral of references.referencingLiterals) {
        if (referencingLiteral.wasForgotten())
          continue;
        const literalText = referencingLiteral.getLiteralText();
        if (ModuleUtils.isModuleSpecifierRelative(literalText)) {
          literalUpdates.push({ stringLiteral: referencingLiteral, sourceFile });
          if (targetChangedFormatOrExt || hasCustomResolutionHost)
            referencingSourceFilesToMarkDirty.add(referencingLiteral._sourceFile);
        } else {
          const pathsUpdate = getPathsUpdater()?.getUpdatedSpecifier(
            referencingLiteral._sourceFile,
            referencingLiteral,
            sourceFile,
            oldFilePath,
          );
          if (pathsUpdate != null) {
            literalUpdates.push({
              stringLiteral: referencingLiteral,
              sourceFile,
              updatedSpecifier: pathsUpdate.specifier,
            });
            if (!pathsUpdate.verified || targetChangedFormatOrExt || hasCustomResolutionHost)
              referencingSourceFilesToMarkDirty.add(referencingLiteral._sourceFile);
          } else {
            referencingSourceFilesToMarkDirty.add(referencingLiteral._sourceFile);
          }
        }
      }
    }

    for (const { sourceFile, oldDirPath, references } of entries) {
      // update the relative literals in this file if the directory has changed
      if (oldDirPath !== sourceFile.getDirectoryPath()) {
        for (const [stringLiteral, referencedSourceFile] of references.literalReferences) {
          if (!stringLiteral.wasForgotten() && ModuleUtils.isModuleSpecifierRelative(stringLiteral.getLiteralText()))
            literalUpdates.push({ stringLiteral, sourceFile: referencedSourceFile });
        }
      }
    }

    const forgottenUpdatedImporters = updateStringLiteralReferences(literalUpdates, { suppressMoveDirty: true });
    for (const importer of forgottenUpdatedImporters)
      referencingSourceFilesToMarkDirty.add(importer);

    const lazyReferenceCoordinator = context.lazyReferenceCoordinator;
    for (const sourceFile of referencingSourceFilesToMarkDirty)
      lazyReferenceCoordinator.addDirtySourceFile(sourceFile);
  }

  /**
   * Moves this source file to a new file and asynchronously updates the file system immediately.
   *
   * This will modify the module specifiers in other files that specify this file and the module specifiers in the current file, if necessary.
   * @param filePath - New file path. Can be relative to the original file or an absolute path.
   * @param options - Options for moving.
   */
  async moveImmediately(filePath: string, options?: SourceFileMoveOptions): Promise<SourceFile> {
    const oldFilePath = this.getFilePath();
    const newFilePath = this._context.fileSystemWrapper.getStandardizedAbsolutePath(filePath, this.getDirectoryPath());
    this.move(filePath, options);
    if (oldFilePath !== newFilePath) {
      await this._context.fileSystemWrapper.moveFileImmediately(oldFilePath, newFilePath, this.getFullText());
      this.#isSaved = true;
    } else {
      await this.save();
    }
    return this;
  }

  /**
   * Moves this source file to a new file and synchronously updates the file system immediately.
   *
   * This will modify the module specifiers in other files that specify this file and the module specifiers in the current file, if necessary.
   * @param filePath - New file path. Can be relative to the original file or an absolute path.
   * @param options - Options for moving.
   */
  moveImmediatelySync(filePath: string, options?: SourceFileMoveOptions): SourceFile {
    const oldFilePath = this.getFilePath();
    const newFilePath = this._context.fileSystemWrapper.getStandardizedAbsolutePath(filePath, this.getDirectoryPath());
    this.move(filePath, options);
    if (oldFilePath !== newFilePath) {
      this._context.fileSystemWrapper.moveFileImmediatelySync(oldFilePath, newFilePath, this.getFullText());
      this.#isSaved = true;
    } else {
      this.saveSync();
    }
    return this;
  }

  /**
   * Queues a deletion of the file to the file system.
   *
   * The file will be deleted when you call ast.save(). If you wish to immediately delete the file, then use deleteImmediately().
   */
  delete() {
    this.#throwIfCompilerOwned();
    const filePath = this.getFilePath();
    this._forgetDiscardingContents();
    this._context.fileSystemWrapper.queueFileDelete(filePath);
  }

  /**
   * Asynchronously deletes the file from the file system.
   */
  async deleteImmediately() {
    this.#throwIfCompilerOwned();
    const filePath = this.getFilePath();
    this._forgetDiscardingContents();
    await this._context.fileSystemWrapper.deleteFileImmediately(filePath);
  }

  /**
   * Synchronously deletes the file from the file system.
   */
  deleteImmediatelySync() {
    this.#throwIfCompilerOwned();
    const filePath = this.getFilePath();
    this._forgetDiscardingContents();
    this._context.fileSystemWrapper.deleteFileImmediatelySync(filePath);
  }

  /**
   * Forgets the file and lets the compiler drop what it holds for the path, rather
   * than leaving the file system's copy to speak for it.
   *
   * This is what a caller who is vacating the path wants — deleting the file, or
   * putting a different one there. A plain `forget()` means the opposite: ts-morph
   * has stopped tracking a file that is still on the file system, and an import of
   * it has to keep resolving.
   * @internal
   */
  _forgetDiscardingContents() {
    if (this.wasForgotten())
      return;

    this.forgetDescendants();
    this._forgetOnlyThis({ discardContents: true });
  }

  /**
   * Asynchronously saves this file with any changes.
   */
  async save() {
    if (this.#isCompilerOwned())
      return;

    await this._context.fileSystemWrapper.writeFile(this.getFilePath(), this.#getTextForSave());
    this.#isSaved = true;
  }

  /**
   * Synchronously saves this file with any changes.
   */
  saveSync() {
    if (this.#isCompilerOwned())
      return;

    this._context.fileSystemWrapper.writeFileSync(this.getFilePath(), this.#getTextForSave());
    this.#isSaved = true;
  }

  /** @internal */
  #getTextForSave() {
    const text = this.getFullText();
    return this._hasBom ? "\uFEFF" + text : text;
  }

  /**
   * Gets any `/// <reference path="..." />` comments.
   */
  getPathReferenceDirectives() {
    if (this.#referencedFiles == null) {
      const files = this.compilerNode.referencedFiles;
      this.#referencedFiles = files != null && files.length > 0 ? files.map(f => new FileReference(f, this)) : [];
    }
    return this.#referencedFiles;
  }

  /**
   * Gets any `/// <reference types="..." />` comments.
   */
  getTypeReferenceDirectives() {
    if (this.#typeReferenceDirectives == null) {
      const files = this.compilerNode.typeReferenceDirectives;
      this.#typeReferenceDirectives = files != null && files.length > 0 ? files.map(f => new FileReference(f, this)) : [];
    }
    return this.#typeReferenceDirectives;
  }

  /**
   * Gets any `/// <reference lib="..." />` comments.
   */
  getLibReferenceDirectives() {
    if (this.#libReferenceDirectives == null) {
      const files = this.compilerNode.libReferenceDirectives;
      this.#libReferenceDirectives = files != null && files.length > 0 ? files.map(f => new FileReference(f, this)) : [];
    }
    return this.#libReferenceDirectives;
  }

  /**
   * Gets any source files that reference this source file.
   */
  getReferencingSourceFiles() {
    return Array.from(this._referenceContainer.getDependentSourceFiles());
  }

  /**
   * Gets the import and exports in other source files that reference this source file.
   */
  getReferencingNodesInOtherSourceFiles() {
    const result: SourceFileReferencingNodes[] = [];
    for (const literal of this._referenceContainer.getReferencingLiteralsInOtherSourceFiles())
      result.push(getReferencingNodeFromStringLiteral(literal));
    return result;
  }

  /**
   * Gets the string literals in other source files that reference this source file.
   */
  getReferencingLiteralsInOtherSourceFiles() {
    return Array.from(this._referenceContainer.getReferencingLiteralsInOtherSourceFiles());
  }

  /**
   * Gets the source files this source file references in string literals.
   */
  getReferencedSourceFiles() {
    const result = new Set<SourceFile>();
    for (const [, sourceFile] of this._referenceContainer.getLiteralsReferencingOtherSourceFilesEntries())
      result.add(sourceFile);
    return Array.from(result);
  }

  /**
   * Gets the nodes that reference other source files in string literals.
   */
  getNodesReferencingOtherSourceFiles() {
    const result: SourceFileReferencingNodes[] = [];
    for (const [literal] of this._referenceContainer.getLiteralsReferencingOtherSourceFilesEntries())
      result.push(getReferencingNodeFromStringLiteral(literal));
    return result;
  }

  /**
   * Gets the string literals in this source file that references other source files.
   * @remarks This is similar to `getImportStringLiterals()`, but `getImportStringLiterals()`
   * will return import string literals that may not be referencing another source file
   * or have not been able to be resolved.
   */
  getLiteralsReferencingOtherSourceFiles() {
    const result: StringLiteral[] = [];
    for (const [literal] of this._referenceContainer.getLiteralsReferencingOtherSourceFilesEntries())
      result.push(literal);
    return result;
  }

  /**
   * Gets all the descendant string literals that reference a module.
   */
  getImportStringLiterals() {
    this._ensureBound();
    const literals = (this.compilerNode as any).imports as ts.StringLiteral[] | undefined;
    if (literals == null || literals.length === 0)
      return [];
    let jsDocImportSpecifiers: Map<string, ts.StringLiteral> | undefined;
    const result: StringLiteral[] = [];
    for (let i = 0; i < literals.length; i++) {
      const literal = literals[i];
      if (literal.pos === -1)
        continue;
      // tsgo surfaces JSDoc @import specifiers in `sourceFile.imports` under synthetic
      // JSImportDeclaration nodes rather than the JSDocImportTag AST nodes; map them back
      // to the JSDocImportTag's moduleSpecifier without forcing token parsing on host nodes
      if (literal.parent?.kind === ts.SyntaxKind.JSImportDeclaration) {
        jsDocImportSpecifiers ??= collectJSDocImportModuleSpecifiers(this.compilerNode);
        const realLiteral = jsDocImportSpecifiers.get(`${literal.pos}:${literal.end}`);
        if (realLiteral != null) {
          result.push(this._getNodeFromCompilerNode(realLiteral));
          continue;
        }
      }
      result.push(this._getNodeFromCompilerNode(literal));
    }
    return result;
  }

  /**
   * Gets the language version the source file is parsed and emitted as.
   *
   * @remarks tsgo does not record a language version on the source file, so this
   * resolves the project's configured `target` instead, defaulting to
   * `ScriptTarget.Latest` the way ts-morph's parser always has. That was always the
   * value the previous per-file property held, but it now follows later changes to
   * the compiler options rather than being fixed when the file was parsed.
   */
  getLanguageVersion(): ScriptTarget {
    return getParseScriptTarget(this._context.compilerOptions.get());
  }

  /**
   * Gets the language variant of the source file.
   */
  getLanguageVariant(): LanguageVariant {
    return this.compilerNode.languageVariant;
  }

  /**
   * Gets the script kind of the source file.
   */
  getScriptKind(): ScriptKind {
    // todo: open issue on typescript repo about making this not internal?
    // otherwise, store a collection of what each source file should be.
    return (this.compilerNode as any).scriptKind;
  }

  /**
   * Gets the implied module format of the source file (ex. `ModuleKind.ESNext` or `ModuleKind.CommonJS`), if any.
   */
  getImpliedNodeFormat(): ResolutionMode {
    const compilerNode = this.compilerNode;
    if (!this._context.hasLanguageService())
      return undefined;
    const metadata = this._context.program.compilerObject.getSourceFileMetadata(compilerNode.fileName);
    if (metadata == null)
      return undefined;
    const format = metadata.impliedNodeFormat;
    if (format !== ts.ModuleKind.ESNext && format !== ts.ModuleKind.CommonJS)
      return undefined;
    const compilerOptions = this._context.compilerOptions.get();
    const moduleResolution = getEmitModuleResolutionKind(compilerOptions);
    if (moduleResolution === ModuleResolutionKind.Node16 || moduleResolution === ModuleResolutionKind.NodeNext)
      return format;
    const moduleKind = compilerOptions.module;
    if (moduleKind != null && moduleKind >= ts.ModuleKind.Node16 && moduleKind <= ts.ModuleKind.NodeNext)
      return format;
    // tsgo populates impliedNodeFormat for all .ts/.js files even outside Node16/NodeNext; restrict to explicit extensions or package.json types
    const lower = compilerNode.fileName.toLowerCase();
    if (format === ts.ModuleKind.ESNext && (metadata.packageJsonType === "module" || lower.endsWith(".d.mts") || lower.endsWith(".mts") || lower.endsWith(".mjs")))
      return format;
    if (format === ts.ModuleKind.CommonJS && (metadata.packageJsonType === "commonjs" || lower.endsWith(".d.cts") || lower.endsWith(".cts") || lower.endsWith(".cjs")))
      return format;
    return undefined;
  }

  /**
   * Gets the implied module format of the source file, or throws if it does not exist.
   * @param message - Optional error message.
   */
  getImpliedNodeFormatOrThrow(message?: string | (() => string)): NonNullable<ResolutionMode> {
    return errors.throwIfNullOrUndefined(
      this.getImpliedNodeFormat(),
      message ?? (() => `Expected to find an implied node format for source file '${this.getFilePath()}'.`),
      this,
    );
  }

  /**
   * Gets if this is a declaration file.
   */
  isDeclarationFile() {
    return this.compilerNode.isDeclarationFile;
  }

  /**
   * Gets if the source file was discovered while loading an external library.
   */
  isFromExternalLibrary() {
    if (this.#isFromExternalLibrary != null)
      return this.#isFromExternalLibrary;

    // This needs to be memoized and stored before modification because the TypeScript
    // compiler does the following code:
    //
    // function isSourceFileFromExternalLibrary(file: SourceFile): boolean {
    //     return !!sourceFilesFoundSearchingNodeModules.get(file.path);
    // }
    //
    // So the compiler node will become out of date after a manipulation occurs and
    // this will return false.

    // asked of the registry rather than of the program, so that the project is not
    // opened to answer it: a file no open snapshot holds was discovered by nothing,
    // and how a file that is held got there does not change when it is edited
    const registry = this._context.compilerFactory.documentRegistry;
    if (registry.snapshotsOpened === 0)
      return false;

    return this.#isFromExternalLibrary = registry.isSourceFileFromExternalLibrary(this.getFilePath());
  }

  /**
   * Caches `isFromExternalLibrary()` as true when the current compiler program discovered this file as external.
   * @internal
   */
  _memoizeIsFromExternalLibraryIfTrue() {
    if (this.#isFromExternalLibrary != null)
      return;

    if (this._context.compilerFactory.documentRegistry.isSourceFileFromExternalLibrary(this.getFilePath()))
      this.#isFromExternalLibrary = true;
  }

  /**
   * Gets if the source file is a default library.
   */
  isFromDefaultLibrary(): boolean {
    return this._context.program.compilerObject.isSourceFileDefaultLibrary(this.compilerNode);
  }

  /**
   * Gets if the source file is a descendant of a node_modules directory.
   */
  isInNodeModules() {
    return this.getFilePath().indexOf("/node_modules/") >= 0;
  }

  /**
   * Gets if this source file has been saved or if the latest changes have been saved.
   *
   * A lib file the compiler carries always reports `false`: `save()` cannot write
   * it, so its changes are never persisted anywhere.
   */
  isSaved() {
    return this.#isSaved && !this.#isCompilerOwned();
  }

  /**
   * Sets if this source file has been saved.
   * @internal
   */
  _setIsSaved(value: boolean) {
    this.#isSaved = value;
  }

  /**
   * Gets the pre-emit diagnostics of the specified source file.
   * @param cancellationToken - Optional cancellation token.
   */
  getPreEmitDiagnostics(cancellationToken?: ts.CancellationToken): Diagnostic[] {
    return this._context.getPreEmitDiagnostics(this, cancellationToken);
  }

  /**
   * Deindents the line at the specified position.
   * @param pos - Position.
   * @param times - Times to unindent. Specify a negative value to indent.
   */
  unindent(pos: number, times?: number): this;
  /**
   * Deindents the lines within the specified range.
   * @param positionRange - Position range.
   * @param times - Times to unindent. Specify a negative value to indent.
   */
  unindent(positionRange: [number, number], times?: number): this;
  /**
   * @internal
   */
  unindent(positionRangeOrPos: [number, number] | number, times?: number): this;
  unindent(positionRangeOrPos: [number, number] | number, times = 1) {
    return this.indent(positionRangeOrPos, times * -1);
  }

  /**
   * Indents the line at the specified position.
   * @param pos - Position.
   * @param times - Times to indent. Specify a negative value to unindent.
   */
  indent(pos: number, times?: number): this;
  /**
   * Indents the lines within the specified range.
   * @param positionRange - Position range.
   * @param times - Times to indent. Specify a negative value to unindent.
   */
  indent(positionRange: [number, number], times?: number): this;
  /**
   * @internal
   */
  indent(positionRangeOrPos: [number, number] | number, times?: number): this;
  indent(positionRangeOrPos: [number, number] | number, times = 1) {
    if (times === 0)
      return this;
    const sourceFileText = this.getFullText();
    const positionRange = typeof positionRangeOrPos === "number" ? [positionRangeOrPos, positionRangeOrPos] as [number, number] : positionRangeOrPos;
    errors.throwIfRangeOutOfRange(positionRange, [0, sourceFileText.length], "positionRange");

    const startLinePos = getPreviousMatchingPos(sourceFileText, positionRange[0], char => char === CharCodes.NEWLINE);
    const endLinePos = getNextMatchingPos(sourceFileText, positionRange[1], char => char === CharCodes.CARRIAGE_RETURN || char === CharCodes.NEWLINE);

    const correctedText = StringUtils.indent(sourceFileText.substring(startLinePos, endLinePos), times, {
      indentText: this._context.manipulationSettings.getIndentationText(),
      indentSizeInSpaces: this._context.manipulationSettings._getIndentSizeInSpaces(),
      isInStringAtPos: pos => this.isInStringAtPos(pos + startLinePos),
    });

    replaceSourceFileTextForFormatting({
      sourceFile: this,
      newText: sourceFileText.substring(0, startLinePos) + correctedText + sourceFileText.substring(endLinePos),
    });

    return this;
  }

  /**
   * Asynchronously emits the source file as a JavaScript file.
   */
  emit(options?: SourceFileEmitOptions): Promise<EmitResult> {
    return this._context.program.emit({ targetSourceFile: this, ...options });
  }

  /**
   * Synchronously emits the source file as a JavaScript file.
   */
  emitSync(options?: SourceFileEmitOptions): EmitResult {
    return this._context.program.emitSync({ targetSourceFile: this, ...options });
  }

  /**
   * Gets the emit output of this source file.
   * @param options - Emit options.
   */
  getEmitOutput(options: { emitOnlyDtsFiles?: boolean; forceDtsEmit?: boolean } = {}): EmitOutput {
    this.#throwIfCompilerOwned();
    return this._context.languageService.getEmitOutput(this, options.emitOnlyDtsFiles || false, options.forceDtsEmit || false);
  }

  /**
   * Formats the source file text using the internal TypeScript formatting API.
   * @param settings - Format code settings.
   */
  formatText(settings: FormatCodeSettings = {}) {
    this.#throwIfCompilerOwned();
    replaceSourceFileTextForFormatting({
      sourceFile: this,
      newText: this._context.languageService.getFormattedDocumentText(this.getFilePath(), settings),
    });
  }

  /**
   * Transforms the source file using TypeScript compiler transformer factories and returns
   * this source file (experimental).
   *
   * WARNING: This will forget descendants of transformed nodes.
   * @param transformers - Compiler transformer factories to apply in order.
   */
  transform(transformers: ReadonlyArray<NodeTransformerFactory<ts.SourceFile>>): this;
  /**
   * Transforms the source file using the compiler api nodes and functions and returns
   * this source file (experimental).
   *
   * Return a `ts.Node` to replace the node, an array of `ts.Node` to splice multiple nodes,
   * or `traversal.remove()` to remove the node.
   *
   * WARNING: This will forget descendants of transformed nodes.
   * @param visitNode - Callback invoked for each visited node.
   */
  transform(visitNode: (traversal: TransformTraversalControl) => ts.Node | readonly ts.Node[] | TransformRemoveResult): this;
  transform(
    visitNodeOrTransformers:
      | ((traversal: TransformTraversalControl) => ts.Node | readonly ts.Node[] | TransformRemoveResult)
      | ReadonlyArray<NodeTransformerFactory<ts.SourceFile>>,
  ): this {
    if (ArrayUtils.isReadonlyArray(visitNodeOrTransformers))
      return super.transform(visitNodeOrTransformers) as this;
    return super.transform(visitNodeOrTransformers) as this;
  }

  /**
   * Refresh the source file from the file system.
   *
   * WARNING: When updating from the file system, this will "forget" any previously navigated nodes.
   * @returns What action ended up taking place.
   */
  async refreshFromFileSystem(): Promise<FileSystemRefreshResult> {
    const fileReadResult = await this._context.fileSystemWrapper.readFileOrNotExists(this.getFilePath(), this._context.getEncoding());
    return this.#refreshFromFileSystemInternal(fileReadResult);
  }

  /**
   * Synchronously refreshes the source file from the file system.
   *
   * WARNING: When updating from the file system, this will "forget" any previously navigated nodes.
   * @returns What action ended up taking place.
   */
  refreshFromFileSystemSync(): FileSystemRefreshResult {
    const fileReadResult = this._context.fileSystemWrapper.readFileOrNotExistsSync(this.getFilePath(), this._context.getEncoding());
    return this.#refreshFromFileSystemInternal(fileReadResult);
  }

  /**
   * Gets the relative path to the specified path.
   * @param fileOrDirPath - The file or directory path.
   */
  getRelativePathTo(fileOrDirPath: string): string;
  /**
   * Gets the relative path to another source file.
   * @param sourceFile - Source file.
   */
  getRelativePathTo(sourceFile: SourceFile): string;
  /**
   * Gets the relative path to another directory.
   * @param directory - Directory.
   */
  getRelativePathTo(directory: Directory): string;
  getRelativePathTo(sourceFileDirOrPath: SourceFile | Directory | string) {
    return this.getDirectory().getRelativePathTo(sourceFileDirOrPath);
  }

  /**
   * Gets the relative path to the specified file path as a module specifier.
   * @param filePath - File path.
   * @remarks To get to a directory, provide `path/to/directory/index.ts`.
   */
  getRelativePathAsModuleSpecifierTo(filePath: string): string;
  /**
   * Gets the relative path to the specified source file as a module specifier.
   * @param sourceFile - Source file.
   */
  getRelativePathAsModuleSpecifierTo(sourceFile: SourceFile): string;
  /**
   * Gets the relative path to the specified directory as a module specifier.
   * @param directory - Directory.
   */
  getRelativePathAsModuleSpecifierTo(directory: Directory): string;
  getRelativePathAsModuleSpecifierTo(sourceFileDirOrFilePath: SourceFile | Directory | string) {
    const moduleSpecifier = this.getDirectory().getRelativePathAsModuleSpecifierTo(sourceFileDirOrFilePath);
    if (!isModuleSpecifierExtensionRequired(this))
      return moduleSpecifier;
    const targetPath = sourceFileDirOrFilePath instanceof SourceFile
      ? sourceFileDirOrFilePath.getFilePath()
      : sourceFileDirOrFilePath instanceof Directory
      ? getDirectoryIndexFilePath(sourceFileDirOrFilePath)
      : sourceFileDirOrFilePath;
    return moduleSpecifier + (ModuleUtils.getModuleSpecifierExtension(targetPath, this._context.compilerOptions.get()) ?? "");
  }

  /**
   * Resolves a module specifier relative to this source file using the project's module resolution settings.
   * @param moduleSpecifier - Module specifier to resolve (ex. `"./foo"`, `"express"`).
   * @param options - Optional resolution options.
   */
  resolveModuleSpecifier(moduleSpecifier: string, options?: ResolveModuleSpecifierOptions): SourceFile | undefined {
    return this._context.resolveModuleSpecifier(moduleSpecifier, this, options);
  }

  /**
   * Resolves a module specifier relative to this source file using the project's module resolution settings,
   * or throws if it cannot be resolved.
   * @param moduleSpecifier - Module specifier to resolve (ex. `"./foo"`, `"express"`).
   * @param message - Optional error message.
   */
  resolveModuleSpecifierOrThrow(moduleSpecifier: string, message?: string | (() => string)): SourceFile;
  /**
   * Resolves a module specifier relative to this source file using the project's module resolution settings,
   * or throws if it cannot be resolved.
   * @param moduleSpecifier - Module specifier to resolve (ex. `"./foo"`, `"express"`).
   * @param options - Optional resolution options.
   * @param message - Optional error message.
   */
  resolveModuleSpecifierOrThrow(
    moduleSpecifier: string,
    options: ResolveModuleSpecifierOptions | undefined,
    message?: string | (() => string),
  ): SourceFile;
  resolveModuleSpecifierOrThrow(
    moduleSpecifier: string,
    optionsOrMessage?: ResolveModuleSpecifierOptions | string | (() => string),
    message?: string | (() => string),
  ): SourceFile {
    const parsed = ModuleUtils.parseResolveModuleSpecifierOrThrowArgs(optionsOrMessage, message);
    return errors.throwIfNullOrUndefined(
      this.resolveModuleSpecifier(moduleSpecifier, parsed.options),
      parsed.message ?? (() => `Could not resolve module specifier '${moduleSpecifier}' from '${this.getFilePath()}'.`),
      this,
    );
  }

  /**
   * Subscribe to when the source file is modified.
   * @param subscription - Subscription.
   * @param subscribe - Optional and defaults to true. Use an explicit false to unsubscribe.
   */
  onModified(subscription: (sender: SourceFile) => void, subscribe = true) {
    if (subscribe) {
      this.#modifiedEventContainer ??= new EventContainer<SourceFile>();
      this.#modifiedEventContainer.subscribe(subscription);
    } else {
      this.#modifiedEventContainer?.unsubscribe(subscription);
    }
    return this;
  }

  /**
   * Do an action the next time the source file is modified.
   * @param action - Action to run.
   * @internal
   */
  _doActionPreNextModification(action: () => void) {
    const container = this.#preModifiedEventContainer ??= new EventContainer<SourceFile>();
    const wrappedSubscription = () => {
      action();
      container.unsubscribe(wrappedSubscription);
    };
    container.subscribe(wrappedSubscription);
    return this;
  }

  /** @internal */
  _getPreModificationSpanCache() {
    let cache = this.#preModificationSpanCache?.deref();
    if (cache == null) {
      cache = new PreModificationSpanCache();
      this.#preModificationSpanCache = new WeakRef(cache);
    }
    return cache;
  }

  /** @internal */
  _firePreModified() {
    const cache = this.#preModificationSpanCache?.deref();
    this.#preModificationSpanCache = undefined;
    cache?.resolve(this);
    // memoize before the first modification while the compiler program still knows the original source file
    if (!this.#hasMemoizedIsFromExternalLibrary) {
      this.#hasMemoizedIsFromExternalLibrary = true;
      this.isFromExternalLibrary();
    }
    this.#preModifiedEventContainer?.fire(this);
  }

  /**
   * Organizes the imports in the file.
   *
   * WARNING! This will forget all the nodes in the file! It's best to do this after you're all done with the file.
   *
   * Takes no format settings or user preferences: the compiler's
   * organize-imports accepts neither.
   */
  organizeImports() {
    this.#throwIfCompilerOwned();
    this._context.languageService.organizeImports(this).forEach(fileTextChanges => fileTextChanges.applyChanges());
    return this;
  }

  /**
   * Code fix to add import declarations for identifiers that are referenced, but not imported in the source file.
   * @param formatSettings - Format code settings.
   *
   * There is no user preferences parameter — the compiler's code fixes do not
   * take one.
   */
  fixMissingImports(formatSettings: FormatCodeSettings = {}) {
    const combinedCodeFix = this._context.languageService.getCombinedCodeFix(this, "fixMissingImport", formatSettings);
    const sourceFile = this;

    for (const fileTextChanges of combinedCodeFix.getChanges()) {
      const changes = fileTextChanges.getTextChanges();
      removeUnnecessaryDoubleBlankLines(changes);
      applyTextChanges(changes);
    }

    return this;

    function removeUnnecessaryDoubleBlankLines(changes: TextChange[]) {
      changes.sort((a, b) => a.getSpan().getStart() - b.getSpan().getStart());
      // when a file has no imports, it will add a double newline to every change
      // so remove them except for the last change
      for (let i = 0; i < changes.length - 1; i++) { // skip last change
        const { compilerObject } = changes[i];
        compilerObject.newText = compilerObject.newText.replace(TRAILING_DOUBLE_NEWLINE_REGEX, "$1\n");
      }
    }

    function applyTextChanges(changes: ReadonlyArray<TextChange>) {
      for (let i = 0; i < changes.length; i++) {
        if (changes[i].compilerObject.span.length > 0) {
          applyReplacingTextChanges(changes);
          return;
        }
      }

      // group consecutive changes sharing the same start position (changes are already sorted by start)
      let addedLength = 0;
      let i = 0;
      while (i < changes.length) {
        const start = changes[i].compilerObject.span.start;
        const insertPos = start + addedLength;
        let newText = changes[i].getNewText();
        i++;
        while (i < changes.length && changes[i].compilerObject.span.start === start) {
          newText += changes[i].getNewText();
          i++;
        }

        insertIntoTextRange({
          sourceFile,
          insertPos,
          newText,
        });

        addedLength += newText.length;
      }
    }

    function applyReplacingTextChanges(changes: ReadonlyArray<TextChange>) {
      const fullText = sourceFile.getFullText();
      const ranges = getStatementRanges(changes);
      const edits = new Array<{ start: number; end: number; newText: string }>(ranges.length);
      for (let i = 0; i < ranges.length; i++) {
        const range = ranges[i];
        const rangeChanges = range.changes;
        let newText = "";
        let pos = range.start;
        for (let j = 0; j < rangeChanges.length; j++) {
          const change = rangeChanges[j].compilerObject;
          const changeStart = change.span.start;
          newText += fullText.slice(pos, changeStart) + change.newText;
          pos = changeStart + change.span.length;
        }
        newText += fullText.slice(pos, range.end);
        edits[i] = { start: range.start, end: range.end, newText };
      }

      // apply from the end of the file so the earlier positions stay valid
      for (let i = edits.length - 1; i >= 0; i--) {
        const { start, end, newText } = edits[i];
        if (start === end)
          insertIntoTextRange({ sourceFile, insertPos: start, newText });
        else {
          insertIntoParentTextRange({
            parent: sourceFile.getChildSyntaxListOrThrow(),
            insertPos: start,
            newText,
            replacing: { textLength: end - start },
          });
        }
      }
    }

    // widens changes within a statement to the whole statement so that other statements' nodes stay valid
    function getStatementRanges(changes: ReadonlyArray<TextChange>) {
      const ranges: { start: number; end: number; changes: TextChange[] }[] = [];
      const statements = sourceFile.compilerNode.statements;
      const compilerSourceFile = sourceFile.compilerNode;
      let stmtIdx = 0;
      for (let i = 0; i < changes.length; i++) {
        const change = changes[i];
        const span = change.compilerObject.span;
        const spanStart = span.start;
        const spanEnd = spanStart + span.length;
        let start = spanStart;
        let end = spanEnd;
        while (stmtIdx < statements.length && statements[stmtIdx].end <= spanStart)
          stmtIdx++;
        for (let j = stmtIdx; j < statements.length; j++) {
          const statement = statements[j];
          if (statement.pos >= spanEnd)
            break;
          const statementStart = statement.getStart(compilerSourceFile);
          if (statementStart < spanEnd && statement.end > spanStart) {
            start = Math.min(start, statementStart);
            end = Math.max(end, statement.end);
          }
        }

        const lastRange = ranges[ranges.length - 1];
        if (lastRange != null && (start < lastRange.end || start === lastRange.start)) {
          lastRange.end = Math.max(lastRange.end, end);
          lastRange.changes.push(change);
        } else {
          ranges.push({ start, end, changes: [change] });
        }
      }
      return ranges;
    }
  }

  /**
   * Applies the text changes to the source file.
   *
   * WARNING! This will forget all the nodes in the file! It's best to do this after you're all done with the file.
   * @param textChanges - Text changes.
   */
  applyTextChanges(textChanges: ReadonlyArray<ts.TextChange | TextChange>) {
    // do nothing if no changes
    if (textChanges.length === 0)
      return this;

    this.forgetDescendants();
    replaceNodeText({
      sourceFile: this._sourceFile,
      start: 0,
      replacingLength: this.getFullWidth(),
      newText: getTextFromTextChanges(this, textChanges),
    });
    return this;
  }

  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   */
  set(structure: Partial<SourceFileStructure>) {
    callBaseSet(SourceFileBase.prototype, this, structure);

    return this;
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): SourceFileStructure {
    return callBaseGetStructure<SourceFileSpecificStructure>(SourceFileBase.prototype, this, {
      kind: StructureKind.SourceFile,
    });
  }

  #refreshFromFileSystemInternal(fileReadResult: string | false): FileSystemRefreshResult {
    this.#throwIfCompilerOwned();
    if (fileReadResult === false) {
      this.forget();
      return FileSystemRefreshResult.Deleted;
    }

    const fileText = fileReadResult;
    if (fileText === this.getFullText())
      return FileSystemRefreshResult.NoChange;

    this.replaceText([0, this.getEnd()], fileText);
    this._setIsSaved(true); // saved when loaded from file system
    return FileSystemRefreshResult.Updated;
  }

  /**
   * Gets if this is a lib file the compiler carries inside the wasm module.
   *
   * Those have no path on any file system — see `isCompilerOwnedPath` — so every
   * operation that would read or write one is refused.
   */
  #isCompilerOwned() {
    return isCompilerOwnedPath(this.getFilePath());
  }

  #throwIfCompilerOwned() {
    if (this.#isCompilerOwned())
      throw new errors.InvalidOperationError(`This operation is not permitted on a lib file the compiler carries.`);
  }

  /** @internal */
  _isInProject() {
    return this._context.inProjectCoordinator.isSourceFileInProject(this);
  }

  /** @internal */
  _markAsInProject() {
    this._context.inProjectCoordinator.markSourceFileAsInProject(this);
  }
}

interface StringLiteralReferenceUpdate {
  stringLiteral: StringLiteral;
  sourceFile: SourceFile;
  updatedSpecifier?: string;
}

function updateStringLiteralReferences(
  nodeReferences: ReadonlyArray<StringLiteralReferenceUpdate>,
  options?: { suppressMoveDirty?: boolean },
) {
  if (nodeReferences.length === 0)
    return [];

  const seenLiterals = new Set<StringLiteral>();
  const editsBySourceFile = new Map<SourceFile, { literal: StringLiteral; start: number; end: number; newText: string }[]>();

  for (const { stringLiteral, sourceFile, updatedSpecifier: precomputedSpecifier } of nodeReferences) {
    if (seenLiterals.has(stringLiteral) || stringLiteral.wasForgotten() || sourceFile.wasForgotten())
      continue;
    seenLiterals.add(stringLiteral);

    const literalText = stringLiteral.getLiteralText();
    if (precomputedSpecifier == null && !ModuleUtils.isModuleSpecifierRelative(literalText))
      continue;

    const importer = stringLiteral._sourceFile;
    const updatedSpecifier = precomputedSpecifier ?? getUpdatedModuleSpecifier(importer, sourceFile, literalText);
    const newEscapedText = StringUtils.escapeForWithinString(updatedSpecifier, stringLiteral.getQuoteKind());
    const start = stringLiteral.getStart() + 1;
    const end = start + stringLiteral.getWidth() - 2;
    if (end - start === newEscapedText.length && importer.getFullText().startsWith(newEscapedText, start))
      continue;

    let edits = editsBySourceFile.get(importer);
    if (edits == null) {
      edits = [];
      editsBySourceFile.set(importer, edits);
    }
    edits.push({ literal: stringLiteral, start, end, newText: newEscapedText });
  }

  const forgottenUpdatedImporters: SourceFile[] = [];

  for (const [sourceFile, edits] of editsBySourceFile) {
    const applyEdits = () => {
      if (edits.length === 1) {
        const edit = edits[0];
        replaceNodeText({
          sourceFile,
          start: edit.start,
          replacingLength: edit.end - edit.start,
          newText: edit.newText,
        });
      } else {
        edits.sort((a, b) => a.start - b.start);
        const oldText = sourceFile.getFullText();
        let newText = "";
        let lastIndex = 0;
        for (const edit of edits) {
          newText += oldText.slice(lastIndex, edit.start) + edit.newText;
          lastIndex = edit.end;
        }
        newText += oldText.slice(lastIndex);
        replaceSourceFileTextForForgetChanged({ sourceFile, newText });
      }
    };

    if (options?.suppressMoveDirty)
      sourceFile._context.lazyReferenceCoordinator.runSuppressingMoveModification(sourceFile, applyEdits);
    else
      applyEdits();

    if (edits.some(e => e.literal.wasForgotten()))
      forgottenUpdatedImporters.push(sourceFile);
  }

  return forgottenUpdatedImporters;
}

const TRAILING_DOUBLE_NEWLINE_REGEX = /(\r?)\n\r?\n$/;
const MODULE_SPECIFIER_EXTENSION_REGEX = /\.([cm]?[jt]sx?|json)$/i;
const TS_SPECIFIER_EXTENSION_REGEX = /\.[cm]?tsx?$/i;
const DECLARATION_FILE_EXTENSION_REGEX = /\.d\.[cm]?ts$/i;
const ESM_EXTENSION_REGEX = /\.m[jt]s$/i;
const CJS_EXTENSION_REGEX = /\.c[jt]s$/i;
const DIRECTORY_INDEX_FILE_NAMES = [
  "index.ts",
  "index.tsx",
  "index.d.ts",
  "index.mts",
  "index.d.mts",
  "index.cts",
  "index.d.cts",
  "index.js",
  "index.jsx",
  "index.mjs",
  "index.cjs",
] as const;

function forgetTextRanges(textRanges: ReadonlyArray<TextRange> | undefined) {
  if (textRanges == null)
    return;
  for (let i = 0; i < textRanges.length; i++)
    textRanges[i]._forget();
}

function getUpdatedModuleSpecifier(importer: SourceFile, target: SourceFile, literalText: string) {
  // use the directory because the existing specifier decides whether to have an extension
  const directory = importer.getDirectory();
  const moduleSpecifier = directory.getRelativePathAsModuleSpecifierTo(target);
  const literalExtension = MODULE_SPECIFIER_EXTENSION_REGEX.exec(literalText)?.[0];
  if (literalExtension == null || isExtensionPartOfFileName(target, literalText, literalExtension))
    return moduleSpecifier;
  // the specifier won't match the relative path when node10 resolution collapses an index file
  if (!moduleSpecifier.endsWith(ModuleUtils.removeFileExtension(directory.getRelativePathTo(target))))
    return moduleSpecifier;
  const targetPath = target.getFilePath();
  const outputExtension = ModuleUtils.getModuleSpecifierExtension(targetPath, importer._context.compilerOptions.get());
  if (outputExtension == null)
    return moduleSpecifier;
  // a specifier with a typescript extension (allowImportingTsExtensions) refers to the target's actual extension
  const isTsSpecifier = TS_SPECIFIER_EXTENSION_REGEX.test(literalExtension);
  const isDeclarationFile = DECLARATION_FILE_EXTENSION_REGEX.test(targetPath);
  return moduleSpecifier + (isTsSpecifier && !isDeclarationFile ? targetPath.substring(ModuleUtils.removeFileExtension(targetPath).length) : outputExtension);
}

/** Gets if what looks like an extension is the end of the name (ex. `./data.json` for `data.json.d.ts`). */
function isExtensionPartOfFileName(target: SourceFile, literalText: string, literalExtension: string) {
  const extension = literalExtension.toLowerCase();
  const targetName = ModuleUtils.removeFileExtension(target.getBaseName()).toLowerCase();
  const literalName = literalText.substring(0, literalText.length - extension.length).toLowerCase();
  return targetName.endsWith(extension) && !literalName.endsWith(extension);
}

function getDirectoryIndexFilePath(directory: Directory) {
  for (let i = 0; i < DIRECTORY_INDEX_FILE_NAMES.length; i++) {
    const fileName = DIRECTORY_INDEX_FILE_NAMES[i];
    if (directory.getSourceFile(fileName) != null)
      return fileName;
  }
  return "index.ts";
}

function isModuleSpecifierExtensionRequired(sourceFile: SourceFile) {
  const compilerOptions = sourceFile._context.compilerOptions.get();
  const moduleResolution = getEmitModuleResolutionKind(compilerOptions);
  if (moduleResolution !== ModuleResolutionKind.Node16 && moduleResolution !== ModuleResolutionKind.NodeNext)
    return false;
  const filePath = sourceFile.getFilePath();
  if (ESM_EXTENSION_REGEX.test(filePath))
    return true;
  if (CJS_EXTENSION_REGEX.test(filePath))
    return false;
  const format = getImpliedNodeFormatForFile(
    filePath,
    sourceFile._context.getModuleResolutionHost(),
  );
  return format === ts.ModuleKind.ESNext;
}

function getImpliedNodeFormatForFile(filePath: StandardizedFilePath, host: ts.ModuleResolutionHost): ts.ResolutionMode {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".d.mts") || lower.endsWith(".mts") || lower.endsWith(".mjs"))
    return ts.ModuleKind.ESNext;
  if (lower.endsWith(".d.cts") || lower.endsWith(".cts") || lower.endsWith(".cjs"))
    return ts.ModuleKind.CommonJS;
  if (lower.endsWith(".d.ts") || lower.endsWith(".ts") || lower.endsWith(".tsx") || lower.endsWith(".js") || lower.endsWith(".jsx"))
    return getPackageJsonTypeForFile(filePath, host) === "module" ? ts.ModuleKind.ESNext : ts.ModuleKind.CommonJS;
  return undefined;
}

function getPackageJsonTypeForFile(filePath: StandardizedFilePath, host: ts.ModuleResolutionHost): string | undefined {
  let dir = FileUtils.getDirPath(filePath);
  while (true) {
    if (FileUtils.getBaseName(dir) === "node_modules")
      return undefined;
    const pkgPath = FileUtils.pathJoin(dir, "package.json");
    if (host.fileExists(pkgPath)) {
      const content = host.readFile(pkgPath);
      if (content != null) {
        try {
          const parsed = JSON.parse(content);
          return typeof parsed?.type === "string" ? parsed.type : undefined;
        } catch {
          return undefined;
        }
      }
      return undefined;
    }
    const parent = FileUtils.getDirPath(dir);
    if (parent === dir)
      return undefined;
    dir = parent;
  }
}

function getReferencingNodeFromStringLiteral(literal: StringLiteral) {
  const compilerParent = literal.compilerNode.parent;
  if (compilerParent == null)
    return literal.getParentOrThrow() as SourceFileReferencingNodes;
  const compilerGrandParent = compilerParent.parent;
  if (compilerGrandParent != null && compilerGrandParent.kind === SyntaxKind.ImportEqualsDeclaration)
    return literal._getNodeFromCompilerNode(compilerGrandParent) as SourceFileReferencingNodes;
  return literal._getNodeFromCompilerNode(compilerParent) as SourceFileReferencingNodes;
}

function collectJSDocImportModuleSpecifiers(sourceFile: ts.SourceFile): Map<string, ts.StringLiteral> {
  const result = new Map<string, ts.StringLiteral>();
  const visit = (node: ts.Node) => {
    const jsDocs = (node as ts.Node & { jsDoc?: readonly ts.JSDoc[] }).jsDoc;
    if (jsDocs != null) {
      for (const jsDoc of jsDocs) {
        if (jsDoc.tags == null)
          continue;
        for (const tag of jsDoc.tags) {
          if (ts.isJSDocImportTag(tag) && ts.isStringLiteral(tag.moduleSpecifier))
            result.set(`${tag.moduleSpecifier.pos}:${tag.moduleSpecifier.end}`, tag.moduleSpecifier);
        }
      }
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return result;
}
