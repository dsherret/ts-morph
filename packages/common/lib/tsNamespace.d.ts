/**
 * The `ts`-shaped surface, backed by tsgo.
 *
 * ts-morph reaches the compiler through a single namespace (see
 * `src/typescript/public.ts`). Note that the enums are not value-compatible
 * with the `typescript` package: `SyntaxKind.ClassDeclaration` has a different
 * number here, so nodes and enum members must come from the same backend.
 */
export { CheckFlags } from "./tsgo/enums/checkFlags";
export { CompletionItemKind } from "./tsgo/enums/completionItemKind";
export { DiagnosticCategory } from "./tsgo/enums/diagnosticCategory";
export { ElementFlags } from "./tsgo/enums/elementFlags";
import { EmitFlags as TsgoEmitFlags } from "./tsgo/enums/emitFlags";
export { EmitOnly } from "./tsgo/enums/emitOnly";
export { IndexKind } from "./tsgo/enums/indexKind";
export { InternalSymbolName } from "./tsgo/enums/internalSymbolName";
export { JsxEmit } from "./tsgo/enums/jsxEmit";
export { LanguageVariant } from "./tsgo/enums/languageVariant";
export { ModifierFlags } from "./tsgo/enums/modifierFlags";
export { ModuleDetectionKind } from "./tsgo/enums/moduleDetectionKind";
import { ModuleKind } from "./tsgo/enums/moduleKind";
export { ModuleKind };
export { ModuleResolutionKind } from "./tsgo/enums/moduleResolutionKind";
export { NodeBuilderFlags } from "./tsgo/enums/nodeBuilderFlags";
export { NodeFlags } from "./tsgo/enums/nodeFlags";
export { ObjectFlags } from "./tsgo/enums/objectFlags";
export { OuterExpressionKinds } from "./tsgo/enums/outerExpressionKinds";
export { ScriptKind } from "./tsgo/enums/scriptKind";
export { ScriptTarget } from "./tsgo/enums/scriptTarget";
export { SignatureKind } from "./tsgo/enums/signatureKind";
export { SymbolFlags } from "./tsgo/enums/symbolFlags";
export { SymbolFormatFlags } from "./tsgo/enums/symbolFormatFlags";
export { SyntaxKind } from "./tsgo/enums/syntaxKind";
export { TokenFlags } from "./tsgo/enums/tokenFlags";
export { TypeFlags } from "./tsgo/enums/typeFlags";
export { TypeFormatFlags } from "./tsgo/enums/typeFormatFlags";
export { TypePredicateKind } from "./tsgo/enums/typePredicateKind";
import { NewLineKind as TsgoNewLineKind } from "./tsgo/enums/newLineKind";
/**
 * Which characters end a line.
 *
 * Includes `CarriageReturnLineFeed` and `LineFeed` aliases alongside tsgo's
 * `CRLF`, `LF`, and `None` members.
 */
export declare const NewLineKind: typeof TsgoNewLineKind & {
    readonly CarriageReturnLineFeed: TsgoNewLineKind.CRLF;
    readonly LineFeed: TsgoNewLineKind.LF;
};
export type NewLineKind = TsgoNewLineKind;
/**
 * Emit flags attached to nodes during transformation and printing.
 *
 * Includes `NoSubstitution` and `NoEmitNotifications` for transformation hooks
 * alongside tsgo's printer emit flags.
 */
