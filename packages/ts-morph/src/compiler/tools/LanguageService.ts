import { createHosts, EditorSettings, errors, ObjectUtils, ResolutionHost, StringUtils, SyntaxKind, ts } from "@ts-morph/common";
import { getTextFromTextChanges } from "../../manipulation";
import { ProjectContext } from "../../ProjectContext";
import { fillDefaultEditorSettings, fillDefaultFormatCodeSettings } from "../../utils";
import { disposeSymbol } from "../../utils/disposeSymbol";
import { Node } from "../ast/common";
import { SourceFile } from "../ast/module";
import { getLanguageServiceError } from "./allowJsErrors";
import { FormatCodeSettings, RenameOptions, UserPreferences } from "./inputs";
import { Program } from "./Program";
import {
  CodeFixAction,
  CombinedCodeActions,
  DefinitionInfo,
  DiagnosticWithLocation,
  EmitOutput,
  FileTextChanges,
  ImplementationLocation,
  RefactorEditInfo,
  RenameLocation,
  TextChange,
} from "./results";
import { findDocumentSpanNode } from "./results/PreModificationSpanCache";

/** @internal */
export interface LanguageServiceCreationParams {
  context: ProjectContext;
  configFileParsingDiagnostics: ts.Diagnostic[];
  projectReferences?: ReadonlyArray<ts.ProjectReference>;
  resolutionHost?: ResolutionHost;
  skipLoadingLibFiles: boolean | undefined;
  libFolderPath: string | undefined;
}

export class LanguageService {
  /** @internal */
  #compilerObject: ts.LanguageService | undefined;
  /** @internal */
  #compilerHost: ts.CompilerHost | undefined;
  /** @internal */
  #program: Program;
  /** @internal */
  #context: ProjectContext;
  /** @internal */
  #projectVersion = 0;
  /** @internal */
  #synchronizedProjectVersion: number | undefined;
  /** @internal */
  #isDisposed = false;
  /** @internal */
  readonly #onSourceFileAdded: (sourceFile: SourceFile) => void;
  /** @internal */
  readonly #onSourceFileRemoved: () => void;
  /** @internal */
  readonly #onSourceFileMarkedInProject: () => void;
  /** @internal */
  readonly #getRootNames: () => string[];

  /**
   * Gets the compiler language service.
   */
  get compilerObject(): ts.LanguageService {
    if (this.#compilerObject == null)
      throw new errors.InvalidOperationError("Cannot perform this operation on a disposed LanguageService.");
    return this.#compilerObject;
  }

  /** @private */
  constructor(params: LanguageServiceCreationParams) {
    this.#context = params.context;

    const { languageServiceHost, compilerHost } = createHosts({
      transactionalFileSystem: this.#context.fileSystemWrapper,
      sourceFileContainer: this.#context.getSourceFileContainer(),
      compilerOptions: this.#context.compilerOptions,
      getNewLine: () => this.#context.manipulationSettings.getNewLineKindAsString(),
      getProjectVersion: () => `${this.#projectVersion}`,
      getProjectReferences: params.projectReferences != null ? () => params.projectReferences : undefined,
      resolutionHost: params.resolutionHost ?? {},
      libFolderPath: params.libFolderPath,
      skipLoadingLibFiles: params.skipLoadingLibFiles,
    });

    this.#getRootNames = () => Array.from(this.#context.compilerFactory.getInProjectSourceFilePaths());
    languageServiceHost.getScriptFileNames = () => {
      this.#synchronizedProjectVersion = this.#projectVersion;
      return this.#getRootNames();
    };

    this.#compilerHost = compilerHost;
    this.#compilerObject = ts.createLanguageService(languageServiceHost, this.#context.compilerFactory.documentRegistry);
    this.#program = new Program({
      context: this.#context,
      rootNames: this.#getRootNames,
      host: this.#compilerHost,
      configFileParsingDiagnostics: params.configFileParsingDiagnostics,
      projectReferences: params.projectReferences,
    });

