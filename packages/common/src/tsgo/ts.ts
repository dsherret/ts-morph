/**
 * The `ts`-shaped surface, backed by tsgo.
 *
 * ts-morph reaches the compiler through a single namespace (see
 * `src/typescript/public.ts`). Note that the enums are not value-compatible
 * with the `typescript` package: `SyntaxKind.ClassDeclaration` has a different
 * number here, so nodes and enum members must come from the same backend.
 */

// Enums re-exported verbatim from tsgo so type positions and wire values stay exact.
export { CheckFlags } from "../../../../submodules/typescript-go/packages/typescript/enums/checkFlags.js";
export { CompletionItemKind } from "../../../../submodules/typescript-go/packages/typescript/enums/completionItemKind.js";
export { DiagnosticCategory } from "../../../../submodules/typescript-go/packages/typescript/enums/diagnosticCategory.js";
export { ElementFlags } from "../../../../submodules/typescript-go/packages/typescript/enums/elementFlags.js";
import { EmitFlags as TsgoEmitFlags } from "../../../../submodules/typescript-go/packages/typescript/enums/emitFlags.js";
export { EmitOnly } from "../../../../submodules/typescript-go/packages/typescript/enums/emitOnly.js";
export { IndexKind } from "../../../../submodules/typescript-go/packages/typescript/enums/indexKind.js";
export { InternalSymbolName } from "../../../../submodules/typescript-go/packages/typescript/enums/internalSymbolName.js";
export { JsxEmit } from "../../../../submodules/typescript-go/packages/typescript/enums/jsxEmit.js";
export { LanguageVariant } from "../../../../submodules/typescript-go/packages/typescript/enums/languageVariant.js";
export { ModifierFlags } from "../../../../submodules/typescript-go/packages/typescript/enums/modifierFlags.js";
export { ModuleDetectionKind } from "../../../../submodules/typescript-go/packages/typescript/enums/moduleDetectionKind.js";
import { ModuleKind } from "../../../../submodules/typescript-go/packages/typescript/enums/moduleKind.js";
export { ModuleKind };
export { ModuleResolutionKind } from "../../../../submodules/typescript-go/packages/typescript/enums/moduleResolutionKind.js";
export { NodeBuilderFlags } from "../../../../submodules/typescript-go/packages/typescript/enums/nodeBuilderFlags.js";
export { NodeFlags } from "../../../../submodules/typescript-go/packages/typescript/enums/nodeFlags.js";
export { ObjectFlags } from "../../../../submodules/typescript-go/packages/typescript/enums/objectFlags.js";
export { OuterExpressionKinds } from "../../../../submodules/typescript-go/packages/typescript/enums/outerExpressionKinds.js";
export { ScriptKind } from "../../../../submodules/typescript-go/packages/typescript/enums/scriptKind.js";
export { ScriptTarget } from "../../../../submodules/typescript-go/packages/typescript/enums/scriptTarget.js";
export { SignatureKind } from "../../../../submodules/typescript-go/packages/typescript/enums/signatureKind.js";
export { SymbolFlags } from "../../../../submodules/typescript-go/packages/typescript/enums/symbolFlags.js";
export { SymbolFormatFlags } from "../../../../submodules/typescript-go/packages/typescript/enums/symbolFormatFlags.js";
export { SyntaxKind } from "../../../../submodules/typescript-go/packages/typescript/enums/syntaxKind.js";
export { TokenFlags } from "../../../../submodules/typescript-go/packages/typescript/enums/tokenFlags.js";
export { TypeFlags } from "../../../../submodules/typescript-go/packages/typescript/enums/typeFlags.js";
export { TypeFormatFlags } from "../../../../submodules/typescript-go/packages/typescript/enums/typeFormatFlags.js";
export { TypePredicateKind } from "../../../../submodules/typescript-go/packages/typescript/enums/typePredicateKind.js";

import { NewLineKind as TsgoNewLineKind } from "../../../../submodules/typescript-go/packages/typescript/enums/newLineKind.js";

/**
 * Which characters end a line.
 *
 * Includes `CarriageReturnLineFeed` and `LineFeed` aliases alongside tsgo's
 * `CRLF`, `LF`, and `None` members.
 */
export const NewLineKind: typeof TsgoNewLineKind & {
  readonly CarriageReturnLineFeed: TsgoNewLineKind.CRLF;
  readonly LineFeed: TsgoNewLineKind.LF;
} = {
  ...TsgoNewLineKind,
  CarriageReturnLineFeed: TsgoNewLineKind.CRLF,
  LineFeed: TsgoNewLineKind.LF,
};
export type NewLineKind = TsgoNewLineKind;

/**
 * Emit flags attached to nodes during transformation and printing.
 *
 * Includes `NoSubstitution` and `NoEmitNotifications` for transformation hooks
 * alongside tsgo's printer emit flags.
 */
export const EmitFlags: typeof TsgoEmitFlags & {
  readonly NoSubstitution: 33554432;
  readonly NoEmitNotifications: 67108864;
} = {
  ...TsgoEmitFlags,
  NoSubstitution: 33554432,
  NoEmitNotifications: 67108864,
};
export type EmitFlags = TsgoEmitFlags | 33554432 | 67108864;

// Node types and the `isXxx` guards.
export type * from "../../../../submodules/typescript-go/packages/typescript/dist/ast/ast.js";
export * from "../../../../submodules/typescript-go/packages/typescript/dist/ast/is.js";

// Trivia and token scanning.
export {
  createScanner,
  getLeadingCommentRanges,
  getShebang,
  getTrailingCommentRanges,
  isIdentifierPart,
  isIdentifierStart,
  isIdentifierText,
  skipTrivia,
  tokenToString,
} from "../../../../submodules/typescript-go/packages/typescript/dist/ast/scanner.js";