export declare const EmitFlags: typeof TsgoEmitFlags & {
    readonly NoSubstitution: 33554432;
    readonly NoEmitNotifications: 67108864;
};
export type EmitFlags = TsgoEmitFlags | 33554432 | 67108864;
export type * from "./tsgo/dist/ast/ast";
export * from "./tsgo/dist/ast/is";
export { createScanner, getLeadingCommentRanges, getShebang, getTrailingCommentRanges, isIdentifierPart, isIdentifierStart, isIdentifierText, skipTrivia, tokenToString, } from "./tsgo/dist/ast/scanner";
export { escapeLeadingUnderscores, formatSyntaxKind, getNameOfDeclaration, getOriginalNode, isExternalModule, setOriginalNode, unescapeLeadingUnderscores, } from "./tsgo/dist/ast/utils";
import type { EmitContext, SynthesizedComment } from "./tsgo/dist/api/sync/api";
import type { EndOfFile as TsgoEndOfFile, FunctionDeclaration as TsgoFunctionDeclaration, Identifier as TsgoIdentifier, ModifierSyntaxKind as TsgoModifierSyntaxKind, ModifierToken as TsgoModifierToken, Node, NotEmittedStatement as TsgoNotEmittedStatement, ReadonlyTextRange as TsgoReadonlyTextRange, Statement as TsgoStatement } from "./tsgo/dist/ast/ast";
import type { CommentKind } from "./tsgo/dist/ast/scanner";
import { visitNode, visitNodes } from "./tsgo/dist/ast/visitor";
import { SyntaxKind as TsgoSyntaxKind } from "./tsgo/enums/syntaxKind";
export type { EmitContext, SynthesizedComment };
/** Returns the active or shared emit context when synthetic comments or emit flags have been set. */
export declare function getDefaultEmitContext(): EmitContext | undefined;
/** Returns how many emit annotations have been recorded in the active scoped emit context. */
export declare function getActiveEmitAnnotationCount(): number;
/** Runs `action` inside an isolated emit context so temporary annotations do not leak on exit or throw. */
export declare function runWithEmitContext<T>(action: (emitContext: EmitContext) => T): T;
export declare function addSyntheticLeadingComment<T extends Node>(node: T, kind: CommentKind, text: string, hasTrailingNewLine?: boolean, hasLeadingNewLine?: boolean): T;
export declare function addSyntheticTrailingComment<T extends Node>(node: T, kind: CommentKind, text: string, hasTrailingNewLine?: boolean, hasLeadingNewLine?: boolean): T;
export declare function getSyntheticLeadingComments(node: Node): readonly SynthesizedComment[] | undefined;
export declare function getSyntheticTrailingComments(node: Node): readonly SynthesizedComment[] | undefined;
export declare function setSyntheticLeadingComments<T extends Node>(node: T, comments: SynthesizedComment[] | undefined): T;
export declare function setSyntheticTrailingComments<T extends Node>(node: T, comments: SynthesizedComment[] | undefined): T;
export declare function setEmitFlags<T extends Node>(node: T, emitFlags: EmitFlags): T;
export declare function getEmitFlags(node: Node): EmitFlags;
export declare function setTextRange<T extends TsgoReadonlyTextRange>(range: T, location: TsgoReadonlyTextRange | undefined): T;
export { visitNode, visitNodes };
export type VisitResult<T extends Node | undefined> = T | readonly T[];
export type Visitor<TIn extends Node = Node, TOut extends Node | undefined = Node | undefined> = (node: TIn) => VisitResult<TOut>;
export type Transformer<T extends Node> = (node: T) => T;
export type TransformerFactory<T extends Node> = (context: TransformationContext) => Transformer<T>;
export interface CustomTransformer {
    transformSourceFile(node: TsgoSourceFile): TsgoSourceFile;
    transformBundle?(node: never): never;
}
export type CustomTransformerFactory = (context: TransformationContext) => CustomTransformer;
export interface CustomTransformers {
    before?: (TransformerFactory<TsgoSourceFile> | CustomTransformerFactory)[];
    after?: (TransformerFactory<TsgoSourceFile> | CustomTransformerFactory)[];
    afterDeclarations?: (TransformerFactory<TsgoSourceFile> | CustomTransformerFactory)[];
}
export interface TransformationContext {
    readonly factory: NodeFactory;
    getCompilerOptions(): CompilerOptions;
    startLexicalEnvironment(): void;
    suspendLexicalEnvironment(): void;
    resumeLexicalEnvironment(): void;
    endLexicalEnvironment(): TsgoStatement[] | undefined;
    hoistFunctionDeclaration(node: TsgoFunctionDeclaration): void;
    hoistVariableDeclaration(node: TsgoIdentifier): void;
    enableSubstitution(kind: TsgoSyntaxKind): void;
    isSubstitutionEnabled(node: Node): boolean;
    onSubstituteNode: (hint: EmitHint, node: Node) => Node;
    enableEmitNotification(kind: TsgoSyntaxKind): void;
    isEmitNotificationEnabled(node: Node): boolean;
    onEmitNode: (hint: EmitHint, node: Node, emitCallback: (hint: EmitHint, node: Node) => void) => void;
}
export declare function visitEachChild<T extends Node>(node: T, visitor: Visitor, context?: TransformationContext): T;
export declare function visitEachChild<T extends Node>(node: T | undefined, visitor: Visitor, context?: TransformationContext): T | undefined;
/** Creates a TransformationContext for running AST transformers. */
export declare function createTransformationContext(compilerOptions: CompilerOptions): TransformationContext;
/**
 * The node factory, adapted so bare strings are accepted where identifier names
 * are expected, literal token flags default to none, and `updateX` preserves the
 * original node's range and parent for source-comment printing.
 */
