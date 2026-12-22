import { errors } from "@ts-morph/common";
export {
  type CompiledWasmModule,
  type CompilerOptions,
  CompilerOptionsContainer,
  DiagnosticCategory,
  type EditorSettings,
  ElementFlags,
  EmitHint,
  type FileSystemHost,
  type ImportPhaseModifierSyntaxKind,
  IndexKind,
  initializeWasm,
  type InitializeWasmOptions,
  InMemoryFileSystemHost,
  LanguageVariant,
  ModuleKind,
  type ModuleResolutionAnswer,
  ModuleResolutionKind,
  type ModuleResolutionRequest,
  NewLineKind,
  NodeFlags,
  ObjectFlags,
  type ResolutionHost,
  type ResolutionHostFactory,
  ResolutionHosts,
  type ResolutionMode,
  type RuntimeDirEntry,
  ScriptKind,
  ScriptTarget,
  SettingsContainer,
  type StandardizedFilePath,
  SymbolFlags,
  SyntaxKind,
  ts,
  TypeFlags,
  TypeFormatFlags,
  TypePredicateKind,
} from "@ts-morph/common";
export * from "./codeBlockWriter";
export * from "./compiler";
const {
  InvalidOperationError,
  FileNotFoundError,
  ArgumentError,
  ArgumentNullOrWhitespaceError,
  ArgumentOutOfRangeError,
  ArgumentTypeError,
  BaseError,
  DirectoryNotFoundError,
  NotImplementedError,
  NotSupportedError,
  PathNotFoundError,
} = errors;
type ArgumentError = errors.ArgumentError;
type ArgumentNullOrWhitespaceError = errors.ArgumentNullOrWhitespaceError;
type ArgumentOutOfRangeError = errors.ArgumentOutOfRangeError;
type ArgumentTypeError = errors.ArgumentTypeError;
type BaseError = errors.BaseError;
type DirectoryNotFoundError = errors.DirectoryNotFoundError;
type FileNotFoundError = errors.FileNotFoundError;
type InvalidOperationError = errors.InvalidOperationError;
type NotImplementedError = errors.NotImplementedError;
type NotSupportedError = errors.NotSupportedError;
type PathNotFoundError = errors.PathNotFoundError;
export {
  ArgumentError,
  ArgumentNullOrWhitespaceError,
  ArgumentOutOfRangeError,
  ArgumentTypeError,
  BaseError,
  DirectoryNotFoundError,
  FileNotFoundError,
  InvalidOperationError,
  NotImplementedError,
  NotSupportedError,
  PathNotFoundError,
};
export { Directory, type DirectoryAddOptions, type DirectoryCopyOptions, DirectoryEmitResult, type DirectoryMoveOptions } from "./fileSystem";
export { ManipulationError } from "./manipulation";
export * from "./options";
export { Project, type ProjectOptions, type ProjectResolveModuleSpecifierOptions, type SourceFileCreateEntry, type SourceFileCreateOptions } from "./Project";
export * from "./structures";
export { type Constructor, type InstanceOf as Instance, type WriterFunction } from "./types";
export { createWrappedNode, type CreateWrappedNodeOptions } from "./utils/compiler/createWrappedNode";
export { printNode, type PrintNodeOptions } from "./utils/compiler/printNode";
export { type SourceFileReferencingNodes } from "./utils/references/SourceFileReferenceContainer";
export {
  type CompilerOptionsFromTsConfigOptions,
  type CompilerOptionsFromTsConfigResult,
  getCompilerOptionsFromTsConfig,
} from "./utils/tsconfig/getCompilerOptionsFromTsConfig";
import { Writers } from "./structurePrinters/Writers";
export { Writers };
export { printStructure, type PrintStructureOptions } from "./structurePrinters/printStructure";
export type { WriterFunctionOrValue } from "./structurePrinters/Writers";