export {
  escapeLeadingUnderscores,
  formatSyntaxKind,
  getNameOfDeclaration,
  getOriginalNode,
  isExternalModule,
  setOriginalNode,
  unescapeLeadingUnderscores,
} from "../../../../submodules/typescript-go/packages/typescript/dist/ast/utils.js";

import { setOriginalNode as tsgoSetOriginalNode } from "../../../../submodules/typescript-go/packages/typescript/dist/ast/utils.js";

// Synthetic comments and emit flags backed by a lazily created EmitContext.
import type { EmitContext, SynthesizedComment } from "../../../../submodules/typescript-go/packages/typescript/dist/api/sync/api.js";
import type {
  EndOfFile as TsgoEndOfFile,
  FunctionDeclaration as TsgoFunctionDeclaration,
  Identifier as TsgoIdentifier,
  ModifierSyntaxKind as TsgoModifierSyntaxKind,
  ModifierToken as TsgoModifierToken,
  Node,
  NotEmittedStatement as TsgoNotEmittedStatement,
  ReadonlyTextRange as TsgoReadonlyTextRange,
  Statement as TsgoStatement,
} from "../../../../submodules/typescript-go/packages/typescript/dist/ast/ast.js";
import type { CommentKind } from "../../../../submodules/typescript-go/packages/typescript/dist/ast/scanner.js";
import {
  visitEachChild as tsgoVisitEachChild,
  visitNode,
  visitNodes,
  type Visitor as TsgoVisitor,
} from "../../../../submodules/typescript-go/packages/typescript/dist/ast/visitor.js";
import { EmitFlags as EmitFlagsEnum } from "../../../../submodules/typescript-go/packages/typescript/enums/emitFlags.js";
import { NodeFlags as TsgoNodeFlags } from "../../../../submodules/typescript-go/packages/typescript/enums/nodeFlags.js";
import { SyntaxKind as TsgoSyntaxKind } from "../../../../submodules/typescript-go/packages/typescript/enums/syntaxKind.js";

export type { EmitContext, SynthesizedComment };

let defaultEmitContext: EmitContext | undefined;
let activeEmitContext: EmitContext | undefined;
let activeEmitAnnotationCount = 0;

/** Returns the active or shared emit context when synthetic comments or emit flags have been set. */
export function getDefaultEmitContext(): EmitContext | undefined {
  return activeEmitContext ?? defaultEmitContext;
}

function ensureActiveEmitContext(): EmitContext {
  if (activeEmitContext != null)
    return activeEmitContext;
  return defaultEmitContext ??= getScratchApi().printer.createEmitContext();
}

/** Returns how many emit annotations have been recorded in the active scoped emit context. */
export function getActiveEmitAnnotationCount(): number {
  return activeEmitAnnotationCount;
}

/** Runs `action` inside an isolated emit context so temporary annotations do not leak on exit or throw. */
export function runWithEmitContext<T>(action: (emitContext: EmitContext) => T): T {
  const prevContext = activeEmitContext;
  const prevCount = activeEmitAnnotationCount;
  const scopedContext = getScratchApi().printer.createEmitContext();
  activeEmitContext = scopedContext;
  activeEmitAnnotationCount = 0;
  try {
    return action(scopedContext);
  } finally {
    activeEmitContext = prevContext;
    activeEmitAnnotationCount = prevCount;
  }
}

export function addSyntheticLeadingComment<T extends Node>(
  node: T,
  kind: CommentKind,
  text: string,
  hasTrailingNewLine = false,
  hasLeadingNewLine = false,
): T {
  ensureActiveEmitContext().addSyntheticLeadingComment(node, kind, text, hasTrailingNewLine, hasLeadingNewLine);
  if (activeEmitContext != null)
    activeEmitAnnotationCount++;
  return node;
}

export function addSyntheticTrailingComment<T extends Node>(
  node: T,
  kind: CommentKind,
  text: string,
  hasTrailingNewLine = false,
  hasLeadingNewLine = false,
): T {
  ensureActiveEmitContext().addSyntheticTrailingComment(node, kind, text, hasTrailingNewLine, hasLeadingNewLine);
  if (activeEmitContext != null)
    activeEmitAnnotationCount++;
  return node;
}

export function getSyntheticLeadingComments(node: Node): readonly SynthesizedComment[] | undefined {
  return getDefaultEmitContext()?.getSyntheticLeadingComments(node);
}

export function getSyntheticTrailingComments(node: Node): readonly SynthesizedComment[] | undefined {
  return getDefaultEmitContext()?.getSyntheticTrailingComments(node);
}

export function setSyntheticLeadingComments<T extends Node>(node: T, comments: SynthesizedComment[] | undefined): T {
  const result = ensureActiveEmitContext().setSyntheticLeadingComments(node, comments ?? []);
  if (activeEmitContext != null)
    activeEmitAnnotationCount++;
  return result;
}

export function setSyntheticTrailingComments<T extends Node>(node: T, comments: SynthesizedComment[] | undefined): T {
  const result = ensureActiveEmitContext().setSyntheticTrailingComments(node, comments ?? []);
  if (activeEmitContext != null)
    activeEmitAnnotationCount++;
  return result;
}

export function setEmitFlags<T extends Node>(node: T, emitFlags: EmitFlags): T {
  const result = ensureActiveEmitContext().setEmitFlags(node, emitFlags as EmitFlagsEnum);
  if (activeEmitContext != null)
    activeEmitAnnotationCount++;
  return result;
}

export function getEmitFlags(node: Node): EmitFlags {
  return (getDefaultEmitContext()?.getEmitFlags(node) ?? EmitFlagsEnum.None) as EmitFlags;
}

export function setTextRange<T extends TsgoReadonlyTextRange>(range: T, location: TsgoReadonlyTextRange | undefined): T {
  if (location != null) {
    (range as { pos: number; end: number }).pos = location.pos;
    (range as { pos: number; end: number }).end = location.end;
  }
  return range;
}