import * as generatedFactory from "./tsgo/dist/ast/factory.generated";
import { TokenFlags as TsgoTokenFlags } from "./tsgo/enums/tokenFlags";
type GeneratedFactory = typeof generatedFactory;
type AcceptsNames<T> = T extends (...args: infer TArgs) => infer TReturn ? (...args: NameArgs<TArgs>) => TReturn : T;
type NameArgs<TArgs extends readonly unknown[]> = {
    [K in keyof TArgs]: [TsgoIdentifier] extends [TArgs[K]] ? TArgs[K] | string : TArgs[K];
};
interface OptionalTokenFlags {
    createStringLiteral(text: string, tokenFlags?: TsgoTokenFlags): ReturnType<GeneratedFactory["createStringLiteral"]>;
    createNumericLiteral(text: string, tokenFlags?: TsgoTokenFlags): ReturnType<GeneratedFactory["createNumericLiteral"]>;
    createBigIntLiteral(text: string, tokenFlags?: TsgoTokenFlags): ReturnType<GeneratedFactory["createBigIntLiteral"]>;
    createRegularExpressionLiteral(text: string, tokenFlags?: TsgoTokenFlags): ReturnType<GeneratedFactory["createRegularExpressionLiteral"]>;
}
interface ExtraFactoryMethods {
    createModifier<TKind extends TsgoModifierSyntaxKind>(kind: TKind): TsgoModifierToken<TKind>;
    createUniqueName(text: string): TsgoIdentifier;
    createNotEmittedStatement(original?: Node): TsgoNotEmittedStatement;
    updateSourceFile(node: TsgoSourceFile, statements: readonly TsgoStatement[], endOfFileToken?: TsgoEndOfFile): TsgoSourceFile;
}
type TextTaking = Extract<"createIdentifier" | "createPrivateIdentifier" | "createStringLiteral" | "createNumericLiteral" | "createBigIntLiteral" | "createRegularExpressionLiteral" | "createNoSubstitutionTemplateLiteral" | "createTemplateHead" | "createTemplateMiddle" | "createTemplateTail" | "createJsxText" | "createJSDocText" | "createJSDocLink" | "createJSDocLinkPlain" | "createJSDocLinkCode" | "createSourceFile", keyof GeneratedFactory>;
export type NodeFactory = {
    [K in Exclude<keyof GeneratedFactory, TextTaking | keyof OptionalTokenFlags | keyof ExtraFactoryMethods>]: K extends `create${string}` | `update${string}` ? AcceptsNames<GeneratedFactory[K]> : GeneratedFactory[K];
} & {
    [K in Exclude<TextTaking, keyof OptionalTokenFlags>]: GeneratedFactory[K];
} & OptionalTokenFlags & ExtraFactoryMethods;
/** The factory a transform hands to its visitor. */
export declare const factory: NodeFactory;
import type { CompilerOptions as TsgoCompilerOptions } from "./tsgo/dist/api/compilerOptions.generated";
import type { BuildOptions, ProjectReference as TsgoProjectReference, TypeAcquisition } from "./tsgo/dist/api/proto";
import type { RootedDirectoryPath, RootedFilePath, RootedPath } from "./tsgo/dist/ast/index";
/** A project reference entry from a tsconfig.json `references` array. */
export type ProjectReference = Omit<TsgoProjectReference, "path"> & {
    path: string;
};
/** A resolved tsconfig.json project reference. */
export interface ResolvedProjectReference {
    sourceFile: TsgoSourceFile;
    commandLine: ParsedCommandLine;
    references?: readonly (ResolvedProjectReference | undefined)[];
}
/** The parsed result of a tsconfig.json file. */
export interface ParsedCommandLine {
    options: CompilerOptions;
    buildOptions?: BuildOptions;
    fileNames: string[];
    projectReferences?: readonly ProjectReference[];
    typeAcquisition?: TypeAcquisition;
    compileOnSave?: boolean;
    raw?: unknown;
    errors: TsgoDiagnostic[];
}
export type { BuildOptions, TypeAcquisition };
type UnbrandPath<T> = T extends RootedPath | RootedFilePath | RootedDirectoryPath ? string : T extends (infer U)[] ? UnbrandPath<U>[] : T;
type UnbrandedCompilerOptions = {
    [K in keyof TsgoCompilerOptions]: UnbrandPath<TsgoCompilerOptions[K]>;
};
/**
 * Compiler options accepted by ts-morph and reported by tsgo.
 *
 * Path fields are plain strings so callers can supply unbranded paths like
 * `{ outDir: "dist" }` without casting.
 */
