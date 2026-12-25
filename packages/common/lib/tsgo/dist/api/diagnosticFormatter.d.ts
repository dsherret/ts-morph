import type { DiagnosticResponse as Diagnostic } from "./proto.generated";
export interface FormatDiagnosticsHost {
    getCurrentDirectory(): string;
    getCanonicalFileName(fileName: string): string;
    getNewLine(): string;
}
/** Flattens a diagnostic and its message chain, indenting each nested message by two spaces. */
export declare function flattenDiagnosticMessage(diagnostic: Diagnostic, newLine: string, indentLevel?: number): string;
export declare function formatDiagnostics(diagnostics: readonly Diagnostic[], host: FormatDiagnosticsHost): string;
export declare function formatDiagnosticsWithColorAndContext(diagnostics: readonly Diagnostic[], host: FormatDiagnosticsHost): string;