// Node construction and traversal.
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

export function visitEachChild<T extends Node>(node: T, visitor: Visitor, context?: TransformationContext): T;
export function visitEachChild<T extends Node>(node: T | undefined, visitor: Visitor, context?: TransformationContext): T | undefined;
export function visitEachChild<T extends Node>(node: T | undefined, visitor: Visitor, _context?: TransformationContext): T | undefined {
  if (node == null)
    return undefined;
  const visited = tsgoVisitEachChild(node, visitor as TsgoVisitor);
  flattenNestedNodeArrays(visited);
  return visited;
}

function flattenNestedNodeArrays(node: Node) {
  node.forEachChild(
    () => undefined,
    nodes => {
      let hasNested = false;
      for (let i = 0; i < nodes.length; i++) {
        if (Array.isArray(nodes[i])) {
          hasNested = true;
          break;
        }
      }
      if (!hasNested)
        return;
      const flat: Node[] = [];
      for (let i = 0; i < nodes.length; i++) {
        const item = nodes[i] as Node | readonly Node[];
        if (Array.isArray(item))
          flat.push(...item);
        else
          flat.push(item as Node);
      }
      const mutable = nodes as unknown as Node[];
      mutable.length = 0;
      mutable.push(...flat);
    },
  );
}

/** Creates a TransformationContext for running AST transformers. */
export function createTransformationContext(compilerOptions: CompilerOptions): TransformationContext {
  const contextFactory = createNodeFactory();
  const lexicalEnvironmentStack: (TsgoStatement[] | undefined)[] = [];
  let lexicalEnvironmentSuspendCount = 0;
  const enabledSubstitutions = new Set<TsgoSyntaxKind>();
  const enabledEmitNotifications = new Set<TsgoSyntaxKind>();

  const ensureCurrentLexicalEnvironment = (): TsgoStatement[] => {
    if (lexicalEnvironmentStack.length === 0)
      lexicalEnvironmentStack.push(undefined);
    let current = lexicalEnvironmentStack[lexicalEnvironmentStack.length - 1];
    if (current == null) {
      current = [];
      lexicalEnvironmentStack[lexicalEnvironmentStack.length - 1] = current;
    }
    return current;
  };

  return {
    factory: contextFactory,
    getCompilerOptions() {
      return compilerOptions;
    },
    startLexicalEnvironment() {
      lexicalEnvironmentStack.push(undefined);
    },
    suspendLexicalEnvironment() {
      lexicalEnvironmentSuspendCount++;
    },
    resumeLexicalEnvironment() {
      if (lexicalEnvironmentSuspendCount > 0)
        lexicalEnvironmentSuspendCount--;
    },
    endLexicalEnvironment() {
      return lexicalEnvironmentStack.pop();
    },
    hoistFunctionDeclaration(node: TsgoFunctionDeclaration) {
      ensureCurrentLexicalEnvironment().push(node);
    },
    hoistVariableDeclaration(node: TsgoIdentifier) {
      const statements = ensureCurrentLexicalEnvironment();
      const decl = contextFactory.createVariableDeclaration(node, undefined, undefined, undefined);
      const last = statements[statements.length - 1];
      if (last != null && last.kind === TsgoSyntaxKind.VariableStatement) {
        const varStmt = last as import("../../../../submodules/typescript-go/packages/typescript/dist/ast/ast.js").VariableStatement;
        statements[statements.length - 1] = contextFactory.createVariableStatement(
          undefined,
          contextFactory.createVariableDeclarationList([...varStmt.declarationList.declarations, decl], TsgoNodeFlags.None),
        );
      } else {
        statements.push(
          contextFactory.createVariableStatement(
            undefined,
            contextFactory.createVariableDeclarationList([decl], TsgoNodeFlags.None),
          ),
        );
      }
    },
    enableSubstitution(kind: TsgoSyntaxKind) {
      enabledSubstitutions.add(kind);
    },
    isSubstitutionEnabled(node: Node) {
      return enabledSubstitutions.has(node.kind);
    },
    onSubstituteNode: (_hint, node) => node,
    enableEmitNotification(kind: TsgoSyntaxKind) {
      enabledEmitNotifications.add(kind);
    },
    isEmitNotificationEnabled(node: Node) {
      return enabledEmitNotifications.has(node.kind);
    },
    onEmitNode: (hint, node, emitCallback) => emitCallback(hint, node),
  };
}

/**
 * The node factory, adapted so bare strings are accepted where identifier names
 * are expected, literal token flags default to none, and `updateX` preserves the
 * original node's range and parent for source-comment printing.
 */
import * as generatedFactory from "../../../../submodules/typescript-go/packages/typescript/dist/ast/factory.generated.js";
import { TokenFlags as TsgoTokenFlags } from "../../../../submodules/typescript-go/packages/typescript/enums/tokenFlags.js";

type GeneratedFactory = typeof generatedFactory;

type AcceptsNames<T> = T extends (...args: infer TArgs) => infer TReturn ? (...args: NameArgs<TArgs>) => TReturn : T;
type NameArgs<TArgs extends readonly unknown[]> = { [K in keyof TArgs]: [TsgoIdentifier] extends [TArgs[K]] ? TArgs[K] | string : TArgs[K] };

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

type TextTaking = Extract<
  | "createIdentifier"
  | "createPrivateIdentifier"
  | "createStringLiteral"
  | "createNumericLiteral"
  | "createBigIntLiteral"
  | "createRegularExpressionLiteral"
  | "createNoSubstitutionTemplateLiteral"
  | "createTemplateHead"
  | "createTemplateMiddle"
  | "createTemplateTail"
  | "createJsxText"
  | "createJSDocText"
  | "createJSDocLink"
  | "createJSDocLinkPlain"
  | "createJSDocLinkCode"
  | "createSourceFile",
  keyof GeneratedFactory