export interface CompilerOptions extends UnbrandedCompilerOptions {
    pathsBasePath?: string;
}
/**
 * How a node is printed. Kept for API compatibility; tsgo's printer prints
 * nodes directly without an emit hint.
 */
export declare const EmitHint: {
    readonly SourceFile: 0;
    readonly Expression: 1;
    readonly IdentifierName: 2;
    readonly MappedTypeParameter: 3;
    readonly Unspecified: 4;
    readonly EmbeddedStatement: 5;
    readonly JsxAttributeValue: 6;
    readonly ImportTypeNodeAttributes: 7;
};
export type EmitHint = typeof EmitHint[keyof typeof EmitHint];
/** How the formatter indents a new line. */
export declare const IndentStyle: {
    readonly None: 0;
    readonly Block: 1;
    readonly Smart: 2;
};
export type IndentStyle = typeof IndentStyle[keyof typeof IndentStyle];
/** Editor settings accepted by the formatter. */
export interface EditorSettings {
    baseIndentSize?: number;
    tabSize?: number;
    indentSize?: number;
    convertTabsToSpaces?: boolean;
    indentStyle?: IndentStyle;
    newLineCharacter?: string;
    trimTrailingWhitespace?: boolean;
}
/**
 * Visits each stored child of a node, mirroring the free `ts.forEachChild`.
 * Tokens and syntax lists are not stored in the tree; use `getChildren` for those.
 */
export declare function forEachChild<T>(node: Node, cbNode: (node: Node) => T | undefined): T | undefined;
/** Gets the text of a JS doc comment, flattening links to their text. */
export { getTextOfJSDocComment } from "./tsgo/dist/ast/jsdoc";
/** tsgo names this after the declaration union it narrows to. */
export { isClassLikeDeclaration as isClassLike } from "./tsgo/dist/ast/is";
import type { Decorator as TsgoDecorator, ExclamationToken as ExclamationTokenType, ModifiersBase, QuestionToken as QuestionTokenType } from "./tsgo/dist/ast/ast.generated";
import { ModifierFlags as ModifierFlagsValue } from "./tsgo/enums/modifierFlags";
/** Whether the node can carry decorators — i.e. has a modifier list. */
export declare function canHaveDecorators(node: Node): node is ModifiersBase;
/** The node's decorators, stored interleaved with its modifiers. */
export declare function getDecorators(node: Node): readonly TsgoDecorator[] | undefined;
/** Whether the node is a JS doc comment or a part of one. */
export declare function isJSDocCommentContainingNode(node: Node): boolean;
/**
 * The node's modifier flags, including those a variable declaration inherits
 * from the statement that declares it.
 */
export declare function getCombinedModifierFlags(node: Node): ModifierFlagsValue;
/** The node's question token, from either `questionToken` or `postfixToken`. */
export declare function getQuestionToken(node: Node): QuestionTokenType | undefined;
/** The node's exclamation token, from either `exclamationToken` or `postfixToken`. */
export declare function getExclamationToken(node: Node): ExclamationTokenType | undefined;
import type { PrintNodeOptions } from "./tsgo/dist/api/sync/api";
import type { SourceFile as TsgoSourceFile } from "./tsgo/dist/ast/index";
import type { ScriptKind as ScriptKindValue } from "./tsgo/enums/scriptKind";
/**
 * Parses text into a source file outside any project of the caller's.
 *
 * `languageVersion` and `setParentNodes` are accepted for call-site
 * compatibility; tsgo parses at the latest target and always links parents.
 */
export declare function createSourceFile(fileName: string, sourceText: string, _languageVersion?: unknown, _setParentNodes?: boolean, scriptKind?: ScriptKindValue): TsgoSourceFile;
export type { PrintNodeOptions };
/**
 * Prints a node with the compiler's printer outside any project of the caller's.
 */
export declare function printNode(node: Node, options?: PrintNodeOptions): string;
/**
 * The compiler's version string, read directly from the Go compiler session.
 */
