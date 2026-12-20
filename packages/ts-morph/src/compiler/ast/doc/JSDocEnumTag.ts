import { ts } from "@ts-morph/common";
import { JSDocTypeExpressionableTag } from "./base";
import { JSDocTag } from "./JSDocTag";

export const JSDocEnumTagBase = JSDocTypeExpressionableTag(JSDocTag);
/**
 * JS doc enum tag node.
 */
export class JSDocEnumTag extends JSDocEnumTagBase<ts.JSDocEnumTag> {
}