>;

export type NodeFactory =
  & {
    [K in Exclude<keyof GeneratedFactory, TextTaking | keyof OptionalTokenFlags | keyof ExtraFactoryMethods>]: K extends `create${string}` | `update${string}`
      ? AcceptsNames<GeneratedFactory[K]>
      : GeneratedFactory[K];
  }
  & { [K in Exclude<TextTaking, keyof OptionalTokenFlags>]: GeneratedFactory[K] }
  & OptionalTokenFlags
  & ExtraFactoryMethods;

/** The factory a transform hands to its visitor. */
export const factory: NodeFactory = createNodeFactory();

function createNodeFactory(): NodeFactory {
  const uniqueNameCounters = new Map<string, number>();
  const textTakingFunctions = new Set<string>([
    "createIdentifier",
    "createPrivateIdentifier",
    "createStringLiteral",
    "createNumericLiteral",
    "createBigIntLiteral",
    "createRegularExpressionLiteral",
    "createNoSubstitutionTemplateLiteral",
    "createTemplateHead",
    "createTemplateMiddle",
    "createTemplateTail",
    "createJsxText",
    "createJSDocText",
    "createJSDocLink",
    "createJSDocLinkPlain",
    "createJSDocLinkCode",
    "createSourceFile",
  ]);
  const tokenFlagLiterals = new Set<string>([
    "createStringLiteral",
    "createNumericLiteral",
    "createBigIntLiteral",
    "createRegularExpressionLiteral",
  ]);

  const result: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(generatedFactory)) {
    if (typeof value !== "function" || (!name.startsWith("create") && !name.startsWith("update")))
      result[name] = value;
    else if (name.startsWith("update"))
      result[name] = rangePreserving(value as (...args: unknown[]) => Node);
    else if (tokenFlagLiterals.has(name))
      result[name] = withDefaultTokenFlags(value as (...args: unknown[]) => unknown);
    else if (textTakingFunctions.has(name))
      result[name] = value;
    else
      result[name] = namesFromStrings(value as (...args: unknown[]) => unknown);
  }
  result.createModifier = <TKind extends TsgoModifierSyntaxKind>(kind: TKind) => generatedFactory.createToken(kind) as TsgoModifierToken<TKind>;
  result.createUniqueName = (text: string) => {
    const next = (uniqueNameCounters.get(text) ?? 0) + 1;
    uniqueNameCounters.set(text, next);
    return generatedFactory.createIdentifier(`${text}_${next}`);
  };
  result.createNotEmittedStatement = (original?: Node) => {
    const stmt = generatedFactory.createNotEmittedStatement();
    if (original != null)
      tsgoSetOriginalNode(stmt, original);
    return stmt;
  };
  const rangePreservingUpdateSourceFile = rangePreserving(generatedFactory.updateSourceFile as (...args: unknown[]) => Node);
  result.updateSourceFile = (node: TsgoSourceFile, statements: readonly TsgoStatement[], endOfFileToken?: TsgoEndOfFile) =>
    rangePreservingUpdateSourceFile(node, statements, endOfFileToken ?? node.endOfFileToken);
  return result as unknown as NodeFactory;
}

function rangePreserving(update: (...args: unknown[]) => Node) {
  return (...args: unknown[]) => {
    const original = args[0] as Node | undefined;
    const updated = update(...args.map(toNameNode));
    if (original != null && updated !== original) {
      const mutable = updated as { pos: number; end: number; parent: Node };
      mutable.pos = original.pos;
      mutable.end = original.end;
      mutable.parent = original.parent;
    }
    return updated;
  };
}

function namesFromStrings(create: (...args: unknown[]) => unknown) {
  return (...args: unknown[]) => create(...args.map(toNameNode));
}

function withDefaultTokenFlags(create: (...args: unknown[]) => unknown) {
  return (text: unknown, tokenFlags: unknown) => create(text, tokenFlags ?? TsgoTokenFlags.None);
}

function toNameNode(value: unknown) {
  return typeof value === "string" ? generatedFactory.createIdentifier(value) : value;
}

import type { CompilerOptions as TsgoCompilerOptions } from "../../../../submodules/typescript-go/packages/typescript/dist/api/compilerOptions.generated.js";
import type {
  BuildOptions,
  ProjectReference as TsgoProjectReference,
  TypeAcquisition,
} from "../../../../submodules/typescript-go/packages/typescript/dist/api/proto.js";
import type { RootedDirectoryPath, RootedFilePath, RootedPath } from "../../../../submodules/typescript-go/packages/typescript/dist/ast/index.js";

/** A project reference entry from a tsconfig.json `references` array. */
export type ProjectReference = Omit<TsgoProjectReference, "path"> & { path: string };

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

type UnbrandPath<T> = T extends RootedPath | RootedFilePath | RootedDirectoryPath ? string
  : T extends (infer U)[] ? UnbrandPath<U>[]
  : T;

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
 * Build-time check ensuring the three options whose `true` value survives in
 * TypeScript 7 stay present on {@link CompilerOptions}.
 */
type _OptionsOnlyTrueSurvivesOf = Pick<
  CompilerOptions,
  "esModuleInterop" | "alwaysStrict" | "allowSyntheticDefaultImports"
>;

/**
 * How a node is printed. Kept for API compatibility; tsgo's printer prints
 * nodes directly without an emit hint.
 */
export const EmitHint = {
  SourceFile: 0,
  Expression: 1,
  IdentifierName: 2,
  MappedTypeParameter: 3,
  Unspecified: 4,
  EmbeddedStatement: 5,
  JsxAttributeValue: 6,
  ImportTypeNodeAttributes: 7,
} as const;
export type EmitHint = typeof EmitHint[keyof typeof EmitHint];

