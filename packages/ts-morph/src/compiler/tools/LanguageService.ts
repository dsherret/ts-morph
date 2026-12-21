import { createHosts, EditorSettings, errors, ResolutionHost, StandardizedFilePath, StringUtils, SyntaxKind, ts } from "@ts-morph/common";
import { getTextFromTextChanges } from "../../manipulation";
import { ProjectContext } from "../../ProjectContext";
import { fillDefaultEditorSettings, fillDefaultFormatCodeSettings } from "../../utils";
import { disposeSymbol } from "../../utils/disposeSymbol";
import { Node } from "../ast/common";
import { SourceFile } from "../ast/module";
import { FormatCodeSettings, GetCompletionsAtPositionOptions, RenameOptions, UserPreferences } from "./inputs";
import { Program } from "./Program";
import {
  ApplicableRefactorInfo,
  CallHierarchyIncomingCall,
  CallHierarchyItem,
  CallHierarchyOutgoingCall,
  CodeFixAction,
  CombinedCodeActions,
  CompletionEntryDetails,
  CompletionInfo,
  DefinitionInfo,
  DiagnosticWithLocation,
  EmitOutput,
  FileTextChanges,
  ImplementationLocation,
  QuickInfo,
  RefactorEditInfo,
  ReferenceEntry,
  RenameLocation,
  TextChange,
} from "./results";
import { findDocumentSpanNode } from "./results/PreModificationSpanCache";

const NO_MARK_IN_PROJECT_OPTIONS = { markInProject: false, scriptKind: undefined } as const;

interface TsFormattingInternal {
  SmartIndenter?: {
    getIndentation?: (position: number, sourceFile: ts.SourceFile, options: ts.EditorSettings) => number;
  };
  formatDocument?: (sourceFile: ts.SourceFile, formatContext: unknown) => ts.TextChange[];
  formatSelection?: (start: number, end: number, sourceFile: ts.SourceFile, formatContext: unknown) => ts.TextChange[];
  getFormatContext?: (options: ts.FormatCodeSettings, host: ts.LanguageServiceHost) => unknown;
}

