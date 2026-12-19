import { ModifierFlags } from "../../enums/modifierFlags";
import { NodeFlags } from "../../enums/nodeFlags";
import { SyntaxKind } from "../../enums/syntaxKind";
import type { __String, Declaration, DeclarationName, Expression, HasExpression, HasInitializer, JSDocSignature, ObjectAssignmentInitializer, SignatureDeclaration, SourceFile } from "./ast";
import type { Node } from "./ast";
export declare function formatSyntaxKind(kind: SyntaxKind): string;
/**
 * Records `original` as the node that `node` was created from. Update and clone
 * functions set this automatically.
 */
export declare function setOriginalNode<T extends Node>(node: T, original: Node | undefined): T;
/**
 * Follows the chain of nodes recorded by {@link setOriginalNode} and returns the
 * node at its root, or `node` itself if it has no original.
 */
export declare function getOriginalNode(node: Node): Node;
/**
 * Remove one extra leading underscore from an identifier name, recovering the
 * display form from its escaped {@link __String} key.
 */
export declare function unescapeLeadingUnderscores(identifier: __String): string;
/** Gets a symbol's display name from its escaped symbol-table key. */
export declare function symbolName(symbol: {
    readonly escapedName: __String;
}): string;
/**
 * Add an extra leading underscore to a display name that already begins with
 * `__`, producing its escaped {@link __String} key.
 */
export declare function escapeLeadingUnderscores(identifier: string): __String;
/**
 * Gets the module specifier represented by an ambient module symbol's escaped
 * name, or `undefined` when the name does not identify an ambient module.
 */
export declare function tryGetAmbientModuleNameFromSymbolName(name: __String): string | undefined;
export declare function tryCast<TOut extends TIn, TIn = any>(value: TIn | undefined, test: (value: TIn) => value is TOut): TOut | undefined;
export declare function cast<TOut extends TIn, TIn = any>(value: TIn | undefined, test: (value: TIn) => value is TOut): TOut;
export declare function hasExpression(node: Node): node is HasExpression;
export declare function hasInitializer(node: Node): node is HasInitializer;
export declare function hasObjectAssignmentInitializer(node: Node): node is ObjectAssignmentInitializer;
export declare function isExternalModule(file: SourceFile): file is SourceFile & Declaration;
/** Reports whether the final parameter is a rest parameter, including JSDoc variadic types. */
export declare function hasRestParameter(node: SignatureDeclaration | JSDocSignature): boolean;
export declare function isExternalModuleNameRelative(moduleName: string): boolean;
export declare function getCombinedModifierFlags(node: Declaration): ModifierFlags;
/** Includes flags carried by a binding's root declaration, declaration list, and statement. */
export declare function getCombinedNodeFlags(node: Node): NodeFlags;
export declare function getNameOfDeclaration(declaration: Declaration | Expression | undefined): DeclarationName | undefined;
export declare function cloneSourceFileData(sourceFile: SourceFile): Record<string, unknown>;
