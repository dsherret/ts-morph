import { ts } from "@ts-morph/common";
import { JSDocTypeExpressionableTag } from "./base";
import { JSDocTag } from "./JSDocTag";

export const JSDocTypeTagBase = JSDocTypeExpressionableTag(JSDocTag);
/**
 * JS doc type tag node.
 */
export class JSDocTypeTag extends JSDocTypeTagBase<ts.JSDocTypeTag> {
}
