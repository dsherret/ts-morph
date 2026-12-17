import { ts } from "@ts-morph/common";
import { CodeAction } from "./CodeAction";

/**
 * Represents a code fix action.
 */
export class CodeFixAction extends CodeAction<ts.CodeFixAction> {
  /**
   * If present, one may call `getCombinedCodeFix` with this fix id.
   * Omitted when the code fix cannot be applied as a fix-all.
   */
  getFixId() {
    return this.compilerObject.fixId;
  }

  /**
   * Gets the description of the code fix when fixing everything.
   */
  getFixAllDescription() {
    return this.compilerObject.fixAllDescription;
  }
}