/** How the formatter indents a new line. */
export const IndentStyle = {
  None: 0,
  Block: 1,
  Smart: 2,
} as const;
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
export function forEachChild<T>(node: Node, cbNode: (node: Node) => T | undefined): T | undefined {
  return node.forEachChild(cbNode);
}

/** Gets the text of a JS doc comment, flattening links to their text. */
export { getTextOfJSDocComment } from "../../../../submodules/typescript-go/packages/typescript/dist/ast/jsdoc.js";

/** tsgo names this after the declaration union it narrows to. */
export { isClassLikeDeclaration as isClassLike } from "../../../../submodules/typescript-go/packages/typescript/dist/ast/is.js";

import type {
  Decorator as TsgoDecorator,
  ExclamationToken as ExclamationTokenType,
  ModifiersBase,
  QuestionToken as QuestionTokenType,
} from "../../../../submodules/typescript-go/packages/typescript/dist/ast/ast.generated.js";
import { isDecorator, isVariableDeclarationList, isVariableStatement } from "../../../../submodules/typescript-go/packages/typescript/dist/ast/is.js";
import { ModifierFlags as ModifierFlagsValue } from "../../../../submodules/typescript-go/packages/typescript/enums/modifierFlags.js";
import { SyntaxKind as SyntaxKindValue } from "../../../../submodules/typescript-go/packages/typescript/enums/syntaxKind.js";

/** Whether the node can carry decorators — i.e. has a modifier list. */
export function canHaveDecorators(node: Node): node is ModifiersBase {
  return (node as ModifiersBase).modifiers !== undefined;
}

/** The node's decorators, stored interleaved with its modifiers. */
export function getDecorators(node: Node): readonly TsgoDecorator[] | undefined {
  if (!canHaveDecorators(node))
    return undefined;
  const decorators = node.modifiers!.filter(isDecorator);
  return decorators.length === 0 ? undefined : decorators;
}

/** Whether the node is a JS doc comment or a part of one. */
export function isJSDocCommentContainingNode(node: Node): boolean {
  switch (node.kind) {
    case SyntaxKindValue.JSDoc:
    case SyntaxKindValue.JSDocNameReference:
    case SyntaxKindValue.JSDocText:
    case SyntaxKindValue.JSDocLink:
    case SyntaxKindValue.JSDocLinkCode:
    case SyntaxKindValue.JSDocLinkPlain:
    case SyntaxKindValue.JSDocTypeLiteral:
    case SyntaxKindValue.JSDocSignature:
      return true;
    default:
      return node.kind >= SyntaxKindValue.FirstJSDocTagNode && node.kind <= SyntaxKindValue.LastJSDocTagNode;
  }
}

/**
 * The node's modifier flags, including those a variable declaration inherits
 * from the statement that declares it.
 */
export function getCombinedModifierFlags(node: Node): ModifierFlagsValue {
  let current: Node | undefined = node;
  let flags = ModifierFlagsValue.None;
  while (current != null) {
    flags |= (current as ModifiersBase).modifierFlags ?? ModifierFlagsValue.None;
    if (!isVariableDeclarationList(current) && !isVariableStatement(current) && current.kind !== SyntaxKindValue.VariableDeclaration)
      break;
    current = current.parent;
  }
  return flags;
}

/** The node's question token, from either `questionToken` or `postfixToken`. */
export function getQuestionToken(node: Node): QuestionTokenType | undefined {
  return getPostfixTokenOfKind(node, SyntaxKindValue.QuestionToken) as QuestionTokenType | undefined;
}

/** The node's exclamation token, from either `exclamationToken` or `postfixToken`. */
export function getExclamationToken(node: Node): ExclamationTokenType | undefined {
  return getPostfixTokenOfKind(node, SyntaxKindValue.ExclamationToken) as ExclamationTokenType | undefined;
}

function getPostfixTokenOfKind(node: Node, kind: SyntaxKindValue) {
  const withTokens = node as { questionToken?: Node; exclamationToken?: Node; postfixToken?: Node };
  const dedicated = kind === SyntaxKindValue.QuestionToken ? withTokens.questionToken : withTokens.exclamationToken;
  if (dedicated != null)
    return dedicated.kind === kind ? dedicated : undefined;
  return withTokens.postfixToken?.kind === kind ? withTokens.postfixToken : undefined;
}

import type { API, PrintNodeOptions, RetainedSourceFile } from "../../../../submodules/typescript-go/packages/typescript/dist/api/sync/api.js";
import type { SourceFile as TsgoSourceFile } from "../../../../submodules/typescript-go/packages/typescript/dist/ast/index.js";
import type { ScriptKind as ScriptKindValue } from "../../../../submodules/typescript-go/packages/typescript/enums/scriptKind.js";
import { createWasmAPI } from "./wasmModule";

/**
 * Parses text into a source file outside any project of the caller's.
 *
 * `languageVersion` and `setParentNodes` are accepted for call-site
 * compatibility; tsgo parses at the latest target and always links parents.
 */
export function createSourceFile(
  fileName: string,
  sourceText: string,
  _languageVersion?: unknown,
  _setParentNodes?: boolean,
  scriptKind?: ScriptKindValue,
): TsgoSourceFile {
  const api = getScratchApi();
  const retained = api.createSourceFile(fileName || "/__anonymous__.ts", sourceText, scriptKind == null ? {} : { scriptKind });
  const slot = scratchIndex;
  scratchIndex = (scratchIndex + 1) % scratchFileLimit;
  scratchLeases[slot]?.dispose();
  scratchLeases[slot] = retained;
  const sourceFile = retained.sourceFile;
  if (sourceFile.fileName !== fileName)
    Object.defineProperty(sourceFile, "fileName", { value: fileName, writable: true, enumerable: true, configurable: true });
  return sourceFile;
}

