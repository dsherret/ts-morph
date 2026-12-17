/// <reference lib="esnext.disposable" />
import type { APIRequest as ProtocolRequest, APIResponse as ProtocolResponse } from "../proto";
import { CheckFlags } from "../../../enums/checkFlags";
import { CompletionItemKind } from "../../../enums/completionItemKind";
import { DiagnosticCategory } from "../../../enums/diagnosticCategory";
import { ElementFlags } from "../../../enums/elementFlags";
import { EmitFlags } from "../../../enums/emitFlags";
import { EmitOnly } from "../../../enums/emitOnly";
import { IndexKind } from "../../../enums/indexKind";
import { JsxEmit } from "../../../enums/jsxEmit";
import { ModuleKind } from "../../../enums/moduleKind";
import { ModuleResolutionKind } from "../../../enums/moduleResolutionKind";
import { NodeBuilderFlags } from "../../../enums/nodeBuilderFlags";
import { ObjectFlags } from "../../../enums/objectFlags";
import { ScriptKind } from "../../../enums/scriptKind";
import { SignatureFlags } from "../../../enums/signatureFlags";
import { SignatureKind } from "../../../enums/signatureKind";
import { SymbolFlags } from "../../../enums/symbolFlags";
import { SymbolFormatFlags } from "../../../enums/symbolFormatFlags";
import { SymbolOwnerKind } from "../../../enums/symbolOwnerKind";
import { TypeFlags } from "../../../enums/typeFlags";
import { TypeFormatFlags } from "../../../enums/typeFormatFlags";
import { TypePredicateKind } from "../../../enums/typePredicateKind";
import { type __String, type ArrayLiteralExpression, type CallLikeExpression, type Declaration, type EntityName, type Expression, type FileReference, type Identifier, type ImportTypeNode, type IndexSignatureDeclaration, ModifierFlags, type Node, type ObjectLiteralExpression, type ParameterDeclaration, type PathKey, type PropertyAccessExpression, type QualifiedName, type RootedDirectoryPath, type RootedFilePath, type SourceFile, type StringLiteralLikeNode, type SyntaxKind, type TypeNode, type TypeParameterDeclaration } from "../../ast/index";
import type { LSPConnectionOptions, SyncAPIOptions as APIOptions } from "../options";
import { type EmitContext, type PrintNodeOptions } from "../printer";
import type { BuildResponse, CleanBuildResponse, CodeFixAction, CombinedCodeActions, CompactSymbolReference, CompilerOptions, CompletionPreferences, ConfiguredProjectId, CreateProgramOptions as ProtocolCreateProgramOptions, CreateSnapshotParams as ProtocolCreateSnapshotParams, CreateSnapshotProgramParams as ProtocolCreateSnapshotProgramParams, CreateSourceFileOptions, Diagnostic, DisplayPart, DocumentIdentifier, DocumentPosition, FileNotifications, FileSpan, FileTextEdits, FormatCodeSettings, ImplementationLocation, InferredProjectId, LanguageServerSnapshotChanges as ProtocolLanguageServerSnapshotChanges, ModuleResolutionEntry, ModuleResolutionSpec, OrganizeImportsMode, PackageId, ParsedCommandLine, ProgramStatisticsResponse, ProjectId, ProjectReference, RawCompilerOptions, ReadConfigFileResponse, ReconfigureSnapshotProgramParams as ProtocolReconfigureSnapshotProgramParams, RelationCacheSizes, ResolutionMode, ResolvedModule, ResolvedTypeReferenceDirective, ResolveModuleNameResult, ResolveTypeReferenceDirectiveResult, SourceFileMetadata, StaticModuleResolution, SyntheticProjectId, TextEdit, TypeAcquisition, UserPreferences } from "../proto";
import type { RequestTiming, TimingAccumulators, TimingInfo } from "../timing";
import { type ClientSocketOptions, type ClientSpawnOptions } from "./client";
import type { AssertsIdentifierTypePredicate, AssertsThisTypePredicate, BigIntLiteralType, BooleanLiteralType, CompletionEntry, CompletionInfo, CompletionOptions, ConditionalType, ConditionalTypeRoot, EmitOutput, EmitOutputFile, EmitResult, FormatDiagnosticsHost, FreshableType, GenericType, GetImportEditsForSymbolsOptions, IdentifierTypePredicate, ImportAdderAction as APIImportAdderAction, IndexedAccessType, IndexInfo, IndexType, InterfaceType, IntersectionType, IntrinsicType, JSDocTagInfo, LiteralType, MappedType, NumberLiteralType, ObjectType, StringLiteralType, StringMappingType, StructuredType, SubstitutionType, TemplateLiteralType, ThisTypePredicate, TupleType, TupleTypeReference, Type, TypeAlias, TypeParameter, TypePredicate, TypePredicateBase, TypeReference, UnionOrIntersectionType, UnionType, UniqueESSymbolType } from "./types";
export type { RootedDirectoryPath, RootedFilePath, RootedPath } from "../../ast/index";
export { ModuleDetectionKind, NewLineKind, type PluginImport, ScriptTarget } from "../compilerOptions.generated";
export { flattenDiagnosticMessage, formatDiagnostics, formatDiagnosticsWithColorAndContext } from "../diagnosticFormatter";
export { sortAndDeduplicateDiagnostics } from "../diagnosticUtils";
export type { ClientTransportOptions, TransportOptionsBase } from "../options";
export { documentURIToFileName, fileNameToDocumentURI } from "../path";
export type { EmitContext, PrintNodeOptions, SynthesizedComment } from "../printer";
export type { CompletionEntryLabelDetails, ImportSymbolAction } from "./types";
export { CheckFlags, CompletionItemKind, DiagnosticCategory, ElementFlags, EmitFlags, EmitOnly, IndexKind, JsxEmit, ModifierFlags, ModuleKind, ModuleResolutionKind, NodeBuilderFlags, ObjectFlags, ScriptKind, SignatureFlags, SignatureKind, SymbolFlags, SymbolFormatFlags, SymbolOwnerKind, TypeFlags, TypeFormatFlags, TypePredicateKind };
export type { APIImportAdderAction as ImportAdderAction, APIOptions, AssertsIdentifierTypePredicate, AssertsThisTypePredicate, BigIntLiteralType, BooleanLiteralType, ClientSocketOptions, ClientSpawnOptions, CodeFixAction, CombinedCodeActions, CompilerOptions, CompletionEntry, CompletionInfo, CompletionOptions, CompletionPreferences, ConditionalType, ConditionalTypeRoot, ConfiguredProjectId, CreateSourceFileOptions, Diagnostic, DisplayPart, DocumentIdentifier, DocumentPosition, EmitOutput, EmitOutputFile, EmitResult, FileNotifications, FileSpan, FileTextEdits, FormatCodeSettings, FormatDiagnosticsHost, FreshableType, GenericType, GetImportEditsForSymbolsOptions, IdentifierTypePredicate, ImplementationLocation, IndexedAccessType, IndexInfo, IndexType, InferredProjectId, InterfaceType, IntersectionType, IntrinsicType, JSDocTagInfo, LiteralType, LSPConnectionOptions, MappedType, ModuleResolutionEntry, ModuleResolutionSpec, NumberLiteralType, ObjectType, OrganizeImportsMode, PackageId, ParsedCommandLine, ProgramStatisticsResponse, ProjectId, ProjectReference, RawCompilerOptions, ReadConfigFileResponse, RelationCacheSizes, RequestTiming, ResolutionMode, ResolvedModule, ResolvedTypeReferenceDirective, ResolveModuleNameResult, ResolveTypeReferenceDirectiveResult, SourceFileMetadata, StaticModuleResolution, StringLiteralType, StringMappingType, StructuredType, SubstitutionType, SyntheticProjectId, TemplateLiteralType, TextEdit, ThisTypePredicate, TimingAccumulators, TimingInfo, TupleType, TupleTypeReference, Type, TypeAcquisition, TypeAlias, TypeParameter, TypePredicate, TypePredicateBase, TypeReference, UnionOrIntersectionType, UnionType, UniqueESSymbolType, UserPreferences, };
export interface ModuleResolverOptions {
    moduleResolutions?: ModuleResolutionSpec | undefined;
    resolveModuleName?: ResolveModuleNameCallback | undefined;
}
export interface ResolveModuleNameCallbackOptions {
    snapshot: Snapshot | InProgressSnapshot | undefined;
    containingFile?: string | undefined;
}
declare const inProgressSnapshotBrand: unique symbol;
export type InProgressSnapshot = number & {
    readonly [inProgressSnapshotBrand]: never;
};
export type ResolveModuleNameCallback = (moduleName: string, containingDirectory: string, resolutionMode: ResolutionMode | undefined, options: ResolveModuleNameCallbackOptions) => StaticModuleResolution | undefined;
export type CreateProgramOptions = Omit<ProtocolCreateProgramOptions, "moduleResolver" | "projectReferences"> & {
    moduleResolver?: ModuleResolver | undefined;
    projectReferences?: readonly (Omit<ProjectReference, "path"> & {
        path: string;
    })[] | undefined;
};
export type CreateSnapshotProgramParams = Omit<ProtocolCreateSnapshotProgramParams, "options"> & {
    options?: CreateProgramOptions | undefined;
};
export type ReconfigureSnapshotProgramParams = Omit<ProtocolReconfigureSnapshotProgramParams, "options"> & {
    options?: CreateProgramOptions | undefined;
};
export type CreateSnapshotParams = Omit<ProtocolCreateSnapshotParams, "createPrograms" | "reconfigurePrograms"> & {
    createPrograms?: readonly CreateSnapshotProgramParams[] | undefined;
    reconfigurePrograms?: readonly ReconfigureSnapshotProgramParams[] | undefined;
};
export type LanguageServerSnapshotChanges = Omit<ProtocolLanguageServerSnapshotChanges, "createPrograms" | "reconfigurePrograms"> & {
    createPrograms?: readonly CreateSnapshotProgramParams[] | undefined;
    reconfigurePrograms?: readonly ReconfigureSnapshotProgramParams[] | undefined;
};
export interface TranspileOptions {
    compilerOptions?: RawCompilerOptions | undefined;
    fileName?: string | undefined;
    reportDiagnostics?: boolean | undefined;
}
export interface TranspileOutput {
    outputText: string;
    diagnostics?: readonly Diagnostic[] | undefined;
    sourceMapText?: string | undefined;
}
export { all, type AllAPIRequest, type AllAPIRequestGenerator, type AnyAPIRequestGenerator, type APIRequestGenerator, type APIRequestGeneratorYield, defer, type DeferredAPIRequest, type DeferredAPIRequestGenerator, type ExecutedGeneratorsResults, type GeneratorReturn } from "./generatorSupport";
import { type AnyAPIRequestGenerator, type ExecutedGeneratorsResults } from "./generatorSupport";
export declare class API<FromLSP extends boolean = false> implements FormatDiagnosticsHost {
    private toPath;
    private readonly decoder;
    private currentDirectory;
    private caseSensitivity;
    private version;
    private initialized;
    private initializing;
    private activeSnapshots;
    private activeBuildOrchestrators;
    private activeSourceFileLeases;
    readonly printer: Printer;
    readonly debug: DebugHandlers;
    constructor(options?: APIOptions | LSPConnectionOptions);
    /**
     * Looks up a remote node's binder symbol. Throws for synthesized or configuration ASTs.
     */
    get getSymbol(): {
        (node: Declaration): Symbol;
        (node: Node): Symbol | undefined;
        gen(node: Declaration): Generator<ProtocolRequest, Symbol, ProtocolResponse["result"]>;
        gen(node: Node): Generator<ProtocolRequest, Symbol | undefined, ProtocolResponse["result"]>;
    };
    private get fetchDeclarationSymbol();
    /**
     * Create an API instance from an existing LSP connection's API session.
     * Use this when connecting to an API pipe provided by an LSP server via custom/initializeAPISession.
     */
    static get fromLSPConnection(): {
        (options: LSPConnectionOptions): API<true>;
        gen(options: LSPConnectionOptions): Generator<ProtocolRequest, API<true>, ProtocolResponse["result"]>;
    };
    batch<T extends readonly AnyAPIRequestGenerator[]>(...requestGenerators: T): ExecutedGeneratorsResults<T>;
    private get ensureInitialized();
    private get initializeWorker();
    get getVersion(): {
        (): string;
        gen(): Generator<ProtocolRequest, string, ProtocolResponse["result"]>;
    };
    get getIndentation(): {
        (sourceFile: SourceFile, position: number, options?: FormatCodeSettings): number;
        gen(sourceFile: SourceFile, position: number, options?: FormatCodeSettings): Generator<ProtocolRequest, number, ProtocolResponse["result"]>;
    };
    get readDirectory(): {
        (path: string, extensions?: readonly string[], excludes?: readonly string[], includes?: readonly string[], depth?: number): readonly RootedFilePath[];
        gen(path: string, extensions?: readonly string[], excludes?: readonly string[], includes?: readonly string[], depth?: number): Generator<ProtocolRequest, readonly RootedFilePath[], ProtocolResponse["result"]>;
    };
    getCurrentDirectory(): RootedDirectoryPath;
    getCanonicalFileName(fileName: string): string;
    private getCaseSensitivity;
    getNewLine(): string;
    /** Gets the compiler's default formatting settings, independent of snapshot preferences. */
    get getDefaultFormatCodeSettings(): {
        (): FormatCodeSettings;
        gen(): Generator<ProtocolRequest, FormatCodeSettings, ProtocolResponse["result"]>;
    };
    /** Returns configured type roots or ancestor node_modules/@types candidates, without checking directory existence. */
    get getEffectiveTypeRoots(): {
        (compilerOptions: RawCompilerOptions): readonly RootedDirectoryPath[];
        gen(compilerOptions: RawCompilerOptions): Generator<ProtocolRequest, readonly RootedDirectoryPath[], ProtocolResponse["result"]>;
    };
    /** Returns the native build-info output path, or undefined when the options do not produce one. */
    get getTsBuildInfoEmitOutputFilePath(): {
        (compilerOptions: RawCompilerOptions): RootedFilePath | undefined;
        gen(compilerOptions: RawCompilerOptions): Generator<ProtocolRequest, RootedFilePath | undefined, ProtocolResponse["result"]>;
    };
    get parseConfigFile(): {
        (file: DocumentIdentifier): ParsedCommandLine;
        gen(file: DocumentIdentifier): Generator<ProtocolRequest, ParsedCommandLine, ProtocolResponse["result"]>;
    };
    get parseCommandLine(): {
        (commandLine: readonly string[]): ParsedCommandLine;
        gen(commandLine: readonly string[]): Generator<ProtocolRequest, ParsedCommandLine, ProtocolResponse["result"]>;
    };
    get readConfigFile(): {
        (file: DocumentIdentifier): ReadConfigFileResponse;
        gen(file: DocumentIdentifier): Generator<ProtocolRequest, ReadConfigFileResponse, ProtocolResponse["result"]>;
    };
    get parseConfigFileTextToJson(): {
        (fileName: string, jsonText: string): ReadConfigFileResponse;
        gen(fileName: string, jsonText: string): Generator<ProtocolRequest, ReadConfigFileResponse, ProtocolResponse["result"]>;
    };
    get parseJsonConfigFileContent(): {
        (json: any, options: {
            configDirectory: string;
            configFileName?: never;
        } | {
            configFileName: DocumentIdentifier;
            configDirectory?: never;
        }): ParsedCommandLine;
        gen(json: any, options: {
            configDirectory: string;
            configFileName?: never;
        } | {
            configFileName: DocumentIdentifier;
            configDirectory?: never;
        }): Generator<ProtocolRequest, ParsedCommandLine, ProtocolResponse["result"]>;
    };
    /**
     * Create and retain a source file independently of a program.
     * Dispose the returned lease when the source file no longer needs to remain available remotely.
     */
    get createSourceFile(): {
        (fileName: string, sourceText: string, options?: CreateSourceFileOptions): RetainedSourceFile;
        gen(fileName: string, sourceText: string, options?: CreateSourceFileOptions): Generator<ProtocolRequest, RetainedSourceFile, ProtocolResponse["result"]>;
    };
    /**
     * Read, create, and retain a source file independently of a program.
     * Dispose the returned lease when the source file no longer needs to remain available remotely.
     */
    get createSourceFileFromFile(): {
        (file: DocumentIdentifier, options?: CreateSourceFileOptions): RetainedSourceFile;
        gen(file: DocumentIdentifier, options?: CreateSourceFileOptions): Generator<ProtocolRequest, RetainedSourceFile, ProtocolResponse["result"]>;
    };
    /**
     * Retain an ordinary remote source file independently of the snapshot or lease that produced it.
     */
    get retainSourceFile(): {
        (sourceFile: SourceFile): RetainedSourceFile;
        gen(sourceFile: SourceFile): Generator<ProtocolRequest, RetainedSourceFile, ProtocolResponse["result"]>;
    };
    private retainSourceFileResponse;
    private addSourceFileLease;
    get transpileModule(): {
        (input: string, options?: TranspileOptions): TranspileOutput;
        gen(input: string, options?: TranspileOptions): Generator<ProtocolRequest, TranspileOutput, ProtocolResponse["result"]>;
    };
    get transpileModuleFromFile(): {
        (file: DocumentIdentifier, options?: TranspileOptions): TranspileOutput;
        gen(file: DocumentIdentifier, options?: TranspileOptions): Generator<ProtocolRequest, TranspileOutput, ProtocolResponse["result"]>;
    };
    get transpileDeclaration(): {
        (input: string, options?: TranspileOptions): TranspileOutput;
        gen(input: string, options?: TranspileOptions): Generator<ProtocolRequest, TranspileOutput, ProtocolResponse["result"]>;
    };
    get transpileDeclarationFromFile(): {
        (file: DocumentIdentifier, options?: TranspileOptions): TranspileOutput;
        gen(file: DocumentIdentifier, options?: TranspileOptions): Generator<ProtocolRequest, TranspileOutput, ProtocolResponse["result"]>;
    };
    get createSnapshot(): {
        <const CreatePrograms extends CreateSnapshotParams["createPrograms"] = undefined, const OpenFiles extends CreateSnapshotParams["openFiles"] = undefined>(params: SnapshotOperationParams<CreateSnapshotParams, CreatePrograms, OpenFiles>): SnapshotForOperationResults<CreatePrograms, OpenFiles>;
        (): Snapshot;
        gen<const CreatePrograms extends CreateSnapshotParams["createPrograms"] = undefined, const OpenFiles extends CreateSnapshotParams["openFiles"] = undefined>(params: SnapshotOperationParams<CreateSnapshotParams, CreatePrograms, OpenFiles>): Generator<ProtocolRequest, SnapshotForOperationResults<CreatePrograms, OpenFiles>, ProtocolResponse["result"]>;
        gen(): Generator<ProtocolRequest, Snapshot, ProtocolResponse["result"]>;
    };
    private get updateSnapshot();
    private prepareCreateSnapshotParams;
    private prepareLanguageServerSnapshotChanges;
    private createSnapshotUpdater;
    /**
     * Returns the language server's current canonical snapshot after atomically
     * adopting any supplied API-driven changes. Only available on LSP-connected APIs.
     */
    get getCurrentLanguageServerSnapshot(): {
        <const CreatePrograms extends LanguageServerSnapshotChanges["createPrograms"] = undefined, const OpenFiles extends LanguageServerSnapshotChanges["openFiles"] = undefined>(...args: FromLSP extends true ? [changes: SnapshotOperationParams<LanguageServerSnapshotChanges, CreatePrograms, OpenFiles>, baseSnapshot?: Snapshot] : [changes: never, baseSnapshot?: never]): SnapshotForOperationResults<CreatePrograms, OpenFiles>;
        (...args: FromLSP extends true ? [changes?: LanguageServerSnapshotChanges, baseSnapshot?: Snapshot] : [changes: never, baseSnapshot?: never]): Snapshot;
        gen<const CreatePrograms extends LanguageServerSnapshotChanges["createPrograms"] = undefined, const OpenFiles extends LanguageServerSnapshotChanges["openFiles"] = undefined>(...args: FromLSP extends true ? [changes: SnapshotOperationParams<LanguageServerSnapshotChanges, CreatePrograms, OpenFiles>, baseSnapshot?: Snapshot] : [changes: never, baseSnapshot?: never]): Generator<ProtocolRequest, SnapshotForOperationResults<CreatePrograms, OpenFiles>, ProtocolResponse["result"]>;
        gen(...args: FromLSP extends true ? [changes?: LanguageServerSnapshotChanges, baseSnapshot?: Snapshot] : [changes: never, baseSnapshot?: never]): Generator<ProtocolRequest, Snapshot, ProtocolResponse["result"]>;
    };
    [globalThis.Symbol.dispose](): void;
    get close(): {
        (): void;
        gen(): Generator<ProtocolRequest, void, ProtocolResponse["result"]>;
    };
    get createModuleResolver(): {
        (compilerOptions: RawCompilerOptions, options?: ModuleResolverOptions): ModuleResolver;
        gen(compilerOptions: RawCompilerOptions, options?: ModuleResolverOptions): Generator<ProtocolRequest, ModuleResolver, ProtocolResponse["result"]>;
    };
    clearSourceFileCache(): void;
    get runWithTemporaryFileUpdate(): {
        (baseSnapshot: Snapshot, file: DocumentIdentifier, newText: string, cb: (newSnapshot: Snapshot) => void): void;
        gen(baseSnapshot: Snapshot, file: DocumentIdentifier, newText: string, cb: (newSnapshot: Snapshot) => void | Generator<ProtocolRequest, void, ProtocolResponse["result"]>): Generator<ProtocolRequest, void, ProtocolResponse["result"]>;
    };
    /**
     * Returns a snapshot of collected timing information for requests made
     * through this API instance: client-measured round-trip latency and bytes
     * transferred, folded together with the server's own per-request processing
     * time and an estimated transport overhead (round-trip minus server time).
     *
     * Fetching the snapshot issues a lightweight request to the server to
     * retrieve its timing collection. Collection must be enabled via the
     * `collectTiming` option or `TS_API_TIMING_DIR` environment variable; when
     * it is not, the returned snapshot has `enabled: false` and zeroed totals.
     */
    get getTimingInfo(): {
        (): TimingInfo;
        gen(): Generator<ProtocolRequest, TimingInfo, ProtocolResponse["result"]>;
    };
    /** Clears all accumulated timing totals and recent-request history, on both the client and the server. */
    get resetTimingInfo(): {
        (): void;
        gen(): Generator<ProtocolRequest, void, ProtocolResponse["result"]>;
    };
    /** Creates a program from current filesystem state. */
    get createProgram(): {
        (rootFiles: readonly DocumentIdentifier[], compilerOptions: RawCompilerOptions, createProgramOptions?: CreateProgramOptions): Program;
        gen(rootFiles: readonly DocumentIdentifier[], compilerOptions: RawCompilerOptions, createProgramOptions?: CreateProgramOptions): Generator<ProtocolRequest, Program, ProtocolResponse["result"]>;
    };
}
/** Returns whether a node is backed by a remote compiler response. */
export declare function isRemoteNode(node: Node): boolean;
/** Looks up a remote node's binder symbol through its API. Throws for non-remote nodes. */
export declare function getSymbol(node: Declaration): Symbol;
export declare function getSymbol(node: Node): Symbol | undefined;
export declare namespace getSymbol {
    function gen(node: Declaration): Generator<ProtocolRequest, Symbol, ProtocolResponse["result"]>;
    function gen(node: Node): Generator<ProtocolRequest, Symbol | undefined, ProtocolResponse["result"]>;
}
/** An independently retained source file and its disposable remote-lifetime lease. */
export declare class RetainedSourceFile {
    readonly sourceFile: SourceFile;
    private readonly lease;
    private readonly onDispose;
    private disposed;
    private disposePromise;
    private constructor();
    [globalThis.Symbol.dispose](): void;
    get dispose(): {
        (): void;
        gen(): Generator<ProtocolRequest, void, ProtocolResponse["result"]>;
    };
    private get disposeWorker();
}
export declare class DebugHandlers {
    private client;
    private ensureInitialized;
    private constructor();
    get startCPUProfile(): {
        (dir: string): void;
        gen(dir: string): Generator<ProtocolRequest, void, ProtocolResponse["result"]>;
    };
    get stopCPUProfile(): {
        (): RootedFilePath;
        gen(): Generator<ProtocolRequest, RootedFilePath, ProtocolResponse["result"]>;
    };
    get saveHeapProfile(): {
        (dir: string): RootedFilePath;
        gen(dir: string): Generator<ProtocolRequest, RootedFilePath, ProtocolResponse["result"]>;
    };
}
export interface SnapshotOperation {
    readonly createdPrograms?: readonly Program<SyntheticProjectId>[] | undefined;
    readonly openedFiles?: readonly SnapshotOpenedFileOperation[] | undefined;
}
export interface SnapshotOpenedFileOperation {
    readonly project: Project;
}
/** Replaces every element of a tuple while preserving its length and index structure. */
export type MapTupleTo<Tuple extends readonly unknown[], Result> = {
    readonly [Index in keyof Tuple]: Result;
};
/**
 * Keeps `Tuple` as an inference target while contextually typing each element from
 * `Elements`. The mapped intersection supplies nested completions and excess-property
 * checks without widening an inferred tuple to an array.
 */