const tsFormatting = (ts as unknown as { formatting?: TsFormattingInternal }).formatting;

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
  #languageServiceHost: ts.LanguageServiceHost | undefined;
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
    this.#languageServiceHost = languageServiceHost;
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
    const results = this.compilerObject.getDefinitionAtPosition(sourceFile.getFilePath(), pos);
    if (results == null || results.length === 0)
      return [];
    const { compilerFactory } = this.#context;
    const mapped = new Array<DefinitionInfo>(results.length);
    for (let i = 0; i < results.length; i++)
      mapped[i] = compilerFactory.getDefinitionInfo(results[i]);
    return mapped;
  }

  /**
   * Gets the type definitions for the specified node.
   * @param node - Node.
   */
  getTypeDefinitions(node: Node): DefinitionInfo[] {
    return this.getTypeDefinitionsAtPosition(node._sourceFile, node.getStart());
  }

  /**
   * Gets the type definitions at the specified position.
   * @param filePathOrSourceFile - File path or source file.
   * @param position - Position.
   */
  getTypeDefinitionsAtPosition(filePathOrSourceFile: string | SourceFile, position: number): DefinitionInfo[] {
    const compilerObject = this.compilerObject;
    const filePath = this.#getFilePathFromFilePathOrSourceFile(filePathOrSourceFile);
    const results = compilerObject.getTypeDefinitionAtPosition(filePath, position);
    if (results == null || results.length === 0)
      return [];
    const { compilerFactory } = this.#context;
    const mapped = new Array<DefinitionInfo>(results.length);
    for (let i = 0; i < results.length; i++)
      mapped[i] = compilerFactory.getDefinitionInfo(results[i]);
    return mapped;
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
    const results = this.compilerObject.getImplementationAtPosition(sourceFile.getFilePath(), pos);
    if (results == null || results.length === 0)
      return [];
    const mapped = new Array<ImplementationLocation>(results.length);
    for (let i = 0; i < results.length; i++)
      mapped[i] = new ImplementationLocation(this.#context, results[i]);
    return mapped;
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
    const referencedSymbols = this.compilerObject.findReferences(node._sourceFile.getFilePath(), node.getStart());
    if (referencedSymbols == null || referencedSymbols.length === 0)
      return [];
    const results: Node[] = [];
    let lastFileName: string | undefined;
    let lastSourceFile: SourceFile | undefined;

    for (const referencedSymbol of referencedSymbols) {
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
              NO_MARK_IN_PROJECT_OPTIONS,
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
    const results = this.compilerObject.findReferences(sourceFile.getFilePath(), pos);
    if (results == null || results.length === 0)
      return [];
    const { compilerFactory } = this.#context;
    const mapped = new Array<ReturnType<typeof compilerFactory.getReferencedSymbol>>(results.length);
    for (let i = 0; i < results.length; i++)
      mapped[i] = compilerFactory.getReferencedSymbol(results[i]);
    return mapped;
  }

  /**
   * Gets all references to the specified source file.
   * @param filePathOrSourceFile - File path or source file.
   */
  getFileReferences(filePathOrSourceFile: string | SourceFile): ReferenceEntry[] {
    const compilerObject = this.compilerObject;
    const filePath = this.#getFilePathFromFilePathOrSourceFile(filePathOrSourceFile);
    const results = compilerObject.getFileReferences(filePath);
    if (results.length === 0)
      return [];
    const mapped = new Array<ReferenceEntry>(results.length);
    for (let i = 0; i < results.length; i++)
      mapped[i] = new ReferenceEntry(this.#context, results[i]);
    return mapped;
  }

  /**
   * Gets quick info for the specified node.
   * @param node - Node.
   * @param maximumLength - Maximum length of quick info text before truncation.
   */
  getQuickInfo(node: Node, maximumLength?: number): QuickInfo | undefined {
    return this.getQuickInfoAtPosition(node._sourceFile, node.getStart(), maximumLength);
  }

  /**
   * Gets quick info for the specified node or throws if it does not exist.
   * @param node - Node.
   * @param message - Optional error message.
   */
  getQuickInfoOrThrow(node: Node, message?: string | (() => string)): QuickInfo;
  /**
   * Gets quick info for the specified node or throws if it does not exist.
   * @param node - Node.
   * @param maximumLength - Maximum length of quick info text before truncation.
   * @param message - Optional error message.
   */
  getQuickInfoOrThrow(node: Node, maximumLength: number | undefined, message?: string | (() => string)): QuickInfo;
  getQuickInfoOrThrow(
    node: Node,
    maximumLengthOrMessage?: number | string | (() => string),
    message?: string | (() => string),
  ): QuickInfo {
    let maximumLength: number | undefined;
    let errorMessage: string | (() => string) | undefined;
    if (isErrorMessage(maximumLengthOrMessage))
      errorMessage = maximumLengthOrMessage;
    else {
      maximumLength = maximumLengthOrMessage;
      errorMessage = message;
    }
    return errors.throwIfNullOrUndefined(
      this.getQuickInfo(node, maximumLength),
      errorMessage ?? "Expected to find quick info for the specified node.",
      node,
    );
  }

  /**
   * Gets quick info at the specified position.
   * @param filePathOrSourceFile - File path or source file.
   * @param position - Position.
   * @param maximumLength - Maximum length of quick info text before truncation.
   */
  getQuickInfoAtPosition(filePathOrSourceFile: string | SourceFile, position: number, maximumLength?: number): QuickInfo | undefined {
    const compilerObject = this.compilerObject;
    const filePath = this.#getFilePathFromFilePathOrSourceFile(filePathOrSourceFile);
    const result = compilerObject.getQuickInfoAtPosition(filePath, position, maximumLength);
    return result != null ? new QuickInfo(this.#context, result) : undefined;
  }

  /**
   * Gets quick info at the specified position or throws if it does not exist.
   * @param filePathOrSourceFile - File path or source file.
   * @param position - Position.
   * @param message - Optional error message.
   */
  getQuickInfoAtPositionOrThrow(filePathOrSourceFile: string | SourceFile, position: number, message?: string | (() => string)): QuickInfo;
  /**
   * Gets quick info at the specified position or throws if it does not exist.
   * @param filePathOrSourceFile - File path or source file.
   * @param position - Position.
   * @param maximumLength - Maximum length of quick info text before truncation.
   * @param message - Optional error message.
   */
  getQuickInfoAtPositionOrThrow(
    filePathOrSourceFile: string | SourceFile,
    position: number,
    maximumLength: number | undefined,
    message?: string | (() => string),
  ): QuickInfo;
  getQuickInfoAtPositionOrThrow(
    filePathOrSourceFile: string | SourceFile,
    position: number,
    maximumLengthOrMessage?: number | string | (() => string),
    message?: string | (() => string),
  ): QuickInfo {
    let maximumLength: number | undefined;
    let errorMessage: string | (() => string) | undefined;
    if (isErrorMessage(maximumLengthOrMessage))
      errorMessage = maximumLengthOrMessage;
    else {
      maximumLength = maximumLengthOrMessage;
      errorMessage = message;
    }
    const result = this.getQuickInfoAtPosition(filePathOrSourceFile, position, maximumLength);
    if (result != null)
      return result;
    throw new errors.InvalidOperationError(
      typeof errorMessage === "function" ? errorMessage() : errorMessage ?? `Expected to find quick info at position ${position}.`,
    );
  }

  /**
   * Gets completion entries at the specified position in a source file.
   * @param filePathOrSourceFile - File path or source file.
   * @param position - Position in the source file.
   * @param options - Options for getting completions.
   * @param formattingSettings - Format code settings.
   */
  getCompletionsAtPosition(
    filePathOrSourceFile: string | SourceFile,
    position: number,
    options?: GetCompletionsAtPositionOptions,
    formattingSettings?: FormatCodeSettings,
  ): CompletionInfo | undefined {
    const compilerObject = this.compilerObject;
    const filePath = this.#getFilePathFromFilePathOrSourceFile(filePathOrSourceFile);
    const filledOptions: ts.GetCompletionsAtPositionOptions = this.#getFilledUserPreferences(options);
    const filledSettings = this.#getFilledSettings(formattingSettings);
    const result = compilerObject.getCompletionsAtPosition(filePath, position, filledOptions, filledSettings);
    return result != null ? new CompletionInfo(this.#context, result) : undefined;
  }

  /**
   * Gets completion entries at the specified position in a source file or throws if none exist.
   * @param filePathOrSourceFile - File path or source file.
   * @param position - Position in the source file.
   * @param message - Optional error message.
   */
  getCompletionsAtPositionOrThrow(
    filePathOrSourceFile: string | SourceFile,
    position: number,
    message?: string | (() => string),
  ): CompletionInfo;
  /**
   * Gets completion entries at the specified position in a source file or throws if none exist.
   * @param filePathOrSourceFile - File path or source file.
   * @param position - Position in the source file.
   * @param options - Options for getting completions.
   * @param message - Optional error message.
   */
  getCompletionsAtPositionOrThrow(
    filePathOrSourceFile: string | SourceFile,
    position: number,
    options: GetCompletionsAtPositionOptions | undefined,
    message?: string | (() => string),
  ): CompletionInfo;
  /**
   * Gets completion entries at the specified position in a source file or throws if none exist.
   * @param filePathOrSourceFile - File path or source file.
   * @param position - Position in the source file.
   * @param options - Options for getting completions.
   * @param formattingSettings - Format code settings.
   * @param message - Optional error message.
   */
  getCompletionsAtPositionOrThrow(
    filePathOrSourceFile: string | SourceFile,
    position: number,
    options: GetCompletionsAtPositionOptions | undefined,
    formattingSettings: FormatCodeSettings | undefined,
    message?: string | (() => string),
  ): CompletionInfo;
  getCompletionsAtPositionOrThrow(
    filePathOrSourceFile: string | SourceFile,
    position: number,
    optionsOrMessage?: GetCompletionsAtPositionOptions | string | (() => string),
    formattingSettingsOrMessage?: FormatCodeSettings | string | (() => string),
    message?: string | (() => string),
  ): CompletionInfo {
    let options: GetCompletionsAtPositionOptions | undefined;
    let formattingSettings: FormatCodeSettings | undefined;
    let errorMessage: string | (() => string) | undefined;
    if (isErrorMessage(optionsOrMessage))
      errorMessage = optionsOrMessage;
    else if (isErrorMessage(formattingSettingsOrMessage)) {
      options = optionsOrMessage;
      errorMessage = formattingSettingsOrMessage;
    } else {
      options = optionsOrMessage;
      formattingSettings = formattingSettingsOrMessage;
      errorMessage = message;
    }

    const result = this.getCompletionsAtPosition(filePathOrSourceFile, position, options, formattingSettings);
    if (result != null)
      return result;
    throw new errors.InvalidOperationError(
      typeof errorMessage === "function" ? errorMessage() : errorMessage ?? `Expected to find completions at position ${position}.`,
    );
  }

  /**
   * Gets the extended details for a completion entry retrieved from `getCompletionsAtPosition`.
   * @param filePathOrSourceFile - File path or source file.
   * @param position - Position in the source file.
   * @param entryName - Completion entry name.
   * @param formatOptions - Format code settings.
   * @param source - `source` property from the completion entry.
   * @param preferences - User preferences.
   * @param data - `data` property from the completion entry.
   */
  getCompletionEntryDetails(
    filePathOrSourceFile: string | SourceFile,
    position: number,
    entryName: string,
    formatOptions?: FormatCodeSettings,
    source?: string,
    preferences?: UserPreferences,
    data?: ts.CompletionEntryData,
  ): CompletionEntryDetails | undefined {
    const compilerObject = this.compilerObject;
    const filePath = this.#getFilePathFromFilePathOrSourceFile(filePathOrSourceFile);
    const filledSettings = this.#getFilledSettings(formatOptions);
    const filledPreferences = this.#getFilledUserPreferences(preferences);
    const result = compilerObject.getCompletionEntryDetails(
      filePath,
      position,
      entryName,
      filledSettings,
      source,
      filledPreferences,
      data,
    );
    return result != null ? new CompletionEntryDetails(this.#context, result) : undefined;
  }

  /**
   * Gets the extended details for a completion entry or throws if they do not exist.
   * @param filePathOrSourceFile - File path or source file.
   * @param position - Position in the source file.
   * @param entryName - Completion entry name.
   * @param message - Optional error message.
   */
  getCompletionEntryDetailsOrThrow(
    filePathOrSourceFile: string | SourceFile,
    position: number,
    entryName: string,
    message?: string | (() => string),
  ): CompletionEntryDetails;
  /**
   * Gets the extended details for a completion entry or throws if they do not exist.
   * @param filePathOrSourceFile - File path or source file.
   * @param position - Position in the source file.
   * @param entryName - Completion entry name.
   * @param formatOptions - Format code settings.
   * @param source - `source` property from the completion entry.
   * @param preferences - User preferences.
   * @param data - `data` property from the completion entry.
   * @param message - Optional error message.
   */
  getCompletionEntryDetailsOrThrow(
    filePathOrSourceFile: string | SourceFile,
    position: number,
    entryName: string,
    formatOptions: FormatCodeSettings | undefined,
    source?: string,
    preferences?: UserPreferences,
    data?: ts.CompletionEntryData,
    message?: string | (() => string),
  ): CompletionEntryDetails;
  getCompletionEntryDetailsOrThrow(
    filePathOrSourceFile: string | SourceFile,
    position: number,
    entryName: string,
    formatOptionsOrMessage?: FormatCodeSettings | string | (() => string),
    source?: string,
    preferences?: UserPreferences,
    data?: ts.CompletionEntryData,
    message?: string | (() => string),
  ): CompletionEntryDetails {
    let formatOptions: FormatCodeSettings | undefined;
    let errorMessage: string | (() => string) | undefined;
    if (isErrorMessage(formatOptionsOrMessage))
      errorMessage = formatOptionsOrMessage;
    else {
      formatOptions = formatOptionsOrMessage;
      errorMessage = message;
    }

    const result = this.getCompletionEntryDetails(filePathOrSourceFile, position, entryName, formatOptions, source, preferences, data);
    if (result != null)
      return result;
    throw new errors.InvalidOperationError(
      typeof errorMessage === "function" ? errorMessage() : errorMessage ?? `Expected to find completion entry details for '${entryName}'.`,
    );
  }

  /**
   * Prepares a call hierarchy for the specified node.
   * @param node - Node.
   */
  prepareCallHierarchy(node: Node): CallHierarchyItem[] {
    return this.prepareCallHierarchyAtPosition(node._sourceFile, getCallHierarchyNodePosition(node));
  }

  /**
   * Prepares a call hierarchy at the specified position.
   * @param filePathOrSourceFile - File path or source file.
   * @param position - Position.
   */
  prepareCallHierarchyAtPosition(filePathOrSourceFile: string | SourceFile, position: number): CallHierarchyItem[] {
    const compilerObject = this.compilerObject;
    const filePath = this.#getFilePathFromFilePathOrSourceFile(filePathOrSourceFile);
    const result = compilerObject.prepareCallHierarchy(filePath, position);
    if (result == null)
      return [];
    if (!Array.isArray(result))
      return [new CallHierarchyItem(this.#context, result)];
    if (result.length === 0)
      return [];
    const mapped = new Array<CallHierarchyItem>(result.length);
    for (let i = 0; i < result.length; i++)
      mapped[i] = new CallHierarchyItem(this.#context, result[i]);
    return mapped;
  }

  /**
   * Gets the incoming calls for the specified node.
   * @param node - Node.
   */
  provideCallHierarchyIncomingCalls(node: Node): CallHierarchyIncomingCall[];
  /**
   * Gets the incoming calls at the specified position.
   * @param filePathOrSourceFile - File path or source file.
   * @param position - Position.
   */
  provideCallHierarchyIncomingCalls(filePathOrSourceFile: string | SourceFile, position: number): CallHierarchyIncomingCall[];
  provideCallHierarchyIncomingCalls(
    filePathOrSourceFileOrNode: string | SourceFile | Node,
    position?: number,
  ): CallHierarchyIncomingCall[] {
    const compilerObject = this.compilerObject;
    const { filePath, pos } = this.#getCallHierarchyFilePathAndPosition(filePathOrSourceFileOrNode, position);
    const results = compilerObject.provideCallHierarchyIncomingCalls(filePath, pos);
    if (results.length === 0)
      return [];
    const mapped = new Array<CallHierarchyIncomingCall>(results.length);
    for (let i = 0; i < results.length; i++)
      mapped[i] = new CallHierarchyIncomingCall(this.#context, results[i]);
    return mapped;
  }

  /**
   * Gets the outgoing calls for the specified node.
   * @param node - Node.
   */
  provideCallHierarchyOutgoingCalls(node: Node): CallHierarchyOutgoingCall[];
  /**
   * Gets the outgoing calls at the specified position.
   * @param filePathOrSourceFile - File path or source file.
   * @param position - Position.
   */
  provideCallHierarchyOutgoingCalls(filePathOrSourceFile: string | SourceFile, position: number): CallHierarchyOutgoingCall[];
  provideCallHierarchyOutgoingCalls(
    filePathOrSourceFileOrNode: string | SourceFile | Node,
    position?: number,
  ): CallHierarchyOutgoingCall[] {
    const compilerObject = this.compilerObject;
    const { filePath, pos } = this.#getCallHierarchyFilePathAndPosition(filePathOrSourceFileOrNode, position);
    const results = compilerObject.provideCallHierarchyOutgoingCalls(filePath, pos);
    if (results.length === 0)
      return [];
    const mapped = new Array<CallHierarchyOutgoingCall>(results.length);
    for (let i = 0; i < results.length; i++)
      mapped[i] = new CallHierarchyOutgoingCall(this.#context, results[i]);
    return mapped;
  }

  /**
   * Find the rename locations for the specified node.
   * @param node - Node to get the rename locations for.
   * @param options - Options for renaming.
   */
  findRenameLocations(node: Node, options?: RenameOptions): RenameLocation[] {
    const usePrefixAndSuffixText = options?.usePrefixAndSuffixText == null
      ? this.#context.manipulationSettings.getUsePrefixAndSuffixTextForRename()
      : options.usePrefixAndSuffixText;
    const renameLocations = this.compilerObject.findRenameLocations(
      node._sourceFile.getFilePath(),
      node.getStart(),
      options?.renameInStrings || false,
      options?.renameInComments || false,
      usePrefixAndSuffixText,
    );
    if (renameLocations == null || renameLocations.length === 0)
      return [];
    const mapped = new Array<RenameLocation>(renameLocations.length);
    for (let i = 0; i < renameLocations.length; i++)
      mapped[i] = new RenameLocation(this.#context, renameLocations[i]);
    return mapped;
  }

  /**
   * Gets the suggestion diagnostics.
   * @param filePathOrSourceFile - The source file or file path to get suggestions for.
   */
  getSuggestionDiagnostics(filePathOrSourceFile: SourceFile | string): DiagnosticWithLocation[] {
    const filePath = this.#getFilePathFromFilePathOrSourceFile(filePathOrSourceFile);
    const suggestionDiagnostics = this.compilerObject.getSuggestionDiagnostics(filePath);
    if (suggestionDiagnostics.length === 0)
      return [];
    const { compilerFactory } = this.#context;
    const mapped = new Array<DiagnosticWithLocation>(suggestionDiagnostics.length);
    for (let i = 0; i < suggestionDiagnostics.length; i++)
      mapped[i] = compilerFactory.getDiagnosticWithLocation(suggestionDiagnostics[i]);
    return mapped;
  }

  /**
   * Gets the formatting edits for a range.
   * @param filePath - File path.
   * @param range - Position range.
   * @param formatSettings - Format code settings.
   */
  getFormattingEditsForRange(filePath: string, range: [number, number], formatSettings: FormatCodeSettings) {
    const filledSettings = this.#getFilledSettings(formatSettings);
    const standardizedFilePath = this.#context.fileSystemWrapper.getStandardizedAbsolutePath(filePath);
    const sourceFile = this.#context.compilerFactory.getSourceFileFromCacheFromFilePath(standardizedFilePath);
    let edits: readonly ts.TextChange[] | undefined;
    const formatSelection = tsFormatting?.formatSelection;
    const getFormatContext = tsFormatting?.getFormatContext;
    if (sourceFile != null && formatSelection != null && getFormatContext != null && this.#languageServiceHost != null) {
      this.#ensureNotDisposed();
      const formatContext = getFormatContext(normalizeEditorSettings(filledSettings), this.#languageServiceHost);
      edits = formatSelection(range[0], range[1], sourceFile.compilerNode, formatContext);
    } else {
      edits = this.compilerObject.getFormattingEditsForRange(
        filePath,
        range[0],
        range[1],
        filledSettings,
      );
    }
    if (edits == null || edits.length === 0)
      return [];
    const mapped = new Array<TextChange>(edits.length);
    for (let i = 0; i < edits.length; i++)
      mapped[i] = new TextChange(edits[i]);
    return mapped;
  }

  /**
   * Gets the formatting edits for a document.
   * @param filePath - File path of the source file.
   * @param formatSettings - Format code settings.
   */
  getFormattingEditsForDocument(filePath: string, formatSettings: FormatCodeSettings) {
    const standardizedFilePath = this.#context.fileSystemWrapper.getStandardizedAbsolutePath(filePath);
    const sourceFile = this.#context.compilerFactory.getSourceFileFromCacheFromFilePath(standardizedFilePath);
    return this.#getFormattingEditsForDocument(sourceFile, standardizedFilePath, this.#getFilledSettings(formatSettings));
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
    const formattingEdits = this.#getFormattingEditsForDocument(sourceFile, standardizedFilePath, formatSettings);
    const newLineChar = formatSettings.newLineCharacter!;
    let newText = getTextFromTextChanges(sourceFile, formattingEdits);
    if (newLineChar !== "\n" || newText.includes("\r"))
      newText = newText.replace(/\r?\n/g, newLineChar);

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
    const program = compilerObject.getProgram();
    const compilerEmitOutput: ts.EmitOutput = program == null || program.getSourceFile(filePath) == null
      ? { emitSkipped: true, outputFiles: [], diagnostics: [] }
      : compilerObject.getEmitOutput(filePath, emitOnlyDtsFiles, forceDtsEmit);
    return new EmitOutput(this.#context, compilerEmitOutput);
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
    let hasCustomSettings = false;
    if (settings == null)
      settings = this.#context.manipulationSettings.getEditorSettings();
    else {
      hasCustomSettings = true;
      fillDefaultEditorSettings(settings, this.#context.manipulationSettings);
    }
    const sourceFile = typeof filePathOrSourceFile === "string"
      ? this.#context.compilerFactory.getSourceFileFromCacheFromFilePath(filePath)
      : filePathOrSourceFile;
    if (sourceFile != null) {
      const normalizedSettings = hasCustomSettings ? normalizeEditorSettings(settings) : settings;
      const indentation = getIndentationAfterLocalExport(sourceFile.compilerNode, position, normalizedSettings);
      if (indentation != null)
        return indentation;

      // bypass ts.LanguageService#getIndentationAtPosition to avoid re-parsing the source file via syntaxTreeCache
      const getSmartIndentation = tsFormatting?.SmartIndenter?.getIndentation;
      if (getSmartIndentation != null) {
        this.#ensureNotDisposed();
        return getSmartIndentation(position, sourceFile.compilerNode, normalizedSettings);
      }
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
    formatSettings?: FormatCodeSettings,
    userPreferences?: UserPreferences,
  ): FileTextChanges[] {
    const scope: ts.OrganizeImportsArgs = {
      type: "file",
      fileName: this.#getFilePathFromFilePathOrSourceFile(filePathOrSourceFile),
    };
    const results = this.compilerObject.organizeImports(scope, this.#getFilledSettings(formatSettings), this.#getFilledUserPreferences(userPreferences));
    if (results.length === 0)
      return [];
    const mapped = new Array<FileTextChanges>(results.length);
    for (let i = 0; i < results.length; i++)
      mapped[i] = new FileTextChanges(this.#context, results[i]);
    return mapped;
  }

  /**
   * Gets the applicable refactors for the specified node.
   * @param node - Node to get applicable refactors for.
   * @param preferences - User preferences for refactoring.
   * @param triggerReason - Trigger reason.
   * @param kind - Refactor kind filter.
   * @param includeInteractiveActions - Whether to include interactive refactor actions.
   */
  getApplicableRefactors(
    node: Node,
    preferences?: UserPreferences,
    triggerReason?: ts.RefactorTriggerReason,
    kind?: string,
    includeInteractiveActions?: boolean,
  ): ApplicableRefactorInfo[];
  /**
   * Gets the applicable refactors at the provided position or range in a source file.
   * @param filePathOrSourceFile - File path or source file to get applicable refactors for.
   * @param positionOrRange - Position or range in the source file.
   * @param preferences - User preferences for refactoring.
   * @param triggerReason - Trigger reason.
   * @param kind - Refactor kind filter.
   * @param includeInteractiveActions - Whether to include interactive refactor actions.
   */
  getApplicableRefactors(
    filePathOrSourceFile: string | SourceFile,
    positionOrRange: number | { getPos(): number; getEnd(): number } | { getStart(): number; getEnd(): number } | ts.TextRange,
    preferences?: UserPreferences,
    triggerReason?: ts.RefactorTriggerReason,
    kind?: string,
    includeInteractiveActions?: boolean,
  ): ApplicableRefactorInfo[];
  getApplicableRefactors(
    filePathOrSourceFileOrNode: string | SourceFile | Node,
    positionOrRangeOrPreferences?:
      | number
      | { getPos(): number; getEnd(): number }
      | { getStart(): number; getEnd(): number }
      | ts.TextRange
      | UserPreferences,
    preferencesOrTriggerReason?: UserPreferences | ts.RefactorTriggerReason,
    triggerReasonOrKind?: ts.RefactorTriggerReason | string,
    kindOrIncludeInteractiveActions?: string | boolean,
    includeInteractiveActions?: boolean,
  ): ApplicableRefactorInfo[] {
    const compilerObject = this.compilerObject;
    let filePath: StandardizedFilePath;
    let position: number | ts.TextRange;
    let preferences: UserPreferences | undefined;
    let triggerReason: ts.RefactorTriggerReason | undefined;
    let kind: string | undefined;
    let includeInteractive: boolean | undefined;

    if (typeof filePathOrSourceFileOrNode === "string" || isPositionOrRange(positionOrRangeOrPreferences)) {
      filePath = this.#getFilePathFromFilePathOrSourceFile(filePathOrSourceFileOrNode as string | SourceFile);
      position = getCompilerPositionOrRange(
        positionOrRangeOrPreferences as number | { getPos(): number; getEnd(): number } | { getStart(): number; getEnd(): number } | ts.TextRange,
      );
      preferences = preferencesOrTriggerReason as UserPreferences | undefined;
      triggerReason = triggerReasonOrKind as ts.RefactorTriggerReason | undefined;
      kind = kindOrIncludeInteractiveActions as string | undefined;
      includeInteractive = includeInteractiveActions;
    } else {
      const node = filePathOrSourceFileOrNode;
      position = { pos: node.getStart(), end: node.getEnd() };
      filePath = this.#getFilePathFromFilePathOrSourceFile(node._sourceFile);
      preferences = positionOrRangeOrPreferences as UserPreferences | undefined;
      triggerReason = preferencesOrTriggerReason as ts.RefactorTriggerReason | undefined;
      kind = triggerReasonOrKind as string | undefined;
      includeInteractive = kindOrIncludeInteractiveActions as boolean | undefined;
    }

    const filledPreferences = this.#getFilledUserPreferences(preferences);
    const results = compilerObject.getApplicableRefactors(
      filePath,
      position,
      filledPreferences,
      triggerReason,
      kind,
      includeInteractive,
    );

    if (results.length === 0)
      return [];
    const mapped = new Array<ApplicableRefactorInfo>(results.length);
    for (let i = 0; i < results.length; i++)
      mapped[i] = new ApplicableRefactorInfo(results[i]);
    return mapped;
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
    preferences?: UserPreferences,
  ): RefactorEditInfo | undefined {
    const filePath = this.#getFilePathFromFilePathOrSourceFile(filePathOrSourceFile);
    const position = typeof positionOrRange === "number" ? positionOrRange : { pos: positionOrRange.getPos(), end: positionOrRange.getEnd() };
    const compilerObject = this.compilerObject.getEditsForRefactor(
      filePath,
      this.#getFilledSettings(formatSettings),
      position,
      refactorName,
      actionName,
      this.#getFilledUserPreferences(preferences),
    );

    return compilerObject != null ? new RefactorEditInfo(this.#context, compilerObject) : undefined;
  }

  /**
   * Gets file changes and actions to perform for the provided fixId.
   * @param filePathOrSourceFile - File path or source file to get the combined code fixes for.
   * @param fixId - Identifier for the code fix (ex. "fixMissingImport"). These ids are found in the `ts.codefix` namespace in the compiler api source.
   * @param formatSettings - Format code settings.
   * @param preferences - User preferences for refactoring.
   */
  getCombinedCodeFix(filePathOrSourceFile: string | SourceFile, fixId: {}, formatSettings?: FormatCodeSettings, preferences?: UserPreferences) {
    const compilerResult = this.compilerObject.getCombinedCodeFix(
      {
        type: "file",
        fileName: this.#getFilePathFromFilePathOrSourceFile(filePathOrSourceFile),
      },
      fixId,
      this.#getFilledSettings(formatSettings),
      this.#getFilledUserPreferences(preferences),
    );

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
    formatOptions?: FormatCodeSettings,
    preferences?: UserPreferences,
  ): CodeFixAction[] {
    const filePath = this.#getFilePathFromFilePathOrSourceFile(filePathOrSourceFile);
    const compilerResult = this.compilerObject.getCodeFixesAtPosition(
      filePath,
      start,
      end,
      errorCodes,
      this.#getFilledSettings(formatOptions),
      this.#getFilledUserPreferences(preferences),
    );

    if (compilerResult.length === 0)
      return [];
    const mapped = new Array<CodeFixAction>(compilerResult.length);
    for (let i = 0; i < compilerResult.length; i++)
      mapped[i] = new CodeFixAction(this.#context, compilerResult[i]);
    return mapped;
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
    this.#languageServiceHost = undefined;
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
  #ensureNotDisposed() {
    if (this.#compilerObject == null)
      throw new errors.InvalidOperationError("Cannot perform this operation on a disposed LanguageService.");
  }

  /** @internal */
  #getFormattingEditsForDocument(
    sourceFile: SourceFile | undefined,
    standardizedFilePath: StandardizedFilePath,
    filledSettings: FormatCodeSettings,
  ): TextChange[] {
    let edits: readonly ts.TextChange[] | undefined;
    const formatDocument = tsFormatting?.formatDocument;
    const getFormatContext = tsFormatting?.getFormatContext;
    if (sourceFile != null && formatDocument != null && getFormatContext != null && this.#languageServiceHost != null) {
      this.#ensureNotDisposed();
      const formatContext = getFormatContext(normalizeEditorSettings(filledSettings), this.#languageServiceHost);
      edits = formatDocument(sourceFile.compilerNode, formatContext);
    } else {
      edits = this.compilerObject.getFormattingEditsForDocument(standardizedFilePath, filledSettings);
    }
    if (edits == null || edits.length === 0)
      return [];
    const mapped = new Array<TextChange>(edits.length);
    for (let i = 0; i < edits.length; i++)
      mapped[i] = new TextChange(edits[i]);
    return mapped;
  }

  /** @internal */
  #memoizeExternalLibraryFilesFromSynchronizedProgram() {
    const program = this._getSynchronizedProgram();
    if (program != null)
      this.#context.inProjectCoordinator.memoizeExternalLibraryFiles(program);
  }

  /** @internal */
  #getCallHierarchyFilePathAndPosition(
    filePathOrSourceFileOrNode: string | SourceFile | Node,
    position: number | undefined,
  ): { filePath: StandardizedFilePath; pos: number } {
    if (typeof filePathOrSourceFileOrNode === "string" || position != null) {
      return {
        filePath: this.#getFilePathFromFilePathOrSourceFile(filePathOrSourceFileOrNode as string | SourceFile),
        pos: position!,
      };
    }

    const pos = getCallHierarchyNodePosition(filePathOrSourceFileOrNode);
    return {
      filePath: this.#getFilePathFromFilePathOrSourceFile(filePathOrSourceFileOrNode._sourceFile),
      pos,
    };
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
  #getFilledSettings(settings?: FormatCodeSettings) {
    if (settings != null && (settings as any)["_filled"]) // optimization
      return settings;

    const filled: FormatCodeSettings = settings != null
      ? Object.assign(this.#context.getFormatCodeSettings(), settings)
      : this.#context.getFormatCodeSettings();
    fillDefaultFormatCodeSettings(filled, this.#context.manipulationSettings);
    (filled as any)["_filled"] = true;
    return filled;
  }

  /** @internal */
  #getFilledUserPreferences(userPreferences?: UserPreferences) {
    const base = this.#context.getUserPreferences();
    return userPreferences != null ? Object.assign(base, userPreferences) : base;
  }
}

function normalizeEditorSettings<T extends EditorSettings>(options: T): T {
  for (const key in options) {
    if (Object.prototype.hasOwnProperty.call(options, key) && key.length > 0 && key.charCodeAt(0) >= 65 && key.charCodeAt(0) <= 90) {
      const normalized: Record<string, unknown> = {};
      for (const k in options) {
        if (Object.prototype.hasOwnProperty.call(options, k)) {
          const normalizedKey = k.length > 0 && k.charCodeAt(0) >= 65 && k.charCodeAt(0) <= 90
            ? k.charAt(0).toLowerCase() + k.slice(1)
            : k;
          normalized[normalizedKey] = (options as Record<string, unknown>)[k];
        }
      }
      return normalized as T;
    }
  }
  return options;
}

function isErrorMessage(value: unknown): value is string | (() => string) {
  return typeof value === "string" || typeof value === "function";
}

function getCallHierarchyNodePosition(node: Node): number {
  // in TypeScript's call hierarchy APIs, position 0 is a sentinel for the SourceFile
  if (node.getKind() === SyntaxKind.SourceFile)
    return 0;
  const pos = node.getStart();
  return pos === 0 && node.getEnd() > 0 ? 1 : pos;
}

function isPositionOrRange(
  value: unknown,
): value is number | { getPos(): number; getEnd(): number } | { getStart(): number; getEnd(): number } | ts.TextRange {
  if (typeof value === "number")
    return true;
  if (value == null || typeof value !== "object")
    return false;
  const candidate = value as Record<string, unknown>;
  return (typeof candidate.getStart === "function" && typeof candidate.getEnd === "function")
    || (typeof candidate.getPos === "function" && typeof candidate.getEnd === "function")
    || (typeof candidate.pos === "number" && typeof candidate.end === "number");
}

function getCompilerPositionOrRange(
  positionOrRange: number | { getPos(): number; getEnd(): number } | { getStart(): number; getEnd(): number } | ts.TextRange,
): number | ts.TextRange {
  if (typeof positionOrRange === "number")
    return positionOrRange;
  const candidate = positionOrRange as { getStart?: unknown; getPos?: unknown; getEnd?: unknown; pos?: number; end?: number };
  if (typeof candidate.getStart === "function" && typeof candidate.getEnd === "function")
    return { pos: candidate.getStart(), end: candidate.getEnd() };
  if (typeof candidate.getPos === "function" && typeof candidate.getEnd === "function")
    return { pos: candidate.getPos(), end: candidate.getEnd() };
  return { pos: candidate.pos!, end: candidate.end! };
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
  return hasContainingMultiLineComment(ts.getTrailingCommentRanges(text, searchPos), text.length, position)
    || hasContainingMultiLineComment(ts.getLeadingCommentRanges(text, searchPos), text.length, position);
}

function hasContainingMultiLineComment(ranges: ts.CommentRange[] | undefined, textLength: number, position: number) {
  if (ranges == null)
    return false;
  for (let i = 0; i < ranges.length; i++) {
    const range = ranges[i];
    if (
      range.kind === SyntaxKind.MultiLineCommentTrivia
      && range.pos < position
      && (position < range.end || (position === range.end && position === textLength))
    ) {
      return true;
    }
  }
  return false;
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