export type { PrintNodeOptions };

/**
 * Prints a node with the compiler's printer outside any project of the caller's.
 */
export function printNode(node: Node, options: PrintNodeOptions = {}): string {
  const emitContext = options.emitContext ?? defaultEmitContext;
  const printOptions = emitContext !== undefined && options.emitContext === undefined
    ? { ...options, emitContext }
    : options;
  // createSourceFile shadows `fileName` with the caller's relative path, while
  // the AST decoder requires a rooted fileName; temporarily expose the rooted path
  if (node.kind === SyntaxKindValue.SourceFile) {
    const ownFileName = Object.getOwnPropertyDescriptor(node, "fileName");
    const sf = node as unknown as { fileName: string; path?: string };
    if (ownFileName != null && sf.path != null && sf.fileName !== sf.path) {
      delete (node as { fileName?: string }).fileName;
      try {
        return getScratchApi().printer.printNode(node as never, printOptions);
      } finally {
        Object.defineProperty(node, "fileName", ownFileName);
      }
    }
  }
  return getScratchApi().printer.printNode(node as never, printOptions);
}

/**
 * The compiler's version string, read directly from the Go compiler session.
 */
export function getVersion(): string {
  return getScratchApi().getVersion();
}

const scratchFileLimit = 32;
const scratchLeases: (RetainedSourceFile | undefined)[] = [];
let scratchIndex = 0;
let scratchApi: API | undefined;

function getScratchApi(): API {
  // lightweight session only used for standalone parse, print, and version queries
  return scratchApi ??= createWasmAPI({ cwd: "/", initialHeapSize: 0 });
}

export {
  flattenDiagnosticMessage,
  formatDiagnostics,
  type FormatDiagnosticsHost,
  formatDiagnosticsWithColorAndContext,
} from "../../../../submodules/typescript-go/packages/typescript/dist/api/sync/api.js";

export type { Diagnostic, IndexInfo } from "../../../../submodules/typescript-go/packages/typescript/dist/api/sync/types.js";
import type { Diagnostic as TsgoDiagnostic } from "../../../../submodules/typescript-go/packages/typescript/dist/api/sync/types.js";

/** A diagnostic that belongs to a file. */
export type DiagnosticWithLocation = TsgoDiagnostic & { readonly fileName: string };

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

import type {
  RawCompilerOptions as TsgoRawCompilerOptions,
  ResolvedModule as TsgoResolvedModule,
  ResolveModuleNameResult as TsgoResolveModuleNameResult,
} from "../../../../submodules/typescript-go/packages/typescript/dist/api/proto.js";
import type { Program as TsgoProgram } from "../../../../submodules/typescript-go/packages/typescript/dist/api/sync/api.js";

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
export function createModuleResolutionCache(
  _currentDirectory: string,
  getCanonicalFileName: (fileName: string) => string,
  _options?: CompilerOptions,
): ModuleResolutionCache {
  const entries = new Map<string, TsgoResolvedModule | undefined>();
  return {
    clear() {
      entries.clear();
    },
    getPackageJsonInfoCache() {
      return undefined;
    },
    _useCaseSensitiveFileNames: getCanonicalFileName("A") === "A",
    _getCanonicalFileName: getCanonicalFileName,
    _entries: entries,
  };
}

let activeResolutionHost: ModuleResolutionHost | undefined;
let resolutionApiCaseSensitive: API | undefined;
let resolutionApiCaseInsensitive: API | undefined;

function getModuleResolutionApi(useCaseSensitiveFileNames: boolean): API {
  if (useCaseSensitiveFileNames)
    return resolutionApiCaseSensitive ??= createResolutionApi(true);
  return resolutionApiCaseInsensitive ??= createResolutionApi(false);
}

function createResolutionApi(useCaseSensitiveFileNames: boolean): API {
  return createWasmAPI({
    cwd: "/",
    useCaseSensitiveFileNames,
    initialHeapSize: 0,
    fs: {
      fileExists(path: string) {
        try {
          return activeResolutionHost?.fileExists(path) ?? false;
        } catch {
          return false;
        }
      },
      directoryExists(path: string) {
        try {
          return activeResolutionHost?.directoryExists?.(path) ?? false;
        } catch {
          return false;
        }
      },
      realpath(path: string) {
        try {
          return activeResolutionHost?.realpath?.(path) ?? path;
        } catch {
          return path;
        }
      },
      readFile(path: string) {
        try {
          return activeResolutionHost?.readFile(path) ?? null;
        } catch {
          return null;
        }
      },
      getAccessibleEntries(path: string) {
        try {
          const directories = activeResolutionHost?.getDirectories?.(path);
          return { files: [], directories: directories ?? [] };
        } catch {
          return { files: [], directories: [] };
        }
      },
    },
  });
}

/** Resolves a module specifier using the compiler's module resolver. */
export function resolveModuleName(
  moduleName: string,
  containingFile: string,
  compilerOptions: CompilerOptions,
  host: ModuleResolutionHost,
  cache?: ModuleResolutionCache,
  _redirectedReference?: unknown,
  resolutionMode?: ResolutionMode,
): TsgoResolveModuleNameResult {
  if (moduleName.length === 0)
    return { resolvedModule: undefined };

  const containingDirectory = getContainingDirectoryPath(containingFile);
  const cacheKey = cache != null
    ? `${cache._getCanonicalFileName(containingDirectory)}\0${resolutionMode ?? ""}\0${moduleName}`
    : undefined;
  if (cache != null && cacheKey != null && cache._entries.has(cacheKey))
    return { resolvedModule: cache._entries.get(cacheKey) };

  const useCaseSensitiveFileNames = cache?._useCaseSensitiveFileNames
    ?? host.useCaseSensitiveFileNames?.()
    ?? true;
  const rawOptions = toRawModuleResolverOptions(compilerOptions, host);
  const api = getModuleResolutionApi(useCaseSensitiveFileNames);
  const prevHost = activeResolutionHost;
  activeResolutionHost = host;
  let resolver: ReturnType<API["createModuleResolver"]> | undefined;
  try {
    resolver = api.createModuleResolver(rawOptions);
    const result = resolver.resolveModuleName(moduleName, containingDirectory, resolutionMode);
    if (cache != null && cacheKey != null)
      cache._entries.set(cacheKey, result.resolvedModule);
    return result;
  } finally {
    resolver?.dispose();
    activeResolutionHost = prevHost;
  }
}