export declare function getVersion(): string;
export { flattenDiagnosticMessage, formatDiagnostics, type FormatDiagnosticsHost, formatDiagnosticsWithColorAndContext, } from "./tsgo/dist/api/sync/api";
export type { Diagnostic, IndexInfo } from "./tsgo/dist/api/sync/types";
import type { Diagnostic as TsgoDiagnostic } from "./tsgo/dist/api/sync/types";
/** A diagnostic that belongs to a file. */
export type DiagnosticWithLocation = TsgoDiagnostic & {
    readonly fileName: string;
};
/** A dictionary mapping string keys to values of type `T`. */
export interface MapLike<T> {
    [index: string]: T;
}
/** The file system questions module resolution asks. */
export interface ModuleResolutionHost {
    fileExists(fileName: string): boolean;
    readFile(fileName: string, encoding?: string): string | undefined;
    trace?(s: string): void;
    directoryExists?(directoryName: string): boolean;
    realpath?(path: string): string;
    getCurrentDirectory?(): string;
    getDirectories?(path: string): string[];
    useCaseSensitiveFileNames?(): boolean;
}
import type { ResolvedModule as TsgoResolvedModule, ResolveModuleNameResult as TsgoResolveModuleNameResult } from "./tsgo/dist/api/proto";
import type { Program as TsgoProgram } from "./tsgo/dist/api/sync/api";
export type ResolutionMode = ModuleKind.ESNext | ModuleKind.CommonJS | undefined;
export type ResolvedModule = TsgoResolvedModule;
export type ResolveModuleNameResult = TsgoResolveModuleNameResult;
export interface PackageJsonInfoCache {
    clear(): void;
}
export interface ModuleResolutionCache {
    clear(): void;
    getPackageJsonInfoCache(): PackageJsonInfoCache | undefined;
    /** @internal */
    readonly _useCaseSensitiveFileNames: boolean;
    /** @internal */
    readonly _getCanonicalFileName: (fileName: string) => string;
    /** @internal */
    readonly _entries: Map<string, TsgoResolvedModule | undefined>;
}
/** Creates a cache for {@link resolveModuleName}. */
export declare function createModuleResolutionCache(_currentDirectory: string, getCanonicalFileName: (fileName: string) => string, _options?: CompilerOptions): ModuleResolutionCache;
/** Resolves a module specifier using the compiler's module resolver. */
export declare function resolveModuleName(moduleName: string, containingFile: string, compilerOptions: CompilerOptions, host: ModuleResolutionHost, cache?: ModuleResolutionCache, _redirectedReference?: unknown, resolutionMode?: ResolutionMode): TsgoResolveModuleNameResult;
/** Cooperative cancellation token checked before compiler operations. */
export interface CancellationToken {
    isCancellationRequested(): boolean;
    throwIfCancellationRequested(): void;
}
/** Error thrown when a compiler operation is cancelled via a {@link CancellationToken}. */
export declare class OperationCanceledException extends Error {
    constructor();
}
/**
 * Every diagnostic the compiler reports before an emit, optionally for one file.
 */
export declare function getPreEmitDiagnostics(program: TsgoProgram, sourceFile?: {
    readonly fileName: string;
}, cancellationToken?: CancellationToken): TsgoDiagnostic[];
/**
 * The diagnostics that belong to the program rather than to any of its files,
 * excluding options diagnostics already returned by `getProgramDiagnostics`.
 */
