import { ts } from "@ts-morph/common";

/**
 * Format settings accepted by ts-morph's formatting operations.
 */
export interface FormatCodeSettings extends ts.FormatCodeSettings {
  /** Whether to ensure the file ends with a newline. Applied after formatting. */
  ensureNewLineAtEndOfFile?: boolean;
}