function getContainingDirectoryPath(filePath: string): string {
  const standardized = filePath.replace(/\\/g, "/");
  const lastSlash = standardized.lastIndexOf("/");
  if (lastSlash < 0)
    return "/";
  if (lastSlash === 0)
    return "/";
  // keep trailing slash on drive roots like "C:/"
  if (lastSlash === 2 && standardized[1] === ":")
    return standardized.slice(0, 3);
  return standardized.slice(0, lastSlash);
}

function toRawModuleResolverOptions(compilerOptions: CompilerOptions, host: ModuleResolutionHost): TsgoRawCompilerOptions {
  const result: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(compilerOptions)) {
    if (value === undefined || name === "configFilePath" || name === "baseUrl")
      continue;
    result[name] = value;
  }
  if (result.paths != null && result.pathsBasePath == null)
    result.pathsBasePath = host.getCurrentDirectory?.() ?? "/";
  return result as TsgoRawCompilerOptions;
}

/** Cooperative cancellation token checked before compiler operations. */
export interface CancellationToken {
  isCancellationRequested(): boolean;
  throwIfCancellationRequested(): void;
}

/** Error thrown when a compiler operation is cancelled via a {@link CancellationToken}. */
export class OperationCanceledException extends Error {
  constructor() {
    super("Operation canceled.");
  }
}

/**
 * Every diagnostic the compiler reports before an emit, optionally for one file.
 */
export function getPreEmitDiagnostics(
  program: TsgoProgram,
  sourceFile?: { readonly fileName: string },
  cancellationToken?: CancellationToken,
): TsgoDiagnostic[] {
  cancellationToken?.throwIfCancellationRequested();
  const fileName = sourceFile?.fileName;
  const configDiagnostics = program.getConfigFileParsingDiagnostics().filter(d => d.code !== emptyFilesListDiagnosticCode);
  cancellationToken?.throwIfCancellationRequested();
  const programDiagnostics = program.getProgramDiagnostics();
  cancellationToken?.throwIfCancellationRequested();
  const syntacticDiagnostics = program.getSyntacticDiagnostics(fileName);
  cancellationToken?.throwIfCancellationRequested();
  const globalDiagnostics = program.getGlobalDiagnostics();
  cancellationToken?.throwIfCancellationRequested();
  const semanticDiagnostics = program.getSemanticDiagnostics(fileName);
  return dedupeDiagnostics([
    ...configDiagnostics,
    ...programDiagnostics,
    ...syntacticDiagnostics,
    ...globalDiagnostics,
    ...semanticDiagnostics,
  ]);
}

/**
 * The diagnostics that belong to the program rather than to any of its files,
 * excluding options diagnostics already returned by `getProgramDiagnostics`.
 */
export function getCheckerGlobalDiagnostics(program: TsgoProgram): TsgoDiagnostic[] {
  const optionsDiagnostics = new Set(program.getProgramDiagnostics().map(diagnosticIdentity));
  return program.getGlobalDiagnostics().filter(d => !optionsDiagnostics.has(diagnosticIdentity(d)));
}

/** "The 'files' list in config file '{0}' is empty." */
const emptyFilesListDiagnosticCode = 18002;

function dedupeDiagnostics(diagnostics: readonly TsgoDiagnostic[]): TsgoDiagnostic[] {
  const byIdentity = new Map<string, TsgoDiagnostic>();
  for (const diagnostic of diagnostics) {
    const identity = diagnosticIdentity(diagnostic);
    const kept = byIdentity.get(identity);
    // re-setting an existing key keeps its place, so this stays in first-seen order
    if (kept == null || detailCount(kept) < detailCount(diagnostic))
      byIdentity.set(identity, diagnostic);
  }
  return [...byIdentity.values()];
}

function diagnosticIdentity(diagnostic: TsgoDiagnostic): string {
  return [diagnostic.fileName ?? "", diagnostic.pos, diagnostic.end, diagnostic.code, diagnostic.category, diagnostic.text].join("\u0000");
}

function detailCount(diagnostic: TsgoDiagnostic): number {
  return (diagnostic.messageChain?.length ?? 0) + (diagnostic.relatedInformation?.length ?? 0);
}

export type {
  FreshableType,
  LanguageService,
  NodeHandle,
  Program,
  ReferencedSymbolEntry as CompilerReferencedSymbolEntry,
  Signature,
  Symbol,
} from "../../../../submodules/typescript-go/packages/typescript/dist/api/sync/api.js";

/** tsgo names the type checker `Checker`. */
export type { Checker as TypeChecker } from "../../../../submodules/typescript-go/packages/typescript/dist/api/sync/api.js";

export type {
  DisplayPart,
  DocumentIdentifier,
  FileSpan,
  FileTextEdits,
  FormatCodeSettings as CompilerFormatCodeSettings,
  OrganizeImportsMode,
  TextEdit,
} from "../../../../submodules/typescript-go/packages/typescript/dist/api/proto.js";

export type QuotePreference = "auto" | "double" | "single";

export interface PseudoBigInt {
  negative: boolean;
  base10Value: string;
}