export declare function getCheckerGlobalDiagnostics(program: TsgoProgram): TsgoDiagnostic[];
export type { FreshableType, LanguageService, NodeHandle, Program, ReferencedSymbolEntry as CompilerReferencedSymbolEntry, Signature, Symbol, } from "./tsgo/dist/api/sync/api";
/** tsgo names the type checker `Checker`. */
export type { Checker as TypeChecker } from "./tsgo/dist/api/sync/api";
export type { DisplayPart, DocumentIdentifier, FileSpan, FileTextEdits, FormatCodeSettings as CompilerFormatCodeSettings, OrganizeImportsMode, TextEdit, } from "./tsgo/dist/api/proto";
export type QuotePreference = "auto" | "double" | "single";
export interface PseudoBigInt {
    negative: boolean;
    base10Value: string;
}
export type { AssertsIdentifierTypePredicate, AssertsThisTypePredicate, BigIntLiteralType, CompletionEntry, CompletionEntryLabelDetails, CompletionInfo, CompletionOptions, EmitResult, IdentifierTypePredicate, InterfaceType, InterfaceType as GenericType, IntersectionType, JSDocTagInfo, LiteralType, NumberLiteralType, ObjectType, StringLiteralType, StringMappingType, SubstitutionType, TemplateLiteralType, ThisTypePredicate, TupleType, TupleTypeReference, Type, TypeParameter, TypePredicate, TypePredicateBase, TypeReference, UnionOrIntersectionType, UnionType, UniqueESSymbolType, } from "./tsgo/dist/api/sync/types";
export type { IterationStatementBase as IterationStatement, JSDocTypeBase as JSDocType, MemberExpressionBase as MemberExpression, MethodSignatureDeclaration as MethodSignature, NodeWithTypeArgumentsBase as NodeWithTypeArguments, PrimaryExpressionBase as PrimaryExpression, PropertySignatureDeclaration as PropertySignature, StringLiteralLikeNode as StringLiteralLike, UnaryExpressionBase as UnaryExpression, UpdateExpressionBase as UpdateExpression, } from "./tsgo/dist/ast/ast.generated";
export type { CommentKind, CommentRange } from "./tsgo/dist/ast/scanner";
import type { ArrayLiteralExpression, AssignmentOperatorToken, BinaryExpression, BindingPattern, CallExpression, ConstructorTypeNode, Decorator, ElementAccessExpression, EqualsToken, Expression, ForInStatement as TsgoForInStatement, ForOfStatement as TsgoForOfStatement, ForStatement as TsgoForStatement, FunctionTypeNode, Identifier, JSDocParameterTag as TsgoJSDocParameterTag, JSDocPropertyTag as TsgoJSDocPropertyTag, JSDocTypeExpression, JSDocTypeTag as TsgoJSDocTypeTag, JsxAttributeName, JsxNamespacedName, JsxOpeningFragment, JsxOpeningLikeElement, LeftHandSideExpression, LiteralExpression, MemberExpressionBase, NewExpression, NodeWithTypeArgumentsBase, ObjectLiteralExpression, PrimaryExpressionBase, PropertyAccessExpression, PropertyName, StringLiteral, StringLiteralLikeNode, SuperExpression as TsgoSuperExpression, TaggedTemplateExpression as TsgoTaggedTemplateExpression, Token, TypeNodeBase, UnaryExpressionBase, UpdateExpressionBase, VariableDeclarationList as TsgoVariableDeclarationList, VariableStatement } from "./tsgo/dist/ast/ast.generated";
import type { EntityNameExpression } from "./tsgo/dist/ast/ast";
import type { SyntaxKind as SyntaxKindEnum } from "./tsgo/enums/syntaxKind";
export type { ClassLikeDeclaration as ClassLikeDeclarationBase } from "./tsgo/dist/ast/ast.generated";
export type FunctionOrConstructorTypeNode = FunctionTypeNode | ConstructorTypeNode;
export type JsxCallLike = JsxOpeningLikeElement | JsxOpeningFragment;
export type AssertionKey = Identifier | StringLiteral;
/** `x instanceof y` — tsgo does not narrow the binary expression by operator. */
export interface InstanceofExpression extends BinaryExpression {
    readonly operatorToken: Token<SyntaxKindEnum.InstanceOfKeyword>;
}
/** Anything the scanner can read text out of. */
export interface SourceFileLike {
    readonly text: string;
}
/** tsgo parses keyword expressions as one `KeywordExpression` off `ExpressionBase`. */
export interface ThisExpression extends PrimaryExpressionBase {
    readonly kind: SyntaxKindEnum.ThisKeyword;
}
export interface SuperExpression extends PrimaryExpressionBase {
    readonly kind: SyntaxKindEnum.SuperKeyword;
}
export interface ImportExpression extends PrimaryExpressionBase {
    readonly kind: SyntaxKindEnum.ImportKeyword;
}
export interface NullLiteral extends PrimaryExpressionBase {
    readonly kind: SyntaxKindEnum.NullKeyword;
}
export interface TrueLiteral extends PrimaryExpressionBase {
    readonly kind: SyntaxKindEnum.TrueKeyword;
}
export interface FalseLiteral extends PrimaryExpressionBase {
    readonly kind: SyntaxKindEnum.FalseKeyword;
}
export type BooleanLiteral = TrueLiteral | FalseLiteral;
export interface ExpressionWithTypeArguments extends MemberExpressionBase, NodeWithTypeArgumentsBase {
    readonly kind: SyntaxKindEnum.ExpressionWithTypeArguments;
    readonly expression: Expression;
}
export type CallLikeExpression = CallExpression | NewExpression | TaggedTemplateExpression | Decorator | JsxCallLike | InstanceofExpression;
export type DeclarationName = PropertyName | JsxAttributeName | StringLiteralLikeNode | ElementAccessExpression | BindingPattern | EntityNameExpression;
export interface JsxTagNamePropertyAccess extends PropertyAccessExpression {
    readonly expression: Identifier | ThisExpression | JsxTagNamePropertyAccess;
}
export type JsxTagNameExpression = Identifier | ThisExpression | JsxTagNamePropertyAccess | JsxNamespacedName;
export interface PrefixUnaryExpression extends UpdateExpressionBase {
    readonly kind: SyntaxKindEnum.PrefixUnaryExpression;
    readonly operator: SyntaxKindEnum.PlusToken | SyntaxKindEnum.MinusToken | SyntaxKindEnum.TildeToken | SyntaxKindEnum.ExclamationToken | SyntaxKindEnum.PlusPlusToken | SyntaxKindEnum.MinusMinusToken;
    readonly operand: UnaryExpressionBase;
}
export interface PostfixUnaryExpression extends UpdateExpressionBase {
    readonly kind: SyntaxKindEnum.PostfixUnaryExpression;
    readonly operand: LeftHandSideExpression;
    readonly operator: SyntaxKindEnum.PlusPlusToken | SyntaxKindEnum.MinusMinusToken;
}
export interface TaggedTemplateExpression extends Omit<TsgoTaggedTemplateExpression, "tag"> {
    readonly tag: LeftHandSideExpression;
}
export interface LiteralTypeNode extends TypeNodeBase {
    readonly kind: SyntaxKindEnum.LiteralType;
    readonly literal: NullLiteral | BooleanLiteral | LiteralExpression | PrefixUnaryExpression;
}
/** tsgo also allows a `MissingDeclaration` here, which is only ever produced for erroneous code. */
export type ForInitializer = VariableDeclarationList | Expression;
/**
 * Restates `parent` for `VariableDeclarationList` because tsgo types every
 * node's `parent` as `Node`.
 */