export type ContextualizeTuple<Tuple extends readonly unknown[] | undefined, Elements extends readonly unknown[] | undefined> = Tuple & {
    readonly [Index in keyof Tuple]: NonNullable<Elements>[number];
};
/** Substitutes the operation arrays with contextually typed, tuple-preserving versions. */
export type SnapshotOperationParams<Params extends {
    createPrograms?: readonly unknown[] | undefined;
    openFiles?: readonly unknown[] | undefined;
}, CreatePrograms extends Params["createPrograms"], OpenFiles extends Params["openFiles"]> = Omit<Params, "createPrograms" | "openFiles"> & {
    createPrograms?: ContextualizeTuple<CreatePrograms, Params["createPrograms"]> | undefined;
    openFiles?: ContextualizeTuple<OpenFiles, Params["openFiles"]> | undefined;
};
/**
 * Refines a snapshot's operation results to required tuples when the corresponding
 * operation arrays were supplied, preserving their lengths for indexed access.
 */
export type SnapshotForOperationResults<CreatePrograms extends readonly unknown[] | undefined, OpenFiles extends readonly unknown[] | undefined> = Snapshot & {
    readonly operation: SnapshotOperation & (CreatePrograms extends readonly unknown[] ? {
        readonly createdPrograms: MapTupleTo<CreatePrograms, Program<SyntheticProjectId>>;
    } : unknown) & (OpenFiles extends readonly unknown[] ? {
        readonly openedFiles: MapTupleTo<OpenFiles, SnapshotOpenedFileOperation>;
    } : unknown);
};
/** Derives the refined snapshot result type from a complete operation parameter type. */
export type SnapshotForOperation<Params extends CreateSnapshotParams> = SnapshotForOperationResults<Params extends {
    createPrograms: infer CreatePrograms extends readonly unknown[];
} ? CreatePrograms : undefined, Params extends {
    openFiles: infer OpenFiles extends readonly unknown[];
} ? OpenFiles : undefined>;
export declare class Snapshot {
    readonly id: number;
    readonly operation: SnapshotOperation;
    private projectMap;
    private toPath;
    private readonly api;
    private disposed;
    private disposePromise;
    private onDispose;
    private snapshotRegistry;
    private projectDataMap;
    private updateSnapshot;
    private get client();
    private constructor();
    getProjects(): readonly Project[];
    getConfiguredProject(configFileName: string): Project<ConfiguredProjectId> | undefined;
    getProject<Id extends ProjectId>(projectId: Id): Project<Id> | undefined;
    getProgram<Id extends ProjectId>(projectId: Id): Program<Id> | undefined;
    /**
     * Creates a snapshot using this snapshot's projects and incremental state.
     * Use `createFileSystemFromSnapshot(source)` from the filesystem API as `fileSystem`
     * to overlay another snapshot's retained request entries without replaying
     * intermediate updates. Changes and program reuse are relative to this snapshot.
     */
    get update(): {
        <const CreatePrograms extends CreateSnapshotParams["createPrograms"] = undefined, const OpenFiles extends CreateSnapshotParams["openFiles"] = undefined>(params: SnapshotOperationParams<CreateSnapshotParams, CreatePrograms, OpenFiles>): SnapshotForOperationResults<CreatePrograms, OpenFiles>;
        (params: CreateSnapshotParams): Snapshot;
        gen<const CreatePrograms extends CreateSnapshotParams["createPrograms"] = undefined, const OpenFiles extends CreateSnapshotParams["openFiles"] = undefined>(params: SnapshotOperationParams<CreateSnapshotParams, CreatePrograms, OpenFiles>): Generator<ProtocolRequest, SnapshotForOperationResults<CreatePrograms, OpenFiles>, ProtocolResponse["result"]>;
        gen(params: CreateSnapshotParams): Generator<ProtocolRequest, Snapshot, ProtocolResponse["result"]>;
    };
    /**
     * Gets the default project for a given file from the configured projects and
     * inferred project already loaded in the snapshot. Synthetic projects are not
     * considered. Files that have been opened with `openFiles` are guaranteed to
     * have a result.
     */
    get getDefaultProjectForFile(): {
        (file: DocumentIdentifier): Project | undefined;
        gen(file: DocumentIdentifier): Generator<ProtocolRequest, Project | undefined, ProtocolResponse["result"]>;
    };
    [globalThis.Symbol.dispose](): void;
    get dispose(): {
        (): void;
        gen(): Generator<ProtocolRequest, void, ProtocolResponse["result"]>;
    };
    private get disposeWorker();
    isDisposed(): boolean;
    private ensureNotDisposed;
    private requireProject;
}
export declare class ModuleResolver {
    readonly id: number;
    private readonly client;
    private readonly disposeCallback;
    private disposed;
    private constructor();
    get resolveModuleName(): {
        (moduleName: string, containingDirectory: DocumentIdentifier, resolutionMode?: ResolutionMode, options?: {
            snapshot?: Snapshot | InProgressSnapshot | undefined;
        }): ResolveModuleNameResult;
        gen(moduleName: string, containingDirectory: DocumentIdentifier, resolutionMode?: ResolutionMode, options?: {
            snapshot?: Snapshot | InProgressSnapshot | undefined;
        }): Generator<ProtocolRequest, ResolveModuleNameResult, ProtocolResponse["result"]>;
    };
    /** Resolves a type directive using this resolver's options and the selected snapshot or live filesystem. */
    get resolveTypeReferenceDirective(): {
        (typeReferenceDirectiveName: string, containingFile: DocumentIdentifier, resolutionMode?: ResolutionMode, options?: {
            snapshot?: Snapshot | InProgressSnapshot | undefined;
        }): ResolveTypeReferenceDirectiveResult;
        gen(typeReferenceDirectiveName: string, containingFile: DocumentIdentifier, resolutionMode?: ResolutionMode, options?: {
            snapshot?: Snapshot | InProgressSnapshot | undefined;
        }): Generator<ProtocolRequest, ResolveTypeReferenceDirectiveResult, ProtocolResponse["result"]>;
    };
    [globalThis.Symbol.dispose](): void;
    get dispose(): {
        (): void;
        gen(): Generator<ProtocolRequest, void, ProtocolResponse["result"]>;
    };
}
export declare class Project<Id extends ProjectId = ProjectId> {
    readonly id: Id;
    readonly configFileName: RootedFilePath | undefined;
    readonly currentDirectory: RootedDirectoryPath;
    readonly dirty: boolean;
    readonly parsedCommandLine: ParsedCommandLine;
    readonly program: Program<Id>;
    readonly checker: Checker;
    readonly languageService: LanguageService;
    private constructor();
    dispose(): void;
}
export declare class LanguageService {
    private snapshotId;
    private project;
    private objectRegistry;
    private get client();
    private constructor();
    get getImportAdderEdits(): {
        (file: DocumentIdentifier, actions: readonly APIImportAdderAction[]): readonly TextEdit[];
        gen(file: DocumentIdentifier, actions: readonly APIImportAdderAction[]): Generator<ProtocolRequest, readonly TextEdit[], ProtocolResponse["result"]>;
    };
    get getImportEditsForSymbols(): {
        (file: DocumentIdentifier, symbols: readonly Symbol[], options?: GetImportEditsForSymbolsOptions): readonly TextEdit[];
        gen(file: DocumentIdentifier, symbols: readonly Symbol[], options?: GetImportEditsForSymbolsOptions): Generator<ProtocolRequest, readonly TextEdit[], ProtocolResponse["result"]>;
    };
    get getReferencedSymbolsForNode(): {
        (node: Node, position: number): ReferencedSymbolEntry[];
        gen(node: Node, position: number): Generator<ProtocolRequest, ReferencedSymbolEntry[], ProtocolResponse["result"]>;
    };
    get getSignatureUsage(): {
        (signatureDecl: Node): SignatureUsage[];
        gen(signatureDecl: Node): Generator<ProtocolRequest, SignatureUsage[], ProtocolResponse["result"]>;
    };
    get getCompletionsAtPosition(): {
        (document: string, position: number, options?: CompletionOptions): CompletionInfo | undefined;
        gen(document: string, position: number, options?: CompletionOptions): Generator<ProtocolRequest, CompletionInfo | undefined, ProtocolResponse["result"]>;
    };
    /**
     * Format a synthesized node with the correct indentation for insertion at a
     * specific position in an existing source file.
     *
     * @param node The synthesized AST node to format.
     * @param file The target file where the node will be inserted.
     * @param position The UTF-16 code-unit offset in the target file for insertion.
     * @returns The formatted text of the node, indented for the insertion position.
     */
    get formatNodeForInsertion(): {
        (node: Node, file: DocumentIdentifier, position: number): string;
        gen(node: Node, file: DocumentIdentifier, position: number): Generator<ProtocolRequest, string, ProtocolResponse["result"]>;
    };
    get formatDocument(): {
        (file: DocumentIdentifier, options?: FormatCodeSettings): readonly TextEdit[];
        gen(file: DocumentIdentifier, options?: FormatCodeSettings): Generator<ProtocolRequest, readonly TextEdit[], ProtocolResponse["result"]>;
    };
    get formatDocumentRange(): {
        (file: DocumentIdentifier, pos: number, end: number, options?: FormatCodeSettings): readonly TextEdit[];
        gen(file: DocumentIdentifier, pos: number, end: number, options?: FormatCodeSettings): Generator<ProtocolRequest, readonly TextEdit[], ProtocolResponse["result"]>;
    };
    get getIndentation(): {
        (file: DocumentIdentifier, position: number, options?: FormatCodeSettings): number;
        gen(file: DocumentIdentifier, position: number, options?: FormatCodeSettings): Generator<ProtocolRequest, number, ProtocolResponse["result"]>;
    };
    get organizeImports(): {
        (file: DocumentIdentifier, mode?: OrganizeImportsMode): readonly TextEdit[];
        gen(file: DocumentIdentifier, mode?: OrganizeImportsMode): Generator<ProtocolRequest, readonly TextEdit[], ProtocolResponse["result"]>;
    };
    get rename(): {
        (file: DocumentIdentifier, position: number, newName: string, options?: {
            useAliasesForRename?: boolean | undefined;
        }): readonly FileTextEdits[];
        gen(file: DocumentIdentifier, position: number, newName: string, options?: {
            useAliasesForRename?: boolean | undefined;
        }): Generator<ProtocolRequest, readonly FileTextEdits[], ProtocolResponse["result"]>;
    };
    get getDefinition(): {
        (file: DocumentIdentifier, position: number): readonly FileSpan[];
        gen(file: DocumentIdentifier, position: number): Generator<ProtocolRequest, readonly FileSpan[], ProtocolResponse["result"]>;
    };
    get getImplementations(): {
        (file: DocumentIdentifier, position: number): readonly ImplementationLocation[];
        gen(file: DocumentIdentifier, position: number): Generator<ProtocolRequest, readonly ImplementationLocation[], ProtocolResponse["result"]>;
    };
    get getCodeFixes(): {
        (file: DocumentIdentifier, pos: number, end: number, options?: {
            errorCodes?: readonly number[] | undefined;
            quotePreference?: string | undefined;
            formatOptions?: FormatCodeSettings | undefined;
        }): readonly CodeFixAction[];
        gen(file: DocumentIdentifier, pos: number, end: number, options?: {
            errorCodes?: readonly number[] | undefined;
            quotePreference?: string | undefined;
            formatOptions?: FormatCodeSettings | undefined;
        }): Generator<ProtocolRequest, readonly CodeFixAction[], ProtocolResponse["result"]>;
    };
    get getCombinedCodeFix(): {
        (file: DocumentIdentifier, fixId: string, options?: {
            quotePreference?: string | undefined;
            formatOptions?: FormatCodeSettings | undefined;
        }): CombinedCodeActions;
        gen(file: DocumentIdentifier, fixId: string, options?: {
            quotePreference?: string | undefined;
            formatOptions?: FormatCodeSettings | undefined;
        }): Generator<ProtocolRequest, CombinedCodeActions, ProtocolResponse["result"]>;
    };
}
export declare class Program<Id extends ProjectId = ProjectId> implements FormatDiagnosticsHost {
    readonly id: Id;
    private readonly project;
    private readonly toPath;
    private readonly decoder;
    private readonly sourceFileMetadataCache;
    private ownedSnapshot;
    private disposePromise;
    private get client();
    private get sourceFileCache();
    private constructor();
    getCurrentDirectory(): RootedDirectoryPath;
    getCanonicalFileName(fileName: string): string;
    getNewLine(): string;
    [globalThis.Symbol.dispose](): void;
    get dispose(): {
        (): void;
        gen(): Generator<ProtocolRequest, void, ProtocolResponse["result"]>;
    };
    private get disposeWorker();
    getCompilerOptions(): CompilerOptions;
    getRootFileNames(): readonly RootedFilePath[];
    getProjectReferences(): readonly ProjectReference[] | undefined;
    get getStatistics(): {
        (): ProgramStatisticsResponse;
        gen(): Generator<ProtocolRequest, ProgramStatisticsResponse, ProtocolResponse["result"]>;
    };
    get getSourceFile(): {
        (file: DocumentIdentifier): SourceFile | undefined;
        gen(file: DocumentIdentifier): Generator<ProtocolRequest, SourceFile | undefined, ProtocolResponse["result"]>;
    };
    /**
     * Returns the source file for an already-canonical path.
     */
    get getSourceFileByPath(): {
        (path: PathKey): SourceFile | undefined;
        gen(path: PathKey): Generator<ProtocolRequest, SourceFile | undefined, ProtocolResponse["result"]>;
    };
    private get getSourceFileWorker();
    get getResolvedModule(): {
        (file: DocumentIdentifier, moduleName: string, mode: ModuleKind): ResolvedModule | undefined;
        gen(file: DocumentIdentifier, moduleName: string, mode: ModuleKind): Generator<ProtocolRequest, ResolvedModule | undefined, ProtocolResponse["result"]>;
    };
    get getModeForUsageLocation(): {
        (file: DocumentIdentifier, usage: StringLiteralLikeNode): ModuleKind;
        gen(file: DocumentIdentifier, usage: StringLiteralLikeNode): Generator<ProtocolRequest, ModuleKind, ProtocolResponse["result"]>;
    };
    get getModeForResolutionAtIndex(): {
        (file: DocumentIdentifier, index: number): ModuleKind;
        gen(file: DocumentIdentifier, index: number): Generator<ProtocolRequest, ModuleKind, ProtocolResponse["result"]>;
    };
    get getResolvedModuleFromModuleSpecifier(): {
        (moduleSpecifier: StringLiteralLikeNode, sourceFile?: DocumentIdentifier): ResolvedModule | undefined;
        gen(moduleSpecifier: StringLiteralLikeNode, sourceFile?: DocumentIdentifier): Generator<ProtocolRequest, ResolvedModule | undefined, ProtocolResponse["result"]>;
    };
    get getResolvedTypeReferenceDirective(): {
        (file: DocumentIdentifier, typeDirectiveName: string, mode: ModuleKind): ResolvedTypeReferenceDirective | undefined;
        gen(file: DocumentIdentifier, typeDirectiveName: string, mode: ModuleKind): Generator<ProtocolRequest, ResolvedTypeReferenceDirective | undefined, ProtocolResponse["result"]>;
    };
    get getResolvedTypeReferenceDirectiveFromTypeReferenceDirective(): {
        (typeReferenceDirective: FileReference, sourceFile: DocumentIdentifier): ResolvedTypeReferenceDirective | undefined;
        gen(typeReferenceDirective: FileReference, sourceFile: DocumentIdentifier): Generator<ProtocolRequest, ResolvedTypeReferenceDirective | undefined, ProtocolResponse["result"]>;
    };
    get getSourceFileNames(): {
        (): readonly RootedFilePath[];
        gen(): Generator<ProtocolRequest, readonly RootedFilePath[], ProtocolResponse["result"]>;
    };
    /**
     * Returns program-stored metadata for the given source file, or `undefined` if the file
     * is not part of the program. Metadata is fetched lazily per file and cached on this
     * `Program` instance.
     */
    get getSourceFileMetadata(): {
        (file: DocumentIdentifier): SourceFileMetadata | undefined;
        gen(file: DocumentIdentifier): Generator<ProtocolRequest, SourceFileMetadata | undefined, ProtocolResponse["result"]>;
    };
    /**
     * Returns program-stored metadata for the source file at the given path, or `undefined`
     * if the file is not part of the program. Like {@link getSourceFileMetadata}, but skips
     * the file name to path conversion. Metadata is fetched lazily per file and cached on
     * this `Program` instance.
     */
    get getSourceFileMetadataByPath(): {
        (path: PathKey): SourceFileMetadata | undefined;
        gen(path: PathKey): Generator<ProtocolRequest, SourceFileMetadata | undefined, ProtocolResponse["result"]>;
    };
    private get fetchSourceFileMetadata();
    private pathKeyForFileName;
    /**
     * Returns whether the given source file was loaded as part of an external library
     * (e.g. a dependency resolved from `node_modules`). The underlying program metadata is
     * fetched lazily per file and cached on this `Program` instance.
     */
    get isSourceFileFromExternalLibrary(): {
        (file: SourceFile): boolean;
        gen(file: SourceFile): Generator<ProtocolRequest, boolean, ProtocolResponse["result"]>;
    };
    /**
     * Returns whether the given source file is a default library file (e.g. `lib.d.ts`).
     * The underlying program metadata is fetched lazily per file and cached on this
     * `Program` instance.
     */
    get isSourceFileDefaultLibrary(): {
        (file: SourceFile): boolean;
        gen(file: SourceFile): Generator<ProtocolRequest, boolean, ProtocolResponse["result"]>;
    };
    /**
     * Get all config source file names associated with this program's project config.
     * Includes the root config file and any extended config files.
     */
    get getConfigFileNames(): {
        (): readonly RootedFilePath[];
        gen(): Generator<ProtocolRequest, readonly RootedFilePath[], ProtocolResponse["result"]>;
    };
    /**
     * Get a config source file by file name/URI.
     * This can return the project's root tsconfig file or one of its extended config files.
     */
    get getConfigSourceFile(): {
        (file: DocumentIdentifier): SourceFile | undefined;
        gen(file: DocumentIdentifier): Generator<ProtocolRequest, SourceFile | undefined, ProtocolResponse["result"]>;
    };
    /**
     * Get syntactic (parse) diagnostics for specific files or all files.
     * @param file - Optional file(s) to get diagnostics for. If omitted, returns diagnostics for all files.
     */
    get getSyntacticDiagnostics(): {
        (file?: DocumentIdentifier | readonly DocumentIdentifier[]): readonly Diagnostic[];
        gen(file?: DocumentIdentifier | readonly DocumentIdentifier[]): Generator<ProtocolRequest, readonly Diagnostic[], ProtocolResponse["result"]>;
    };
    /**
     * Get binder diagnostics for specific files or all files.
     * @param file - Optional file(s) to get diagnostics for. If omitted, returns diagnostics for all files.
     */
    get getBindDiagnostics(): {
        (file?: DocumentIdentifier | readonly DocumentIdentifier[]): readonly Diagnostic[];
        gen(file?: DocumentIdentifier | readonly DocumentIdentifier[]): Generator<ProtocolRequest, readonly Diagnostic[], ProtocolResponse["result"]>;
    };
    /**
     * Get semantic (type-check) diagnostics for specific files or all files.
     * @param file - Optional file(s) to get diagnostics for. If omitted, returns diagnostics for all files.
     */
    get getSemanticDiagnostics(): {
        (file?: DocumentIdentifier | readonly DocumentIdentifier[]): readonly Diagnostic[];
        gen(file?: DocumentIdentifier | readonly DocumentIdentifier[]): Generator<ProtocolRequest, readonly Diagnostic[], ProtocolResponse["result"]>;
    };
    /**
     * Get suggestion diagnostics for specific files or all files.
     * @param file - Optional file(s) to get diagnostics for. If omitted, returns diagnostics for all files.
     */
    get getSuggestionDiagnostics(): {
        (file?: DocumentIdentifier | readonly DocumentIdentifier[]): readonly Diagnostic[];
        gen(file?: DocumentIdentifier | readonly DocumentIdentifier[]): Generator<ProtocolRequest, readonly Diagnostic[], ProtocolResponse["result"]>;
    };
    /**
     * Get declaration emit diagnostics for specific files or all files.
     * @param file - Optional file(s) to get diagnostics for. If omitted, returns diagnostics for all files.
     */
    get getDeclarationDiagnostics(): {
        (file?: DocumentIdentifier | readonly DocumentIdentifier[]): readonly Diagnostic[];
        gen(file?: DocumentIdentifier | readonly DocumentIdentifier[]): Generator<ProtocolRequest, readonly Diagnostic[], ProtocolResponse["result"]>;
    };
    /**
     * Get program-wide diagnostics for the project, including compiler options diagnostics.
     */
    get getProgramDiagnostics(): {
        (): readonly Diagnostic[];
        gen(): Generator<ProtocolRequest, readonly Diagnostic[], ProtocolResponse["result"]>;
    };
    /**
     * Get global (non-file-specific) semantic diagnostics for the project.
     */
    get getGlobalDiagnostics(): {
        (): readonly Diagnostic[];
        gen(): Generator<ProtocolRequest, readonly Diagnostic[], ProtocolResponse["result"]>;
    };
    /**
     * Get config file parsing diagnostics for the project.
     */
    get getConfigFileParsingDiagnostics(): {
        (): readonly Diagnostic[];
        gen(): Generator<ProtocolRequest, readonly Diagnostic[], ProtocolResponse["result"]>;
    };
    /**
     * Emits files to the configured filesystem. Layer and host filesystems are
     * written through; full filesystems remain immutable and return emitted
     * files in {@link EmitResult.fileSystem}.
     */
    get emit(): {
        (emitOnly?: EmitOnly): EmitResult;
        gen(emitOnly?: EmitOnly): Generator<ProtocolRequest, EmitResult, ProtocolResponse["result"]>;
    };
    /**
     * Emits files and returns their contents without writing to the filesystem.
     */
    get emitToString(): {
        (emitOnly?: EmitOnly): EmitOutput;
        gen(emitOnly?: EmitOnly): Generator<ProtocolRequest, EmitOutput, ProtocolResponse["result"]>;
    };
    /**
     * Gets JavaScript output for selected files regardless of project `noEmit`, `emitDeclarationOnly`, and `noEmitOnError` settings.
     */
    get getJavaScriptEmit(): {
        (files: readonly DocumentIdentifier[]): EmitOutput;
        gen(files: readonly DocumentIdentifier[]): Generator<ProtocolRequest, EmitOutput, ProtocolResponse["result"]>;
    };
    /**
     * Gets declaration output for selected files regardless of project `noEmit`, `declaration`, `emitDeclarationOnly`, and `noEmitOnError` settings.
     */
    get getDeclarationEmit(): {
        (files: readonly DocumentIdentifier[]): EmitOutput;
        gen(files: readonly DocumentIdentifier[]): Generator<ProtocolRequest, EmitOutput, ProtocolResponse["result"]>;
    };
    getProject(): Project<Id>;
}
export interface BuildOrchestratorOptions {
    cwd?: string | undefined;
    dry?: boolean;
    force?: boolean;
    verbose?: boolean;
    stopBuildOnErrors?: boolean;
    overrideCompilerOptions?: OverrideCompilerOptions;
}
export interface OverrideCompilerOptions {
    incremental?: boolean;
    assumeChangesOnlyAffectDirectDependencies?: boolean;
    declaration?: boolean;
    declarationMap?: boolean;
    emitDeclarationOnly?: boolean;
    sourceMap?: boolean;
    inlineSourceMap?: boolean;
    traceResolution?: boolean;
}
export declare class BuildOrchestrator {
    private client;
    private id;
    private disposed;
    private disposePromise;
    private onDispose;
    private constructor();
    [globalThis.Symbol.dispose](): void;
    get dispose(): {
        (): void;
        gen(): Generator<ProtocolRequest, void, ProtocolResponse["result"]>;
    };
    private get disposeWorker();
    get build(): {
        (project?: string): BuildResponse;
        gen(project?: string): Generator<ProtocolRequest, BuildResponse, ProtocolResponse["result"]>;
    };
    get buildReferences(): {
        (project: string): BuildResponse;
        gen(project: string): Generator<ProtocolRequest, BuildResponse, ProtocolResponse["result"]>;
    };
    get clean(): {
        (project?: string): CleanBuildResponse;
        gen(project?: string): Generator<ProtocolRequest, CleanBuildResponse, ProtocolResponse["result"]>;
    };
    get cleanReferences(): {
        (project?: string): CleanBuildResponse;
        gen(project?: string): Generator<ProtocolRequest, CleanBuildResponse, ProtocolResponse["result"]>;
    };
    isDisposed(): boolean;
    private ensureNotDisposed;
}
export declare class Checker {
    /** Get the original symbols underlying a synthetic, instantiated, or mapped property. */
    get getRootSymbols(): {
        (symbol: Symbol): readonly Symbol[];
        gen(symbol: Symbol): Generator<ProtocolRequest, readonly Symbol[], ProtocolResponse["result"]>;
    };
    /** Get inferred or explicit signature type arguments; empty when the signature has no instantiation. */
    get getTypeArgumentsForResolvedSignature(): {
        (signature: Signature): readonly Type[];
        gen(signature: Signature): Generator<ProtocolRequest, readonly Type[], ProtocolResponse["result"]>;
    };
    /** Get the source type of an object/array assignment pattern, including nested patterns and for-of initializers. */
    get getTypeOfAssignmentPattern(): {
        (node: ObjectLiteralExpression | ArrayLiteralExpression): Type | undefined;
        gen(node: ObjectLiteralExpression | ArrayLiteralExpression): Generator<ProtocolRequest, Type | undefined, ProtocolResponse["result"]>;
    };
    /** Get the distinct constructor parameter and instance property symbols of a parameter property. */
    get getSymbolsOfParameterPropertyDeclaration(): {
        (node: ParameterDeclaration): {
            parameter: Symbol;
            property: Symbol;
        };
        gen(node: ParameterDeclaration): Generator<ProtocolRequest, {
            parameter: Symbol;
            property: Symbol;
        }, ProtocolResponse["result"]>;
    };
    /** Whether the named property exists and is accessible at this access location. */
    get isValidPropertyAccess(): {
        (node: PropertyAccessExpression | QualifiedName | ImportTypeNode, propertyName: string): boolean;
        gen(node: PropertyAccessExpression | QualifiedName | ImportTypeNode, propertyName: string): Generator<ProtocolRequest, boolean, ProtocolResponse["result"]>;
    };
    /** Whether a parameter may be omitted, including defaults and untyped IIFE parameters. */
    get isOptionalParameter(): {
        (node: ParameterDeclaration): boolean;
        gen(node: ParameterDeclaration): Generator<ProtocolRequest, boolean, ProtocolResponse["result"]>;
    };
    private snapshotId;
    private project;
    private objectRegistry;
    private wellKnownSymbols;
    private wellKnownSignatures;
    private get client();
    private constructor();
    dispose(): void;
    /** Get the merged symbol, or the original symbol if it has not been merged. */
    get getMergedSymbol(): {
        (symbol: Symbol): Symbol;
        gen(symbol: Symbol): Generator<ProtocolRequest, Symbol, ProtocolResponse["result"]>;
    };
    /**
     * Get a node's merged symbol. For a declaration, prefer
     * {@link Checker.getSymbolOfDeclaration} for a non-nullable result.
     */
    get getSymbolOfNode(): {
        (node: Node): Symbol | undefined;
        gen(node: Node): Generator<ProtocolRequest, Symbol | undefined, ProtocolResponse["result"]>;
    };
    /** Get a declaration's merged symbol. */
    get getSymbolOfDeclaration(): {
        (node: Declaration): Symbol;
        gen(node: Declaration): Generator<ProtocolRequest, Symbol, ProtocolResponse["result"]>;
    };
    /** Get a symbol's merged parent, if any. */
    get getParentOfSymbol(): {
        (symbol: Symbol): Symbol | undefined;
        gen(symbol: Symbol): Generator<ProtocolRequest, Symbol | undefined, ProtocolResponse["result"]>;
    };
    get getSymbolAtLocation(): {
        (node: Node): Symbol | undefined;
        (nodes: readonly Node[]): (Symbol | undefined)[];
        gen(node: Node): Generator<ProtocolRequest, Symbol | undefined, ProtocolResponse["result"]>;
        gen(nodes: readonly Node[]): Generator<ProtocolRequest, (Symbol | undefined)[], ProtocolResponse["result"]>;
    };
    get getSymbolAtPosition(): {
        (file: DocumentIdentifier, position: number): Symbol | undefined;
        (file: DocumentIdentifier, positions: readonly number[]): (Symbol | undefined)[];
        gen(file: DocumentIdentifier, position: number): Generator<ProtocolRequest, Symbol | undefined, ProtocolResponse["result"]>;
        gen(file: DocumentIdentifier, positions: readonly number[]): Generator<ProtocolRequest, (Symbol | undefined)[], ProtocolResponse["result"]>;
    };
    get getSymbolOfSourceFile(): {
        (file: DocumentIdentifier): Symbol | undefined;
        (files: readonly DocumentIdentifier[]): (Symbol | undefined)[];
        gen(file: DocumentIdentifier): Generator<ProtocolRequest, Symbol | undefined, ProtocolResponse["result"]>;
        gen(files: readonly DocumentIdentifier[]): Generator<ProtocolRequest, (Symbol | undefined)[], ProtocolResponse["result"]>;
    };
    /**
     * Get the type of a symbol. Always returns a type; for symbols whose type
     * cannot be determined the checker yields the error type (use
     * {@link Type.isErrorType} to detect it).
     */
    get getTypeOfSymbol(): {
        (symbol: Symbol): Type;
        (symbols: readonly Symbol[]): Type[];
        gen(symbol: Symbol): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
        gen(symbols: readonly Symbol[]): Generator<ProtocolRequest, Type[], ProtocolResponse["result"]>;
    };
    /**
     * Get the declared type of a symbol. Always returns a type; for symbols whose
     * declared type cannot be determined the checker yields the error type (use
     * {@link Type.isErrorType} to detect it).
     */
    get getDeclaredTypeOfSymbol(): {
        (symbol: Symbol): Type;
        gen(symbol: Symbol): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    /**
     * Get the type of a symbol, excluding the missing type when
     * `exactOptionalPropertyTypes: true` is set; for symbols whose
     * type cannot be determined the checker yields the error type
     * (use {@link Type.isErrorType} to detect it).
     */
    get getNonMissingTypeOfSymbol(): {
        (symbol: Symbol): Type;
        gen(symbol: Symbol): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    get getReferencesToSymbolInFile(): {
        (file: DocumentIdentifier, symbol: Symbol): NodeHandle[];
        gen(file: DocumentIdentifier, symbol: Symbol): Generator<ProtocolRequest, NodeHandle[], ProtocolResponse["result"]>;
    };
    /**
     * Get the type at a node location. Always returns a type; for nodes whose
     * type cannot be determined the checker yields the error type (use
     * {@link Type.isErrorType} to detect it).
     */
    get getTypeAtLocation(): {
        (node: Node): Type;
        (nodes: readonly Node[]): Type[];
        gen(node: Node): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
        gen(nodes: readonly Node[]): Generator<ProtocolRequest, Type[], ProtocolResponse["result"]>;
    };
    get getSignaturesOfType(): {
        (type: Type, kind: SignatureKind): readonly Signature[];
        gen(type: Type, kind: SignatureKind): Generator<ProtocolRequest, readonly Signature[], ProtocolResponse["result"]>;
    };
    /**
     * Get the resolved signature of a call-like expression. Always returns a
     * signature; when a call cannot be resolved the checker yields the unknown
     * signature (use {@link Checker.isUnknownSignature} to detect it).
     */
    get getResolvedSignature(): {
        (node: Node): Signature;
        gen(node: Node): Generator<ProtocolRequest, Signature, ProtocolResponse["result"]>;
    };
    get getTypeAtPosition(): {
        (file: DocumentIdentifier, position: number): Type | undefined;
        (file: DocumentIdentifier, positions: readonly number[]): (Type | undefined)[];
        gen(file: DocumentIdentifier, position: number): Generator<ProtocolRequest, Type | undefined, ProtocolResponse["result"]>;
        gen(file: DocumentIdentifier, positions: readonly number[]): Generator<ProtocolRequest, (Type | undefined)[], ProtocolResponse["result"]>;
    };
    get resolveName(): {
        (name: string, meaning: SymbolFlags, location?: Node | DocumentPosition, excludeGlobals?: boolean): Symbol | undefined;
        gen(name: string, meaning: SymbolFlags, location?: Node | DocumentPosition, excludeGlobals?: boolean): Generator<ProtocolRequest, Symbol | undefined, ProtocolResponse["result"]>;
    };
    /**
     * Returns all symbols with the given meaning that are visible at `location`.
     */
    get getSymbolsInScope(): {
        (location: Node | DocumentPosition, meaning: SymbolFlags): readonly Symbol[];
        gen(location: Node | DocumentPosition, meaning: SymbolFlags): Generator<ProtocolRequest, readonly Symbol[], ProtocolResponse["result"]>;
    };
    get getResolvedSymbol(): {
        (node: Identifier): Symbol | undefined;
        gen(node: Identifier): Generator<ProtocolRequest, Symbol | undefined, ProtocolResponse["result"]>;
    };
    get getContextualType(): {
        (node: Expression): Type | undefined;
        gen(node: Expression): Generator<ProtocolRequest, Type | undefined, ProtocolResponse["result"]>;
    };
    get getContextualTypeForArgumentAtIndex(): {
        (node: CallLikeExpression, argIndex: number): Type | undefined;
        gen(node: CallLikeExpression, argIndex: number): Generator<ProtocolRequest, Type | undefined, ProtocolResponse["result"]>;
    };
    get getAwaitedType(): {
        (type: Type): Type | undefined;
        gen(type: Type): Generator<ProtocolRequest, Type | undefined, ProtocolResponse["result"]>;
    };
    /** Get the base type of a literal type (e.g. `number` for `42`). Always returns a type. */
    get getBaseTypeOfLiteralType(): {
        (type: Type): Type;
        gen(type: Type): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    /** Get the type with `null` and `undefined` removed. Always returns a type. */
    get getNonNullableType(): {
        (type: Type): Type;
        gen(type: Type): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    /**
     * Add `undefined` and/or `null` to a type, as indicated by `flags` (a combination of
     * {@link TypeFlags.Undefined} and {@link TypeFlags.Null}). Always returns a type.
     */
    get getNullableType(): {
        (type: Type, flags: TypeFlags): Type;
        gen(type: Type, flags: TypeFlags): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    /**
     * Get the type for a type node. Always returns a type; for type nodes whose
     * type cannot be determined the checker yields the error type (use
     * {@link Type.isErrorType} to detect it).
     */
    get getTypeFromTypeNode(): {
        (node: TypeNode): Type;
        gen(node: TypeNode): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    /** Get the widened type. Always returns a type. */
    get getWidenedType(): {
        (type: Type): Type;
        gen(type: Type): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    /**
     * Get the type of the parameter at the given index in a signature. Always
     * returns a type; an out-of-range index yields the `any` type.
     */
    get getParameterType(): {
        (signature: Signature, index: number): Type;
        gen(signature: Signature, index: number): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    get isArrayLikeType(): {
        (type: Type): boolean;
        gen(type: Type): Generator<ProtocolRequest, boolean, ProtocolResponse["result"]>;
    };
    get isTypeAssignableTo(): {
        (source: Type, target: Type): boolean;
        gen(source: Type, target: Type): Generator<ProtocolRequest, boolean, ProtocolResponse["result"]>;
    };
    get getShorthandAssignmentValueSymbol(): {
        (node: Node): Symbol | undefined;
        gen(node: Node): Generator<ProtocolRequest, Symbol | undefined, ProtocolResponse["result"]>;
    };
    /**
     * Get the type of a symbol as narrowed at a specific location. Always returns
     * a type; for symbols whose type cannot be determined the checker yields the
     * error type (use {@link Type.isErrorType} to detect it).
     */
    get getTypeOfSymbolAtLocation(): {
        (symbol: Symbol, location: Node): Type;
        gen(symbol: Symbol, location: Node): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    private get getIntrinsicType();
    get getAnyType(): {
        (): Type;
        gen(): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    get getStringType(): {
        (): Type;
        gen(): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    get getNumberType(): {
        (): Type;
        gen(): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    get getBooleanType(): {
        (): Type;
        gen(): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    get getVoidType(): {
        (): Type;
        gen(): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    get getUndefinedType(): {
        (): Type;
        gen(): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    get getNullType(): {
        (): Type;
        gen(): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    get getNeverType(): {
        (): Type;
        gen(): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    get getUnknownType(): {
        (): Type;
        gen(): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    get getBigIntType(): {
        (): Type;
        gen(): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    get getESSymbolType(): {
        (): Type;
        gen(): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    get getNonPrimitiveType(): {
        (): Type;
        gen(): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    get getFalseType(): {
        (): Type;
        gen(): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    get getTrueType(): {
        (): Type;
        gen(): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    /** Get (or create) the singleton type for a string literal value. Always returns a type. */
    get getStringLiteralType(): {
        (value: string): Type;
        gen(value: string): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    /** Get (or create) the singleton type for a numeric literal value. Always returns a type. */
    get getNumberLiteralType(): {
        (value: number): Type;
        gen(value: number): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    /** Get (or create) the singleton type for a bigint literal value. Always returns a type. */
    get getBigIntLiteralType(): {
        (value: bigint): Type;
        gen(value: bigint): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    get getJsxIntrinsicTagNamesAt(): {
        (location: Node): readonly Symbol[];
        gen(location: Node): Generator<ProtocolRequest, readonly Symbol[], ProtocolResponse["result"]>;
    };
    /**
     * Look up a private identifier (e.g. `"#foo"`, including the leading `#`) lexically in scope
     * at `location`, and if found, return the corresponding property of `type`.
     */
    get getPrivateIdentifierPropertyOfType(): {
        (type: Type, name: string, location: Node): Symbol | undefined;
        gen(type: Type, name: string, location: Node): Generator<ProtocolRequest, Symbol | undefined, ProtocolResponse["result"]>;
    };
    get typeToTypeNode(): {
        (type: Type, enclosingDeclaration?: Node, flags?: number): TypeNode | undefined;
        gen(type: Type, enclosingDeclaration?: Node, flags?: number): Generator<ProtocolRequest, TypeNode | undefined, ProtocolResponse["result"]>;
    };
    get signatureToSignatureDeclaration(): {
        (signature: Signature, kind: SyntaxKind, enclosingDeclaration?: Node, flags?: NodeBuilderFlags): Node | undefined;
        gen(signature: Signature, kind: SyntaxKind, enclosingDeclaration?: Node, flags?: NodeBuilderFlags): Generator<ProtocolRequest, Node | undefined, ProtocolResponse["result"]>;
    };
    get symbolToEntityName(): {
        (symbol: Symbol, meaning: SymbolFlags, enclosingDeclaration?: Node, flags?: NodeBuilderFlags): EntityName | undefined;
        gen(symbol: Symbol, meaning: SymbolFlags, enclosingDeclaration?: Node, flags?: NodeBuilderFlags): Generator<ProtocolRequest, EntityName | undefined, ProtocolResponse["result"]>;
    };
    get symbolToExpression(): {
        (symbol: Symbol, meaning: SymbolFlags, enclosingDeclaration?: Node, flags?: NodeBuilderFlags): Expression | undefined;
        gen(symbol: Symbol, meaning: SymbolFlags, enclosingDeclaration?: Node, flags?: NodeBuilderFlags): Generator<ProtocolRequest, Expression | undefined, ProtocolResponse["result"]>;
    };
    get symbolToParameterDeclaration(): {
        (symbol: Symbol, enclosingDeclaration?: Node, flags?: NodeBuilderFlags): ParameterDeclaration | undefined;
        gen(symbol: Symbol, enclosingDeclaration?: Node, flags?: NodeBuilderFlags): Generator<ProtocolRequest, ParameterDeclaration | undefined, ProtocolResponse["result"]>;
    };
    get symbolToTypeParameterDeclarations(): {
        (symbol: Symbol, enclosingDeclaration?: Node, flags?: NodeBuilderFlags): readonly TypeParameterDeclaration[] | undefined;
        gen(symbol: Symbol, enclosingDeclaration?: Node, flags?: NodeBuilderFlags): Generator<ProtocolRequest, readonly TypeParameterDeclaration[] | undefined, ProtocolResponse["result"]>;
    };
    get typeParameterToDeclaration(): {
        (parameter: TypeParameter, enclosingDeclaration?: Node, flags?: NodeBuilderFlags): TypeParameterDeclaration | undefined;
        gen(parameter: TypeParameter, enclosingDeclaration?: Node, flags?: NodeBuilderFlags): Generator<ProtocolRequest, TypeParameterDeclaration | undefined, ProtocolResponse["result"]>;
    };
    get indexInfoToIndexSignatureDeclaration(): {
        (info: IndexInfo, enclosingDeclaration?: Node, flags?: NodeBuilderFlags): IndexSignatureDeclaration | undefined;
        gen(info: IndexInfo, enclosingDeclaration?: Node, flags?: NodeBuilderFlags): Generator<ProtocolRequest, IndexSignatureDeclaration | undefined, ProtocolResponse["result"]>;
    };
    get typePredicateToString(): {
        (predicate: TypePredicate, enclosingDeclaration?: Node, flags?: TypeFormatFlags): string;
        gen(predicate: TypePredicate, enclosingDeclaration?: Node, flags?: TypeFormatFlags): Generator<ProtocolRequest, string, ProtocolResponse["result"]>;
    };
    /** Formats a call or construct signature, using the signature's own kind. */
    get signatureToString(): {
        (signature: Signature, enclosingDeclaration?: Node, flags?: TypeFormatFlags): string;
        gen(signature: Signature, enclosingDeclaration?: Node, flags?: TypeFormatFlags): Generator<ProtocolRequest, string, ProtocolResponse["result"]>;
    };
    /** Formats a symbol, optionally qualifying its name relative to an enclosing declaration. */
    get symbolToString(): {
        (symbol: Symbol, enclosingDeclaration?: Node, meaning?: SymbolFlags, flags?: SymbolFormatFlags): string;
        gen(symbol: Symbol, enclosingDeclaration?: Node, meaning?: SymbolFlags, flags?: SymbolFormatFlags): Generator<ProtocolRequest, string, ProtocolResponse["result"]>;
    };
    get typeToString(): {
        (type: Type, enclosingDeclaration?: Node, flags?: TypeFormatFlags): string;
        gen(type: Type, enclosingDeclaration?: Node, flags?: TypeFormatFlags): Generator<ProtocolRequest, string, ProtocolResponse["result"]>;
    };
    get isContextSensitive(): {
        (node: Node): boolean;
        gen(node: Node): Generator<ProtocolRequest, boolean, ProtocolResponse["result"]>;
    };
    get isArrayType(): {
        (type: Type): boolean;
        gen(type: Type): Generator<ProtocolRequest, boolean, ProtocolResponse["result"]>;
    };
    get isTupleType(): {
        (type: Type): boolean;
        gen(type: Type): Generator<ProtocolRequest, boolean, ProtocolResponse["result"]>;
    };
    get isTupleTypeTarget(): {
        (type: Type): boolean;
        gen(type: Type): Generator<ProtocolRequest, boolean, ProtocolResponse["result"]>;
    };
    /**
     * The following symbols are considered read-only:
     * - Properties with a `readonly` modifier
     * - Variables declared with `const`
     * - Get accessors without matching set accessors
     * - Enum members
     * - `Object.defineProperty` assignments with `writable: false` or no setter
     * - Unions and intersections of the above
     */
    get isReadonlySymbol(): {
        (symbol: Symbol): boolean;
        gen(symbol: Symbol): Generator<ProtocolRequest, boolean, ProtocolResponse["result"]>;
    };
    /**
     * Returns `true` if the function-like declaration is the implementation
     * signature of a set of overloads (i.e. it has a body and is not a
     * get/set accessor).
     */
    get isImplementationOfOverload(): {
        (node: Node): boolean;
        gen(node: Node): Generator<ProtocolRequest, boolean, ProtocolResponse["result"]>;
    };
    /**
     * Get the property symbol corresponding to an identifier in a destructuring
     * assignment or `for..of` statement, e.g. `a` in `({ property1: a } = obj)`.
     */
    get getPropertySymbolOfDestructuringAssignment(): {
        (location: Identifier): Symbol | undefined;
        gen(location: Identifier): Generator<ProtocolRequest, Symbol | undefined, ProtocolResponse["result"]>;
    };
    /** Get all ambient modules declared in the program (e.g. `declare module "foo" { ... }`). */
    get getAmbientModules(): {
        (): readonly Symbol[];
        gen(): Generator<ProtocolRequest, readonly Symbol[], ProtocolResponse["result"]>;
    };
    /** Get the return type of a signature. Always returns a type. */
    get getReturnTypeOfSignature(): {
        (signature: Signature): Type;
        gen(signature: Signature): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    /**
     * Get the rest type of a signature. Always returns a type; a signature with
     * no rest parameter yields the `any` type.
     */
    get getRestTypeOfSignature(): {
        (signature: Signature): Type;
        gen(signature: Signature): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    get getTypePredicateOfSignature(): {
        (signature: Signature): TypePredicate | undefined;
        gen(signature: Signature): Generator<ProtocolRequest, TypePredicate | undefined, ProtocolResponse["result"]>;
    };
    /**
     * Get the base types of a class or interface type. A type with no base types
     * yields an empty array.
     */
    get getBaseTypes(): {
        (type: InterfaceType): readonly Type[];
        gen(type: InterfaceType): Generator<ProtocolRequest, readonly Type[], ProtocolResponse["result"]>;
    };
    /** Get the apparent type of a type. Always returns a type. */
    get getApparentType(): {
        (type: Type): Type;
        gen(type: Type): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    /** Get the reduced type of a type. Always returns a type. */
    get getReducedType(): {
        (type: Type): Type;
        gen(type: Type): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    get getPropertiesOfType(): {
        (type: Type): readonly Symbol[];
        gen(type: Type): Generator<ProtocolRequest, readonly Symbol[], ProtocolResponse["result"]>;
    };
    get getIndexInfosOfType(): {
        (type: Type): readonly IndexInfo[];
        gen(type: Type): Generator<ProtocolRequest, readonly IndexInfo[], ProtocolResponse["result"]>;
    };
    get getIndexInfoOfType(): {
        (type: Type, kind: IndexKind): IndexInfo | undefined;
        gen(type: Type, kind: IndexKind): Generator<ProtocolRequest, IndexInfo | undefined, ProtocolResponse["result"]>;
    };
    get getIndexTypeOfType(): {
        (type: Type, kind: IndexKind): Type | undefined;
        gen(type: Type, kind: IndexKind): Generator<ProtocolRequest, Type | undefined, ProtocolResponse["result"]>;
    };
    get getTypeOfPropertyOfType(): {
        (type: Type, propertyName: string): Type | undefined;
        gen(type: Type, propertyName: string): Generator<ProtocolRequest, Type | undefined, ProtocolResponse["result"]>;
    };
    /**
     * Get the constraint of a type parameter (the `T` in `<U extends T>`), or
     * undefined if it has none.
     */
    get getConstraintOfTypeParameter(): {
        (type: TypeParameter): Type | undefined;
        gen(type: TypeParameter): Generator<ProtocolRequest, Type | undefined, ProtocolResponse["result"]>;
    };
    get getDefaultFromTypeParameter(): {
        (type: TypeParameter): Type | undefined;
        gen(type: TypeParameter): Generator<ProtocolRequest, Type | undefined, ProtocolResponse["result"]>;
    };
    get getBaseConstraintOfType(): {
        (type: Type): Type | undefined;
        gen(type: Type): Generator<ProtocolRequest, Type | undefined, ProtocolResponse["result"]>;
    };
    get getPropertyOfType(): {
        (type: Type, name: string): Symbol | undefined;
        gen(type: Type, name: string): Generator<ProtocolRequest, Symbol | undefined, ProtocolResponse["result"]>;
    };
    get getConstantValue(): {
        (node: Node): string | number | undefined;
        gen(node: Node): Generator<ProtocolRequest, string | number | undefined, ProtocolResponse["result"]>;
    };
    /** Get the signature of a function-like declaration. Always returns a signature. */
    get getSignatureFromDeclaration(): {
        (node: Node): Signature;
        gen(node: Node): Generator<ProtocolRequest, Signature, ProtocolResponse["result"]>;
    };
    get getExportSpecifierLocalTargetSymbol(): {
        (node: Node): Symbol | undefined;
        gen(node: Node): Generator<ProtocolRequest, Symbol | undefined, ProtocolResponse["result"]>;
    };
    /**
     * Follow all aliases to get the original symbol. Always returns a symbol; for
     * an unresolved alias the checker yields the unknown symbol (use
     * {@link Checker.isUnknownSymbol} to detect it).
     */
    get getAliasedSymbol(): {
        (symbol: Symbol): Symbol;
        gen(symbol: Symbol): Generator<ProtocolRequest, Symbol, ProtocolResponse["result"]>;
    };
    /**
     * Returns the combined flags of the symbol and its alias targets.
     * If `excludeTypeOnlyMeanings` is true, stops at a type-only alias.
     */
    get getSymbolFlags(): {
        (symbol: Symbol, excludeTypeOnlyMeanings?: boolean): SymbolFlags;
        gen(symbol: Symbol, excludeTypeOnlyMeanings?: boolean): Generator<ProtocolRequest, SymbolFlags, ProtocolResponse["result"]>;
    };
    /**
     * Get the fully qualified name of a symbol, walking up its parent chain
     * (e.g. `"/path/to/module".Namespace.Name`).
     */
    get getFullyQualifiedName(): {
        (symbol: Symbol): string;
        gen(symbol: Symbol): Generator<ProtocolRequest, string, ProtocolResponse["result"]>;
    };
    get getImmediateAliasedSymbol(): {
        (symbol: Symbol): Symbol | undefined;
        gen(symbol: Symbol): Generator<ProtocolRequest, Symbol | undefined, ProtocolResponse["result"]>;
    };
    /**
     * Get the target symbol if instantiated, or the provided symbol otherwise.
     */
    get getTargetSymbol(): {
        (symbol: Symbol): Symbol;
        gen(symbol: Symbol): Generator<ProtocolRequest, Symbol, ProtocolResponse["result"]>;
    };
    get getExportSymbolOfSymbol(): {
        (symbol: Symbol): Symbol;
        gen(symbol: Symbol): Generator<ProtocolRequest, Symbol, ProtocolResponse["result"]>;
    };
    /**
     * Fetch (once, then cache) the handle ids of the per-checker singleton
     * symbols (unknown, undefined, arguments). These ids are stable for the life
     * of the project's checker, so identity checks against them are local after
     * the first call.
     */
    private get getWellKnownSymbols();
    /**
     * Returns `true` if the symbol is the checker's "unknown" symbol (e.g. the
     * result of {@link Checker.getAliasedSymbol} on an unresolved alias).
     */
    get isUnknownSymbol(): {
        (symbol: Symbol): boolean;
        gen(symbol: Symbol): Generator<ProtocolRequest, boolean, ProtocolResponse["result"]>;
    };
    /**
     * Returns `true` if the symbol is the checker's "undefined" symbol.
     */
    get isUndefinedSymbol(): {
        (symbol: Symbol): boolean;
        gen(symbol: Symbol): Generator<ProtocolRequest, boolean, ProtocolResponse["result"]>;
    };
    /**
     * Returns `true` if the symbol is the checker's "arguments" symbol.
     */
    get isArgumentsSymbol(): {
        (symbol: Symbol): boolean;
        gen(symbol: Symbol): Generator<ProtocolRequest, boolean, ProtocolResponse["result"]>;
    };
    /**
     * Fetch (once, then cache) the handle id of the per-checker unknown
     * signature. This id is stable for the life of the project's checker, so
     * identity checks against it are local after the first call.
     */
    private get getWellKnownSignatures();
    /**
     * Returns `true` if the signature is the checker's "unknown" signature (e.g.
     * the result of {@link Checker.getResolvedSignature} on a call that cannot be
     * resolved).
     */
    get isUnknownSignature(): {
        (signature: Signature): boolean;
        gen(signature: Signature): Generator<ProtocolRequest, boolean, ProtocolResponse["result"]>;
    };
    get getExportsOfModule(): {
        (symbol: Symbol): readonly Symbol[];
        gen(symbol: Symbol): Generator<ProtocolRequest, readonly Symbol[], ProtocolResponse["result"]>;
    };
    get getMemberInModuleExports(): {
        (symbol: Symbol, name: string): Symbol | undefined;
        gen(symbol: Symbol, name: string): Generator<ProtocolRequest, Symbol | undefined, ProtocolResponse["result"]>;
    };
    get getJsDocTagsOfSymbol(): {
        (symbol: Symbol): readonly JSDocTagInfo[];
        gen(symbol: Symbol): Generator<ProtocolRequest, readonly JSDocTagInfo[], ProtocolResponse["result"]>;
    };
    get getDocumentationCommentOfSymbol(): {
        (symbol: Symbol): string;
        gen(symbol: Symbol): Generator<ProtocolRequest, string, ProtocolResponse["result"]>;
    };
    get getJsDocTagsOfSignature(): {
        (signature: Signature): readonly JSDocTagInfo[];
        gen(signature: Signature): Generator<ProtocolRequest, readonly JSDocTagInfo[], ProtocolResponse["result"]>;
    };
    get getDocumentationCommentOfSignature(): {
        (signature: Signature): string;
        gen(signature: Signature): Generator<ProtocolRequest, string, ProtocolResponse["result"]>;
    };
    get getLocalsOfNode(): {
        (location: Node): readonly Symbol[];
        gen(location: Node): Generator<ProtocolRequest, readonly Symbol[], ProtocolResponse["result"]>;
    };
    get getExportedSymbolsOfFiles(): {
        (files: readonly DocumentIdentifier[]): readonly (readonly {
            name: string;
            declarations: NodeHandle[];
        }[])[];
        gen(files: readonly DocumentIdentifier[]): Generator<ProtocolRequest, readonly (readonly {
            name: string;
            declarations: NodeHandle[];
        }[])[], ProtocolResponse["result"]>;
    };
    /**
     * Get the type arguments of a type reference (e.g. the `string` in `Array<string>`).
     */
    get getTypeArguments(): {
        (type: TypeReference): readonly Type[];
        gen(type: TypeReference): Generator<ProtocolRequest, readonly Type[], ProtocolResponse["result"]>;
    };
}
export declare class Printer {
    private client;
    private constructor();
    get printNode(): {
        (node: Node, options?: PrintNodeOptions): string;
        gen(node: Node, options?: PrintNodeOptions): Generator<ProtocolRequest, string, ProtocolResponse["result"]>;
    };
    get printFile(): {
        (sourceFile: SourceFile, options?: PrintNodeOptions): string;
        gen(sourceFile: SourceFile, options?: PrintNodeOptions): Generator<ProtocolRequest, string, ProtocolResponse["result"]>;
    };
    createEmitContext(): EmitContext;
}
export declare class NodeHandle<out T extends Node = Node> {
    /**
     * The project where this handle was first materialized, used as the default for {@link resolve}.
     * Node handles are only meaningful within a project's program, so the producing project
     * is remembered so callers don't have to pass it explicitly.
     */
    private readonly canonicalProject;
    /** The owning source file of a file-owned symbol's declaration. */
    private readonly fileOwner;
    readonly index: number;
    readonly kind: SyntaxKind;
    /** Identity of the exact parsed source file, shared across programs that reuse that AST. */
    readonly sourceFileId: string;
    /** Retrieval metadata; never used to substitute a different source-file AST. */
    readonly path: PathKey;
    private constructor();
    /**
     * Resolve this handle to the actual AST node by fetching the source file from a project
     * and looking up the node by index. If no project is passed, the project that produced
     * the handle is used. Declarations of file-owned symbols identify an exact source file and
     * resolve through it, independently of any project. A different AST at the
     * same path is never substituted.
     */
    get resolve(): {
        (project?: Project | undefined): T | undefined;
        gen(project?: Project | undefined): Generator<ProtocolRequest, T | undefined, ProtocolResponse["result"]>;
    };
    private resolveInFile;
    private get fetchOwnerFile();
}
/** A symbol definition paired with all of its reference nodes. */
export interface ReferencedSymbolEntry {
    /** The node handle for the symbol's definition. */
    definition: NodeHandle;
    /** The resolved symbol for the definition, if available. */
    symbol?: Symbol | undefined;
    /** The node handles for each reference to the symbol. */
    references: NodeHandle[];
    /** Per-reference write-access flags aligned with `references`. */
    writeAccess?: readonly boolean[] | undefined;
    /** Classified display parts for the definition. */
    displayParts?: readonly DisplayPart[] | undefined;
}
/** A single usage of a signature, pairing the reference name with its call expression (if any). */
export interface SignatureUsage {
    /** The node handle for the name reference. */
    name: NodeHandle;
    /** The node handle for the call expression, if the reference is invoked. */
    call?: NodeHandle | undefined;
}
export declare class Symbol {
    private readonly storage;
    get id(): number;
    /** The escaped (`__String`) name, used as the key in member/export tables. */
    readonly escapedName: __String;
    /** The display name, including the source spelling of private identifiers. */
    readonly name: string;
    readonly flags: SymbolFlags;
    readonly checkFlags: CheckFlags;
    private readonly declarationHandles;
    private readonly valueDeclarationHandle;
    private declarationsCache;
    private valueDeclarationCache;
    private readonly parent;
    private readonly exportSymbol;
    private membersCache;
    private exportsCache;
    private globalExportsCache;
    private constructor();
    get declarations(): readonly NodeHandle<Declaration>[];
    get valueDeclaration(): NodeHandle<Declaration> | undefined;
    private createDeclarationHandle;
    get getParent(): {
        (): Symbol | undefined;
        gen(): Generator<ProtocolRequest, Symbol | undefined, ProtocolResponse["result"]>;
    };
    /**
     * Get this symbol's members keyed by escaped name. The result is cached on
     * the symbol, so repeated calls do not round-trip to the server.
     */
    get getMembers(): {
        (): ReadonlyMap<__String, Symbol>;
        gen(): Generator<ProtocolRequest, ReadonlyMap<__String, Symbol>, ProtocolResponse["result"]>;
    };
    /**
     * Get this symbol's exports keyed by escaped name. The result is cached on
     * the symbol, so repeated calls do not round-trip to the server.
     */
    get getExports(): {
        (): ReadonlyMap<__String, Symbol>;
        gen(): Generator<ProtocolRequest, ReadonlyMap<__String, Symbol>, ProtocolResponse["result"]>;
    };
    get getGlobalExports(): {
        (): ReadonlyMap<__String, Symbol>;
        gen(): Generator<ProtocolRequest, ReadonlyMap<__String, Symbol>, ProtocolResponse["result"]>;
    };
    private get fetchSymbolTable();
    get getExportSymbol(): {
        (): Symbol;
        gen(): Generator<ProtocolRequest, Symbol, ProtocolResponse["result"]>;
    };
    get getJsDocTags(): {
        (checker: Checker): readonly JSDocTagInfo[];
        gen(checker: Checker): Generator<ProtocolRequest, readonly JSDocTagInfo[], ProtocolResponse["result"]>;
    };
    get getDocumentationComment(): {
        (checker: Checker): string;
        gen(checker: Checker): Generator<ProtocolRequest, string, ProtocolResponse["result"]>;
    };
    private get fetchSymbol();
    private get fetchSymbols();
    private internFileSymbol;
}
export declare function isUnionType(type: Type): type is UnionType;
export declare function isIntersectionType(type: Type): type is IntersectionType;
export declare function isObjectType(type: Type): type is ObjectType;
export declare function isClassOrInterfaceType(type: Type): type is InterfaceType;
export declare function isIntrinsicType(type: Type): type is IntrinsicType;
/**
 * Whether this is the error type — the placeholder the checker produces when a
 * type cannot be determined (e.g. an unresolved reference). It is an intrinsic
 * type named `"error"` (this covers both the singleton error type and the
 * per-alias error types manufactured for unresolved type alias references).
 */
export declare function isErrorType(type: Type): boolean;
export declare function isLiteralType(type: Type): type is LiteralType;
export declare function isStringLiteralType(type: Type): type is StringLiteralType;
export declare function isNumberLiteralType(type: Type): type is NumberLiteralType;
export declare function isBigIntLiteralType(type: Type): type is BigIntLiteralType;
export declare function isBooleanLiteralType(type: Type): type is BooleanLiteralType;
export declare function isUniqueESSymbolType(type: Type): type is UniqueESSymbolType;
export declare function isTypeReference(type: Type): type is TypeReference;
export declare function isTupleType(type: Type): type is TupleTypeReference;
export declare function isTupleTypeTarget(type: Type): type is TupleType;
export declare function isIndexType(type: Type): type is IndexType;
export declare function isIndexedAccessType(type: Type): type is IndexedAccessType;
export declare function isConditionalType(type: Type): type is ConditionalType;
export declare function isSubstitutionType(type: Type): type is SubstitutionType;
export declare function isTemplateLiteralType(type: Type): type is TemplateLiteralType;
export declare function isStringMappingType(type: Type): type is StringMappingType;
export declare function isTypeParameter(type: Type): type is TypeParameter;
export declare class Signature {
    private flags;
    private objectRegistry;
    readonly id: number;
    private readonly project;
    private readonly declarationHandle;
    private declarationCache;
    readonly typeParameters?: readonly number[] | undefined;
    readonly parameters: readonly CompactSymbolReference[];
    readonly thisParameter?: CompactSymbolReference | undefined;
    readonly target?: number | undefined;
    private returnType;
    private typeArguments;
    private constructor();
    get declaration(): NodeHandle<Declaration> | undefined;
    get getTypeParameters(): {
        (): readonly TypeParameter[];
        gen(): Generator<ProtocolRequest, readonly TypeParameter[], ProtocolResponse["result"]>;
    };
    /** Get inferred or explicit type arguments; empty when this signature has no instantiation. */
    get getTypeArguments(): {
        (): readonly Type[];
        gen(): Generator<ProtocolRequest, readonly Type[], ProtocolResponse["result"]>;
    };
    get getParameters(): {
        (): readonly Symbol[];
        gen(): Generator<ProtocolRequest, readonly Symbol[], ProtocolResponse["result"]>;
    };
    get getThisParameter(): {
        (): Symbol | undefined;
        gen(): Generator<ProtocolRequest, Symbol | undefined, ProtocolResponse["result"]>;
    };
    get getTarget(): {
        (): Signature | undefined;
        gen(): Generator<ProtocolRequest, Signature | undefined, ProtocolResponse["result"]>;
    };
    get getReturnType(): {
        (): Type;
        gen(): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    get getTypeParameterAtPosition(): {
        (pos: number): Type;
        gen(pos: number): Generator<ProtocolRequest, Type, ProtocolResponse["result"]>;
    };
    get hasRestParameter(): boolean;
    get isConstruct(): boolean;
    get isAbstract(): boolean;
    get getJsDocTags(): {
        (checker: Checker): readonly JSDocTagInfo[];
        gen(checker: Checker): Generator<ProtocolRequest, readonly JSDocTagInfo[], ProtocolResponse["result"]>;
    };
    get getDocumentationComment(): {
        (checker: Checker): string;
        gen(checker: Checker): Generator<ProtocolRequest, string, ProtocolResponse["result"]>;
    };
}
