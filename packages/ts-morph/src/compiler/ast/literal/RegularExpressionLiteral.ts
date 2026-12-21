import { errors, ts } from "@ts-morph/common";
import { replaceNodeText } from "../../../manipulation";
import { LiteralExpression } from "../expression";

const SLASH_CHAR_CODE = 47;

export const RegularExpressionLiteralBase = LiteralExpression;
export class RegularExpressionLiteral extends RegularExpressionLiteralBase<ts.RegularExpressionLiteral> {
  /**
   * Gets the literal value.
   */
  getLiteralValue(): RegExp {
    const text = this.compilerNode.text;
    const lastSlashIndex = text.lastIndexOf("/");
    if (lastSlashIndex <= 0 || text.charCodeAt(0) !== SLASH_CHAR_CODE)
      throw new errors.InvalidOperationError(`Invalid regular expression literal text: ${text}`);
    return new RegExp(text.substring(1, lastSlashIndex), text.substring(lastSlashIndex + 1));
  }

  /**
   * Sets the literal value according to a pattern and some flags.
   * @param pattern - Pattern.
   * @param flags - Flags.
   */
  setLiteralValue(pattern: string, flags?: string): this;
  /**
   * Sets the literal value according to a regular expression object.
   * @param regExp - Regular expression.
   */
  setLiteralValue(regExp: RegExp): this;
  setLiteralValue(regExpOrPattern: RegExp | string, flags?: string) {
    let pattern: string;
    if (typeof regExpOrPattern === "string")
      pattern = regExpOrPattern;
    else {
      pattern = regExpOrPattern.source;
      flags = regExpOrPattern.flags;
    }

    replaceNodeText({
      sourceFile: this._sourceFile,
      start: this.getStart(),
      replacingLength: this.getWidth(),
      newText: `/${pattern}/${flags || ""}`,
    });

    return this;
  }
}