export interface VariableDeclarationList extends Omit<TsgoVariableDeclarationList, "parent"> {
    readonly parent: VariableStatement | ForStatement | ForOfStatement | ForInStatement;
}
export interface ForStatement extends Omit<TsgoForStatement, "initializer"> {
    readonly initializer?: ForInitializer;
}
export interface ForInStatement extends Omit<TsgoForInStatement, "initializer"> {
    readonly initializer: ForInitializer;
}
export interface ForOfStatement extends Omit<TsgoForOfStatement, "initializer"> {
    readonly initializer: ForInitializer;
}
export interface JSDocParameterTag extends Omit<TsgoJSDocParameterTag, "typeExpression"> {
    readonly typeExpression?: JSDocTypeExpression;
}
export interface JSDocPropertyTag extends Omit<TsgoJSDocPropertyTag, "typeExpression"> {
    readonly typeExpression?: JSDocTypeExpression;
}
export interface JSDocTypeTag extends Omit<TsgoJSDocTypeTag, "typeExpression"> {
    readonly typeExpression: JSDocTypeExpression;
}
export type JSDocPropertyLikeTag = JSDocParameterTag | JSDocPropertyTag;
export interface SuperPropertyAccessExpression extends PropertyAccessExpression {
    readonly expression: TsgoSuperExpression;
}
export interface SuperElementAccessExpression extends ElementAccessExpression {
    readonly expression: TsgoSuperExpression;
}
export type SuperProperty = SuperPropertyAccessExpression | SuperElementAccessExpression;
export interface AssignmentExpression<TOperator extends AssignmentOperatorToken> extends BinaryExpression {
    readonly left: LeftHandSideExpression;
    readonly operatorToken: TOperator;
}
export interface ObjectDestructuringAssignment extends AssignmentExpression<EqualsToken> {
    readonly left: ObjectLiteralExpression;
}
export interface ArrayDestructuringAssignment extends AssignmentExpression<EqualsToken> {
    readonly left: ArrayLiteralExpression;
}
export interface TextSpan {
    start: number;
    length: number;
}
export interface TextChange {
    span: TextSpan;
    newText: string;
}
export interface FileTextChanges {
    fileName: string;
    isNewFile?: boolean;
    textChanges: readonly TextChange[];
}
export interface DocumentSpan {
    textSpan: TextSpan;
    fileName: string;
    originalTextSpan?: TextSpan;
    originalFileName?: string;
    contextSpan?: TextSpan;
    originalContextSpan?: TextSpan;
}
export interface DefinitionInfo extends DocumentSpan {
    kind: string;
    name: string;
    containerKind: string;
    containerName: string;
}
/** One classified piece of text labeling a symbol or documentation run. */
export interface SymbolDisplayPart {
    text: string;
    kind: string;
}
/** Where an implementation is located, along with its display parts. */
export interface ImplementationLocation extends DocumentSpan {
    displayParts: SymbolDisplayPart[];
}
export interface ReferenceEntry extends DocumentSpan {
    isWriteAccess: boolean;
    isInString?: true;
}
export interface ReferencedSymbolEntry extends ReferenceEntry {
    isDefinition: boolean;
}
/** What kind of program element a definition names. */
export declare const ScriptElementKind: {
    readonly unknown: "";
    readonly alias: "alias";
    readonly class: "class";
    readonly constElement: "const";
    readonly constructorImplementationElement: "constructor";
    readonly enumElement: "enum";
    readonly enumMemberElement: "enum member";
    readonly functionElement: "function";
    readonly interfaceElement: "interface";
    readonly letElement: "let";
    readonly memberFunctionElement: "method";
    readonly memberGetAccessorElement: "getter";
    readonly memberSetAccessorElement: "setter";
    readonly memberVariableElement: "property";
    readonly moduleElement: "module";
    readonly parameterElement: "parameter";
    readonly typeElement: "type";
    readonly typeParameterElement: "type parameter";
    readonly variableElement: "var";
};
export type ScriptElementKind = typeof ScriptElementKind[keyof typeof ScriptElementKind];
export interface ReferencedSymbolDefinitionInfo extends DefinitionInfo {
    displayParts: SymbolDisplayPart[];
}
export interface ReferencedSymbol {
    definition: ReferencedSymbolDefinitionInfo;
    references: readonly ReferencedSymbolEntry[];
}
export interface RenameLocation extends DocumentSpan {
    readonly prefixText?: string;
    readonly suffixText?: string;
}
export interface CodeAction {
    description: string;
    changes: FileTextChanges[];
}
/** A code fix action with its edits and optional fix-all grouping metadata. */
export interface CodeFixAction extends CodeAction {
    fixId?: string;
    fixAllDescription?: string;
}
/** The result of applying one fix id across a whole file. */
export interface CombinedCodeActions {
    changes: FileTextChanges[];
}
export type { EmitOutput, EmitOutputFile as OutputFile } from "./tsgo/dist/api/sync/types";
/** Called for each output file in place of writing it. */
export type WriteFileCallback = (fileName: string, text: string, writeByteOrderMark: boolean, onError?: (message: string) => void, sourceFiles?: readonly TsgoSourceFile[]) => void;
/** Editor and user preferences accepted by the language service operations. */
export interface UserPreferences {
    readonly quotePreference?: QuotePreference;
    readonly providePrefixAndSuffixTextForRename?: boolean;
}
/** Formatting settings accepted by the compiler's formatter. */
export interface FormatCodeSettings extends EditorSettings {
    indentMultiLineObjectLiteralBeginningOnBlankLine?: boolean;
    indentSwitchCase?: boolean;
    insertSpaceAfterCommaDelimiter?: boolean;
    insertSpaceAfterConstructor?: boolean;
    insertSpaceAfterFunctionKeywordForAnonymousFunctions?: boolean;
    insertSpaceAfterKeywordsInControlFlowStatements?: boolean;
    insertSpaceAfterOpeningAndBeforeClosingEmptyBraces?: boolean;
    insertSpaceAfterOpeningAndBeforeClosingJsxExpressionBraces?: boolean;
    insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces?: boolean;
    insertSpaceAfterOpeningAndBeforeClosingNonemptyBrackets?: boolean;
    insertSpaceAfterOpeningAndBeforeClosingNonemptyParenthesis?: boolean;
    insertSpaceAfterOpeningAndBeforeClosingTemplateStringBraces?: boolean;
    insertSpaceAfterSemicolonInForStatements?: boolean;
    insertSpaceAfterTypeAssertion?: boolean;
    insertSpaceBeforeAndAfterBinaryOperators?: boolean;
    insertSpaceBeforeFunctionParenthesis?: boolean;
    insertSpaceBeforeTypeAnnotation?: boolean;
    placeOpenBraceOnNewLineForControlBlocks?: boolean;
    placeOpenBraceOnNewLineForFunctions?: boolean;
    semicolons?: "ignore" | "insert" | "remove";
}