export type {
  AssertsIdentifierTypePredicate,
  AssertsThisTypePredicate,
  BigIntLiteralType,
  CompletionEntry,
  CompletionEntryLabelDetails,
  CompletionInfo,
  CompletionOptions,
  EmitResult,
  IdentifierTypePredicate,
  InterfaceType,
  // tsgo folds the `GenericType` shape into `InterfaceType`, which already extends `TypeReference`.
  InterfaceType as GenericType,
  IntersectionType,
  JSDocTagInfo,
  LiteralType,
  NumberLiteralType,
  ObjectType,
  StringLiteralType,
  StringMappingType,
  SubstitutionType,
  TemplateLiteralType,
  ThisTypePredicate,
  TupleType,
  TupleTypeReference,
  Type,
  TypeParameter,
  TypePredicate,
  TypePredicateBase,
  TypeReference,
  UnionOrIntersectionType,
  UnionType,
  UniqueESSymbolType,
} from "../../../../submodules/typescript-go/packages/typescript/dist/api/sync/types.js";

export type {
  IterationStatementBase as IterationStatement,
  JSDocTypeBase as JSDocType,
  MemberExpressionBase as MemberExpression,
  MethodSignatureDeclaration as MethodSignature,
  NodeWithTypeArgumentsBase as NodeWithTypeArguments,
  PrimaryExpressionBase as PrimaryExpression,
  PropertySignatureDeclaration as PropertySignature,
  StringLiteralLikeNode as StringLiteralLike,
  UnaryExpressionBase as UnaryExpression,
  UpdateExpressionBase as UpdateExpression,
} from "../../../../submodules/typescript-go/packages/typescript/dist/ast/ast.generated.js";

export type { CommentKind, CommentRange } from "../../../../submodules/typescript-go/packages/typescript/dist/ast/scanner.js";

/*
 * Narrowed node types and unions ts-morph's wrappers depend on.
 */
import type {
  ArrayLiteralExpression,
  AssignmentOperatorToken,
  BinaryExpression,
  BindingPattern,
  CallExpression,
  ConstructorTypeNode,
  Decorator,
  ElementAccessExpression,
  EqualsToken,
  Expression,
  ForInStatement as TsgoForInStatement,
  ForOfStatement as TsgoForOfStatement,
  ForStatement as TsgoForStatement,
  FunctionTypeNode,
  Identifier,
  JSDocParameterTag as TsgoJSDocParameterTag,
  JSDocPropertyTag as TsgoJSDocPropertyTag,
  JSDocTypeExpression,
  JSDocTypeTag as TsgoJSDocTypeTag,
  JsxAttributeName,
  JsxNamespacedName,
  JsxOpeningFragment,
  JsxOpeningLikeElement,
  LeftHandSideExpression,
  LiteralExpression,
  MemberExpressionBase,
  NewExpression,
  NodeWithTypeArgumentsBase,
  ObjectLiteralExpression,
  PrimaryExpressionBase,
  PropertyAccessExpression,
  PropertyName,
  StringLiteral,
  StringLiteralLikeNode,
  SuperExpression as TsgoSuperExpression,
  TaggedTemplateExpression as TsgoTaggedTemplateExpression,
  Token,
  TypeNodeBase,
  UnaryExpressionBase,
  UpdateExpressionBase,
  VariableDeclarationList as TsgoVariableDeclarationList,
  VariableStatement,
} from "../../../../submodules/typescript-go/packages/typescript/dist/ast/ast.generated.js";
import type { EntityNameExpression } from "../../../../submodules/typescript-go/packages/typescript/dist/ast/ast.js";
import type { SyntaxKind as SyntaxKindEnum } from "../../../../submodules/typescript-go/packages/typescript/enums/syntaxKind.js";

export type { ClassLikeDeclaration as ClassLikeDeclarationBase } from "../../../../submodules/typescript-go/packages/typescript/dist/ast/ast.generated.js";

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

export type DeclarationName =
  | PropertyName
  | JsxAttributeName
  | StringLiteralLikeNode
  | ElementAccessExpression
  | BindingPattern
  | EntityNameExpression;

export interface JsxTagNamePropertyAccess extends PropertyAccessExpression {
  readonly expression: Identifier | ThisExpression | JsxTagNamePropertyAccess;
}

export type JsxTagNameExpression = Identifier | ThisExpression | JsxTagNamePropertyAccess | JsxNamespacedName;

export interface PrefixUnaryExpression extends UpdateExpressionBase {
  readonly kind: SyntaxKindEnum.PrefixUnaryExpression;
  readonly operator:
    | SyntaxKindEnum.PlusToken
    | SyntaxKindEnum.MinusToken
    | SyntaxKindEnum.TildeToken
    | SyntaxKindEnum.ExclamationToken
    | SyntaxKindEnum.PlusPlusToken
    | SyntaxKindEnum.MinusMinusToken;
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

/*
 * Language service result shapes.
 */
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
export const ScriptElementKind = {
  unknown: "",
  alias: "alias",
  class: "class",
  constElement: "const",
  constructorImplementationElement: "constructor",
  enumElement: "enum",
  enumMemberElement: "enum member",
  functionElement: "function",
  interfaceElement: "interface",
  letElement: "let",
  memberFunctionElement: "method",
  memberGetAccessorElement: "getter",
  memberSetAccessorElement: "setter",
  memberVariableElement: "property",
  moduleElement: "module",
  parameterElement: "parameter",
  typeElement: "type",
  typeParameterElement: "type parameter",
  variableElement: "var",
} as const;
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

export type { EmitOutput, EmitOutputFile as OutputFile } from "../../../../submodules/typescript-go/packages/typescript/dist/api/sync/types.js";

/** Called for each output file in place of writing it. */
export type WriteFileCallback = (
  fileName: string,
  text: string,
  writeByteOrderMark: boolean,
  onError?: (message: string) => void,
  sourceFiles?: readonly TsgoSourceFile[],
) => void;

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
