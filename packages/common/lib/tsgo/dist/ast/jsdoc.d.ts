import type { JSDoc, JSDocComment, JSDocParameterTag, JSDocTag, JSDocTemplateTag, ParameterDeclaration, TypeParameterDeclaration } from "./ast.generated";
import { type Node, type NodeArray, SyntaxKind } from "./ast";
/** Get all JSDoc tags related to a node, including those on parent nodes. */
export declare function getJSDocTags(node: Node): readonly JSDocTag[];
/** Gets all JSDoc tags that match a specified predicate */
export declare function getAllJSDocTags<T extends JSDocTag>(node: Node, predicate: (tag: JSDocTag) => tag is T): readonly T[];
/** Gets all JSDoc tags of a specified kind */
export declare function getAllJSDocTagsOfKind(node: Node, kind: SyntaxKind): readonly JSDocTag[];
/** Gets the text of a jsdoc comment, flattening links to their text. */
export declare function getTextOfJSDocComment(comment?: string | NodeArray<JSDocComment>): string | undefined;
/** Gets the JSDoc parameter tags that match a parameter declaration. */
export declare function getJSDocParameterTags(param: ParameterDeclaration): readonly JSDocParameterTag[];
/** Gets the JSDoc template tags that declare a type parameter's name. */
export declare function getJSDocTypeParameterTags(typeParam: TypeParameterDeclaration): readonly JSDocTemplateTag[];
export declare function getJSDocCommentsAndTags(hostNode: Node): (JSDoc | JSDocTag)[];
