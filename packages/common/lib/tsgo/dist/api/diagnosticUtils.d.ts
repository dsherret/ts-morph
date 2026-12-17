import type { Diagnostic } from "./proto";
/**
 * Returns a sorted copy, removing diagnostics with identical file names, ranges,
 * codes, categories, sources, text, message chains, and related information.
 * File names and localized text are compared case-sensitively. More elaborated
 * message chains and related information sort first; distinct details are retained.
 */
export declare function sortAndDeduplicateDiagnostics<T extends Diagnostic>(diagnostics: readonly T[]): T[];