    this.#onSourceFileAdded = sourceFile => {
      // Only reset if the user is explicitly adding the source file.
      // Otherwise it might have just been the TypeScript compiler
      // doing some analysis and pulling in a new lib file or other file.
      if (sourceFile._isInProject())
        this._reset();
    };
    this.#onSourceFileRemoved = () => this._reset();
    this.#onSourceFileMarkedInProject = () => this._reset();
    this.#context.compilerFactory.onSourceFileAdded(this.#onSourceFileAdded);
    this.#context.compilerFactory.onSourceFileRemoved(this.#onSourceFileRemoved);
    this.#context.inProjectCoordinator.onSourceFileMarkedInProject(this.#onSourceFileMarkedInProject);
  }

  /**
   * Resets the program. This should be done whenever any modifications happen.
   * @internal
   */
  _reset() {
    if (this.#isDisposed || this.#compilerHost == null)
      return;
    this.#memoizeExternalLibraryFilesFromSynchronizedProgram();
    this.#projectVersion += 1;
    this.#program._reset(this.#getRootNames, this.#compilerHost);
  }

  /** @internal */
  _incrementProjectVersion() {
    if (this.#isDisposed)
      return;
    this.#memoizeExternalLibraryFilesFromSynchronizedProgram();
    this.#projectVersion += 1;
  }

  /** @internal */
  _getSynchronizedProgram(): ts.Program | undefined {
    if (this.#isDisposed || this.#compilerObject == null || this.#synchronizedProjectVersion !== this.#projectVersion)
      return undefined;
    return this.#compilerObject.getProgram();
  }

  /**
   * Gets the language service's program.
   */
  getProgram() {
    return this.#program;
  }

  /**
   * Gets the definitions for the specified node.
   * @param node - Node.
   */
  getDefinitions(node: Node): DefinitionInfo[] {
    return this.getDefinitionsAtPosition(node._sourceFile, node.getStart());
  }

  /**
   * Gets the definitions at the specified position.
   * @param sourceFile - Source file.
   * @param pos - Position.
   */
  getDefinitionsAtPosition(sourceFile: SourceFile, pos: number): DefinitionInfo[] {
    const filePath = sourceFile.getFilePath();
    let results: ReadonlyArray<ts.DefinitionInfo> | undefined;
    try {
      results = this.compilerObject.getDefinitionAtPosition(filePath, pos);
    } catch (err) {
      throw getLanguageServiceError(this.#context, filePath, err);
    }
    return (results || []).map(info => this.#context.compilerFactory.getDefinitionInfo(info));
  }

  /**
   * Gets the implementations for the specified node.
   * @param node - Node.
   */
  getImplementations(node: Node): ImplementationLocation[] {
    return this.getImplementationsAtPosition(node._sourceFile, node.getStart());
  }

  /**
   * Gets the implementations at the specified position.
   * @param sourceFile - Source file.
   * @param pos - Position.
   */
  getImplementationsAtPosition(sourceFile: SourceFile, pos: number): ImplementationLocation[] {
    const filePath = sourceFile.getFilePath();
    let results: ReadonlyArray<ts.ImplementationLocation> | undefined;
    try {
      results = this.compilerObject.getImplementationAtPosition(filePath, pos);
    } catch (err) {
      throw getLanguageServiceError(this.#context, filePath, err);
    }
    return (results || []).map(location => new ImplementationLocation(this.#context, location));
  }

  /**
   * Finds references based on the specified node.
   * @param node - Node to find references for.
   */
  findReferences(node: Node) {
    return this.findReferencesAtPosition(node._sourceFile, node.getStart());
  }

  /**
   * Finds the nodes that reference the definition(s) of the specified node.
   * @param node - Node.
   */
  findReferencesAsNodes(node: Node) {
    const filePath = node._sourceFile.getFilePath();
    const start = node.getStart();
    let referencedSymbols: ts.ReferencedSymbol[] | undefined;
    try {
      referencedSymbols = this.compilerObject.findReferences(filePath, start);
    } catch (err) {
      throw getLanguageServiceError(this.#context, filePath, err);
    }
    const results: Node[] = [];
    let lastFileName: string | undefined;
    let lastSourceFile: SourceFile | undefined;

    for (const referencedSymbol of referencedSymbols || []) {
      const isAlias = referencedSymbol.definition.kind === ts.ScriptElementKind.alias;
      const references = referencedSymbol.references;
      for (let i = 0; i < references.length; i++) {
        // the first reference always seems to be the main definition... the other definitions
        // could be constructed in initializers or elsewhere
        const reference = references[i];
        if (isAlias || !reference.isDefinition || i > 0) {
          if (reference.fileName !== lastFileName) {
            lastFileName = reference.fileName;
            lastSourceFile = this.#context.compilerFactory.addOrGetSourceFileFromFilePath(
              this.#context.fileSystemWrapper.getStandardizedAbsolutePath(reference.fileName),
              {
                markInProject: false,
                scriptKind: undefined,
              },
            )!;
          }
          results.push(findDocumentSpanNode(lastSourceFile!, reference.textSpan.start, reference.textSpan.length));
        }
      }
    }

    return results;
  }

  /**
   * Finds references based on the specified position.
   * @param sourceFile - Source file.
   * @param pos - Position to find the reference at.
   */
  findReferencesAtPosition(sourceFile: SourceFile, pos: number) {
    const filePath = sourceFile.getFilePath();
    let results: ts.ReferencedSymbol[] | undefined;
    try {
      results = this.compilerObject.findReferences(filePath, pos);
    } catch (err) {
      throw getLanguageServiceError(this.#context, filePath, err);
    }
    return (results || []).map(s => this.#context.compilerFactory.getReferencedSymbol(s));
  }

  /**
   * Find the rename locations for the specified node.
   * @param node - Node to get the rename locations for.
   * @param options - Options for renaming.
   */
  findRenameLocations(node: Node, options: RenameOptions = {}): RenameLocation[] {
    const filePath = node._sourceFile.getFilePath();
    const start = node.getStart();
    const usePrefixAndSuffixText = options.usePrefixAndSuffixText == null
      ? this.#context.manipulationSettings.getUsePrefixAndSuffixTextForRename()
      : options.usePrefixAndSuffixText;
    let renameLocations: ReadonlyArray<ts.RenameLocation> | undefined;
    try {
      renameLocations = this.compilerObject.findRenameLocations(
        filePath,
        start,
        options.renameInStrings || false,
        options.renameInComments || false,
        usePrefixAndSuffixText,
      );
    } catch (err) {
      throw getLanguageServiceError(this.#context, filePath, err);
    }
    return (renameLocations || []).map(l => new RenameLocation(this.#context, l));
  }

  /**
   * Gets the suggestion diagnostics.
   * @param filePathOrSourceFile - The source file or file path to get suggestions for.
   */
  getSuggestionDiagnostics(filePathOrSourceFile: SourceFile | string): DiagnosticWithLocation[] {
    const filePath = this.#getFilePathFromFilePathOrSourceFile(filePathOrSourceFile);
    let suggestionDiagnostics: ts.DiagnosticWithLocation[];
    try {
      suggestionDiagnostics = this.compilerObject.getSuggestionDiagnostics(filePath);
    } catch (err) {
      throw getLanguageServiceError(this.#context, filePath, err);
    }
    return suggestionDiagnostics.map(d => this.#context.compilerFactory.getDiagnosticWithLocation(d));
  }

  /**
   * Gets the formatting edits for a range.
   * @param filePath - File path.
   * @param range - Position range.
   * @param formatSettings - Format code settings.
   */
  getFormattingEditsForRange(filePath: string, range: [number, number], formatSettings: FormatCodeSettings) {
    return (this.compilerObject.getFormattingEditsForRange(
      filePath,
      range[0],
      range[1],
      this.#getFilledSettings(formatSettings),
    ) || []).map(e => new TextChange(e));
  }

  /**
   * Gets the formatting edits for a document.
   * @param filePath - File path of the source file.
   * @param formatSettings - Format code settings.
   */
  getFormattingEditsForDocument(filePath: string, formatSettings: FormatCodeSettings) {
    const standardizedFilePath = this.#context.fileSystemWrapper.getStandardizedAbsolutePath(filePath);
    return (this.compilerObject.getFormattingEditsForDocument(standardizedFilePath, this.#getFilledSettings(formatSettings)) || [])
      .map(e => new TextChange(e));
  }

  /**
   * Gets the formatted text for a document.
   * @param filePath - File path of the source file.
   * @param formatSettings - Format code settings.
   */
  getFormattedDocumentText(filePath: string, formatSettings: FormatCodeSettings) {
    const standardizedFilePath = this.#context.fileSystemWrapper.getStandardizedAbsolutePath(filePath);
    const sourceFile = this.#context.compilerFactory.getSourceFileFromCacheFromFilePath(standardizedFilePath);
    if (sourceFile == null)
      throw new errors.FileNotFoundError(standardizedFilePath);

    formatSettings = this.#getFilledSettings(formatSettings);
    const formattingEdits = this.getFormattingEditsForDocument(standardizedFilePath, formatSettings);
    const newLineChar = formatSettings.newLineCharacter!;
    let newText = getTextFromTextChanges(sourceFile, formattingEdits).replace(/\r?\n/g, newLineChar);

    if (formatSettings.ensureNewLineAtEndOfFile && !newText.endsWith(newLineChar))
      newText += newLineChar;

    return newText;
  }

  /**
   * Gets the emit output of a source file.
   * @param sourceFile - Source file.
   * @param emitOnlyDtsFiles - Whether to only emit the d.ts files.
   * @param forceDtsEmit - Whether to force emitting d.ts files even when disabled by compiler options.
   */
  getEmitOutput(sourceFile: SourceFile, emitOnlyDtsFiles?: boolean, forceDtsEmit?: boolean): EmitOutput;
  /**
   * Gets the emit output of a source file.
   * @param filePath - File path.
   * @param emitOnlyDtsFiles - Whether to only emit the d.ts files.
   * @param forceDtsEmit - Whether to force emitting d.ts files even when disabled by compiler options.
   */
  getEmitOutput(filePath: string, emitOnlyDtsFiles?: boolean, forceDtsEmit?: boolean): EmitOutput;
  /** @internal */
  getEmitOutput(filePathOrSourceFile: SourceFile | string, emitOnlyDtsFiles?: boolean, forceDtsEmit?: boolean): EmitOutput;
  getEmitOutput(filePathOrSourceFile: SourceFile | string, emitOnlyDtsFiles?: boolean, forceDtsEmit?: boolean): EmitOutput {
    const filePath = this.#getFilePathFromFilePathOrSourceFile(filePathOrSourceFile);
    const compilerObject = this.compilerObject;
    return new EmitOutput(this.#context, getCompilerEmitOutput());

    function getCompilerEmitOutput(): ts.EmitOutput {
      const program = compilerObject.getProgram();
      if (program == null || program.getSourceFile(filePath) == null)
        return { emitSkipped: true, outputFiles: [], diagnostics: [] };
      return compilerObject.getEmitOutput(filePath, emitOnlyDtsFiles, forceDtsEmit);
    }
  }

  /**
   * Gets the indentation at the specified position.
   * @param sourceFile - Source file.
   * @param position - Position.
   * @param settings - Editor settings.
   */
  getIdentationAtPosition(sourceFile: SourceFile, position: number, settings?: EditorSettings): number;
  /**
   * Gets the indentation at the specified position.
   * @param filePath - File path.
   * @param position - Position.
   * @param settings - Editor settings.
   */
  getIdentationAtPosition(filePath: string, position: number, settings?: EditorSettings): number;
  getIdentationAtPosition(filePathOrSourceFile: SourceFile | string, position: number, settings?: EditorSettings): number {
    const filePath = this.#getFilePathFromFilePathOrSourceFile(filePathOrSourceFile);
    if (settings == null)
      settings = this.#context.manipulationSettings.getEditorSettings();
    else
      fillDefaultEditorSettings(settings, this.#context.manipulationSettings);
    const sourceFile = typeof filePathOrSourceFile === "string"
      ? this.#context.compilerFactory.getSourceFileFromCacheFromFilePath(filePath)
      : filePathOrSourceFile;
    if (sourceFile != null) {
      const indentation = getIndentationAfterLocalExport(sourceFile.compilerNode, position, settings);
      if (indentation != null)
        return indentation;
    }
    return this.compilerObject.getIndentationAtPosition(filePath, position, settings);
  }

  /**
   * Gets the file text changes for organizing the imports in a source file.
   *
   * @param sourceFile - Source file.
   * @param formatSettings - Format code settings.
   * @param userPreferences - User preferences for refactoring.
   */
  organizeImports(sourceFile: SourceFile, formatSettings?: FormatCodeSettings, userPreferences?: UserPreferences): FileTextChanges[];
  /**
   * Gets the file text changes for organizing the imports in a source file.
   *
   * @param filePath - File path of the source file.
   * @param formatSettings - Format code settings.
   * @param userPreferences - User preferences for refactoring.
   */
  organizeImports(filePath: string, formatSettings?: FormatCodeSettings, userPreferences?: UserPreferences): FileTextChanges[];
  organizeImports(
    filePathOrSourceFile: string | SourceFile,
    formatSettings: FormatCodeSettings = {},
    userPreferences: UserPreferences = {},
  ): FileTextChanges[] {
    const filePath = this.#getFilePathFromFilePathOrSourceFile(filePathOrSourceFile);
    const scope: ts.OrganizeImportsArgs = {
      type: "file",
      fileName: filePath,
    };
    const filledSettings = this.#getFilledSettings(formatSettings);
    const filledPreferences = this.#getFilledUserPreferences(userPreferences);
    let results: ReadonlyArray<ts.FileTextChanges>;
    try {
      results = this.compilerObject.organizeImports(scope, filledSettings, filledPreferences);
    } catch (err) {
      throw getLanguageServiceError(this.#context, filePath, err);
    }
    return results.map(fileTextChanges => new FileTextChanges(this.#context, fileTextChanges));
  }

  /**
   * Gets the edit information for applying a refactor at a the provided position in a source file.
   * @param filePathOrSourceFile - File path or source file to get the edits for.
   * @param formatSettings - Fomat code settings.
   * @param positionOrRange - Position in the source file where to apply given refactor.
   * @param refactorName - Refactor name.
   * @param actionName - Refactor action name.
   * @param preferences - User preferences for refactoring.
   */
  getEditsForRefactor(
    filePathOrSourceFile: string | SourceFile,
    formatSettings: FormatCodeSettings,
    positionOrRange: number | { getPos(): number; getEnd(): number },
    refactorName: string,
    actionName: string,
    preferences: UserPreferences = {},
  ): RefactorEditInfo | undefined {
    const filePath = this.#getFilePathFromFilePathOrSourceFile(filePathOrSourceFile);
    const position = typeof positionOrRange === "number" ? positionOrRange : { pos: positionOrRange.getPos(), end: positionOrRange.getEnd() };
    const filledSettings = this.#getFilledSettings(formatSettings);
    const filledPreferences = this.#getFilledUserPreferences(preferences);
    let compilerObject: ts.RefactorEditInfo | undefined;
    try {
      compilerObject = this.compilerObject.getEditsForRefactor(
        filePath,
        filledSettings,
        position,
        refactorName,
        actionName,
        filledPreferences,
      );
    } catch (err) {
      throw getLanguageServiceError(this.#context, filePath, err);
    }

    return compilerObject != null ? new RefactorEditInfo(this.#context, compilerObject) : undefined;
  }

  /**
   * Gets file changes and actions to perform for the provided fixId.
   * @param filePathOrSourceFile - File path or source file to get the combined code fixes for.
   * @param fixId - Identifier for the code fix (ex. "fixMissingImport"). These ids are found in the `ts.codefix` namespace in the compiler api source.
   * @param formatSettings - Format code settings.
   * @param preferences - User preferences for refactoring.
   */
  getCombinedCodeFix(filePathOrSourceFile: string | SourceFile, fixId: {}, formatSettings: FormatCodeSettings = {}, preferences: UserPreferences = {}) {
    const filePath = this.#getFilePathFromFilePathOrSourceFile(filePathOrSourceFile);
    const filledSettings = this.#getFilledSettings(formatSettings);
    const filledPreferences = this.#getFilledUserPreferences(preferences || {});
    let compilerResult: ts.CombinedCodeActions;
    try {
      compilerResult = this.compilerObject.getCombinedCodeFix(
        {
          type: "file",
          fileName: filePath,
        },
        fixId,
        filledSettings,
        filledPreferences,
      );
    } catch (err) {
      throw getLanguageServiceError(this.#context, filePath, err);
    }

    return new CombinedCodeActions(this.#context, compilerResult);
  }

  /**
   * Gets the edit information for applying a code fix at the provided text range in a source file.
   * @param filePathOrSourceFile - File path or source file to get the code fixes for.
   * @param start - Start position of the text range to be fixed.
   * @param end - End position of the text range to be fixed.
   * @param errorCodes - One or more error codes associated with the code fixes to retrieve.
   * @param formatOptions - Format code settings.
   * @param preferences - User preferences for refactoring.
   */
  getCodeFixesAtPosition(
    filePathOrSourceFile: string | SourceFile,
    start: number,
    end: number,
    errorCodes: ReadonlyArray<number>,
    formatOptions: FormatCodeSettings = {},
    preferences: UserPreferences = {},
  ): CodeFixAction[] {
    const filePath = this.#getFilePathFromFilePathOrSourceFile(filePathOrSourceFile);
    const filledSettings = this.#getFilledSettings(formatOptions);
    const filledPreferences = this.#getFilledUserPreferences(preferences || {});
    let compilerResult: ReadonlyArray<ts.CodeFixAction>;
    try {
      compilerResult = this.compilerObject.getCodeFixesAtPosition(
        filePath,
        start,
        end,
        errorCodes,
        filledSettings,
        filledPreferences,
      );
    } catch (err) {
      throw getLanguageServiceError(this.#context, filePath, err);
    }

    return compilerResult.map(compilerObject => new CodeFixAction(this.#context, compilerObject));
  }

  /**
   * Disposes the language service, releasing the underlying compiler language service and program resources.
   * Safe to call multiple times.
   */
  dispose(): void {
    if (this.#isDisposed)
      return;

    this.#isDisposed = true;
    this.#context.compilerFactory.onSourceFileAdded(this.#onSourceFileAdded, false);
    this.#context.compilerFactory.onSourceFileRemoved(this.#onSourceFileRemoved, false);
    this.#context.inProjectCoordinator.onSourceFileMarkedInProject(this.#onSourceFileMarkedInProject, false);
    const compilerObject = this.#compilerObject;
    this.#compilerObject = undefined;
    this.#compilerHost = undefined;
    this.#synchronizedProjectVersion = undefined;
    try {
      compilerObject?.dispose();
    } finally {
      this.#program._dispose();
    }
  }

  /**
   * Disposes the language service, releasing the underlying compiler language service and program resources.
   */
  [disposeSymbol](): void {
    this.dispose();
  }

  /** @internal */
  #memoizeExternalLibraryFilesFromSynchronizedProgram() {
    const program = this._getSynchronizedProgram();
    if (program != null)
      this.#context.inProjectCoordinator.memoizeExternalLibraryFiles(program);
  }

  /** @internal */
  #getFilePathFromFilePathOrSourceFile(filePathOrSourceFile: SourceFile | string) {
    const filePath = typeof filePathOrSourceFile === "string"
      ? this.#context.fileSystemWrapper.getStandardizedAbsolutePath(filePathOrSourceFile)
      : filePathOrSourceFile.getFilePath();
    if (!this.#context.compilerFactory.containsSourceFileAtPath(filePath))
      throw new errors.FileNotFoundError(filePath);
    return filePath;
  }

  /** @internal */
  #getFilledSettings(settings: FormatCodeSettings) {
    if ((settings as any)["_filled"]) // optimization
      return settings;

    settings = Object.assign(this.#context.getFormatCodeSettings(), settings);
    fillDefaultFormatCodeSettings(settings, this.#context.manipulationSettings);
    (settings as any)["_filled"] = true;
    return settings;
  }

  /** @internal */
  #getFilledUserPreferences(userPreferences: UserPreferences) {
    return Object.assign(this.#context.getUserPreferences(), userPreferences);
  }
}

// TypeScript's SmartIndenter treats semicolon-terminated local export declarations
// (`export { T };`, `export type { T };`, `export {};`) as incomplete because they
// lack a moduleSpecifier, adding an extra indentation level to whatever follows them.
function getIndentationAfterLocalExport(sourceFile: ts.SourceFile, position: number, settings: EditorSettings): number | undefined {
  if (settings.indentStyle === ts.IndentStyle.None || settings.indentStyle === ts.IndentStyle.Block)
    return undefined;
  const text = sourceFile.text;
  if (position < 0 || position > text.length)
    return undefined;

  const match = findPrecedingLocalExportDeclaration(sourceFile, position);
  if (match == null)
    return undefined;

  const { exportDecl, nextStatement } = match;
  if (isInsideMultiLineComment(text, exportDecl.end, position))
    return undefined;

  const parent = exportDecl.parent;
  if (ts.isSourceFile(parent))
    return settings.baseIndentSize ?? 0;

  if (ts.isModuleBlock(parent)) {
    const positionLine = sourceFile.getLineAndCharacterOfPosition(position).line;
    const blockStartLine = sourceFile.getLineAndCharacterOfPosition(parent.getStart(sourceFile)).line;
    let indentationDelta = positionLine !== blockStartLine ? (settings.indentSize ?? 4) : 0;

    if (nextStatement != null) {
      const nextStart = nextStatement.getStart(sourceFile);
      if (text[nextStart] === "{" && positionLine === sourceFile.getLineAndCharacterOfPosition(nextStart).line)
        indentationDelta = 0;
    } else if (text[parent.end - 1] === "}" && positionLine === sourceFile.getLineAndCharacterOfPosition(parent.end - 1).line) {
      indentationDelta = 0;
    }

    let container: ts.Node = parent.parent;
    while (container.parent != null && ts.isModuleDeclaration(container.parent))
      container = container.parent;

    return getLineIndentationColumn(sourceFile, container.getStart(sourceFile), settings) + indentationDelta;
  }

  return undefined;
}

function findPrecedingLocalExportDeclaration(
  sourceFile: ts.SourceFile,
  position: number,
): { exportDecl: ts.ExportDeclaration; nextStatement: ts.Statement | undefined } | undefined {
  let statements = sourceFile.statements;
  while (statements.length > 0) {
    let low = 0;
    let high = statements.length - 1;
    let index = -1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (statements[mid].getStart(sourceFile) < position) {
        index = mid;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }

    // skip zero-width statements created by syntax errors
    while (index >= 0 && statements[index].getStart(sourceFile) >= statements[index].end)
      index--;

    if (index < 0)
      return undefined;

    const statement = statements[index];
    if (position < statement.end) {
      if (!ts.isModuleDeclaration(statement))
        return undefined;

      let body = statement.body;
      while (body != null && ts.isModuleDeclaration(body))
        body = body.body;

      if (body == null || !ts.isModuleBlock(body) || position <= body.getStart(sourceFile))
        return undefined;

      statements = body.statements;
      continue;
    }

    if (ts.isExportDeclaration(statement) && statement.moduleSpecifier == null && sourceFile.text[statement.end - 1] === ";") {
      let nextStatement: ts.Statement | undefined;
      for (let i = index + 1; i < statements.length; i++) {
        if (statements[i].getStart(sourceFile) < statements[i].end) {
          nextStatement = statements[i];
          break;
        }
      }
      return { exportDecl: statement, nextStatement };
    }

    return undefined;
  }

  return undefined;
}

function isInsideMultiLineComment(text: string, searchPos: number, position: number) {
  return hasContainingMultiLineComment(ts.getTrailingCommentRanges(text, searchPos))
    || hasContainingMultiLineComment(ts.getLeadingCommentRanges(text, searchPos));

  function hasContainingMultiLineComment(ranges: ts.CommentRange[] | undefined) {
    if (ranges == null)
      return false;
    for (const range of ranges) {
      if (
        range.kind === SyntaxKind.MultiLineCommentTrivia
        && range.pos < position
        && (position < range.end || (position === range.end && position === text.length))
      ) {
        return true;
      }
    }
    return false;
  }
}

function getLineIndentationColumn(sourceFile: ts.SourceFile, pos: number, settings: EditorSettings) {
  const text = sourceFile.text;
  const lineStart = StringUtils.getLineStartFromPos(text, pos);
  const tabSize = settings.tabSize ?? 4;
  let column = 0;
  for (let i = lineStart; i < text.length; i++) {
    const ch = text[i];
    if (ch === " ")
      column += 1;
    else if (ch === "\t")
      column += tabSize - (column % tabSize);
    else
      break;
  }
  return column;
}
