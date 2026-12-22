import { SyntaxKind, ts } from "@ts-morph/common";
import type { Node, SourceFile } from "../../ast";
import { ExtendedParser, isComment } from "../../ast/utils";

const SYNTAX_KIND_SYNTAX_LIST = SyntaxKind.SyntaxList;
const SYNTAX_KIND_IDENTIFIER = SyntaxKind.Identifier;

type PendingSpanEntries = Map<number, number | Set<number>>;
type ResolvedSpanEntry<T> = { length: number; value: T } | Map<number, T>;
type ResolvedSpanEntries<T> = Map<number, ResolvedSpanEntry<T>>;

/**
 * Tracks deduplicated document and definition spans for a single unmodified state of a SourceFile
 * so live spans can resolve their nodes across modifications without retaining spans on the SourceFile.
 * @internal
 */
export class PreModificationSpanCache {
  #isResolved = false;
  #pendingNodeSpans: PendingSpanEntries | undefined;
  #pendingDeclarationSpans: PendingSpanEntries | undefined;
  #pendingModuleDeclarationSpans: PendingSpanEntries | undefined;
  #resolvedNodes: ResolvedSpanEntries<Node> | undefined;
  #resolvedDeclarations: ResolvedSpanEntries<Node | undefined> | undefined;
  #resolvedModuleDeclarations: ResolvedSpanEntries<Node | undefined> | undefined;

  isResolved() {
    return this.#isResolved;
  }

  trackNodeSpan(start: number, length: number) {
    if (this.#isResolved)
      return;
    if (this.#pendingNodeSpans == null)
      this.#pendingNodeSpans = new Map();
    addPendingSpan(this.#pendingNodeSpans, start, length);
  }

  trackDeclarationSpan(start: number, length: number, isModule: boolean) {
    if (this.#isResolved)
      return;
    if (isModule) {
      if (this.#pendingModuleDeclarationSpans == null)
        this.#pendingModuleDeclarationSpans = new Map();
      addPendingSpan(this.#pendingModuleDeclarationSpans, start, length);
    } else {
      if (this.#pendingDeclarationSpans == null)
        this.#pendingDeclarationSpans = new Map();
      addPendingSpan(this.#pendingDeclarationSpans, start, length);
    }
  }

  resolve(sourceFile: SourceFile) {
    if (this.#isResolved)
      return;
    this.#isResolved = true;

    const pendingNodeSpans = this.#pendingNodeSpans;
    const pendingDeclarationSpans = this.#pendingDeclarationSpans;
    const pendingModuleDeclarationSpans = this.#pendingModuleDeclarationSpans;
    this.#pendingNodeSpans = undefined;
    this.#pendingDeclarationSpans = undefined;
    this.#pendingModuleDeclarationSpans = undefined;

    if (pendingNodeSpans != null) {
      const resolvedNodes: ResolvedSpanEntries<Node> = new Map();
      for (const [start, lengthOrSet] of pendingNodeSpans) {
        if (typeof lengthOrSet === "number")
          setResolvedSpan(resolvedNodes, start, lengthOrSet, findDocumentSpanNode(sourceFile, start, lengthOrSet));
        else {
          for (const length of lengthOrSet)
            setResolvedSpan(resolvedNodes, start, length, findDocumentSpanNode(sourceFile, start, length));
        }
      }
      this.#resolvedNodes = resolvedNodes;
    }

    if (pendingDeclarationSpans != null) {
      const resolvedDeclarations: ResolvedSpanEntries<Node | undefined> = new Map();
      for (const [start, lengthOrSet] of pendingDeclarationSpans) {
        if (typeof lengthOrSet === "number")
          setResolvedSpan(resolvedDeclarations, start, lengthOrSet, findDefinitionDeclarationNode(sourceFile, start, lengthOrSet, false));
        else {
          for (const length of lengthOrSet)
            setResolvedSpan(resolvedDeclarations, start, length, findDefinitionDeclarationNode(sourceFile, start, length, false));
        }
      }
      this.#resolvedDeclarations = resolvedDeclarations;
    }

    if (pendingModuleDeclarationSpans != null) {
      const resolvedModuleDeclarations: ResolvedSpanEntries<Node | undefined> = new Map();
      for (const [start, lengthOrSet] of pendingModuleDeclarationSpans) {
        if (typeof lengthOrSet === "number")
          setResolvedSpan(resolvedModuleDeclarations, start, lengthOrSet, findDefinitionDeclarationNode(sourceFile, start, lengthOrSet, true));
        else {
          for (const length of lengthOrSet)
            setResolvedSpan(resolvedModuleDeclarations, start, length, findDefinitionDeclarationNode(sourceFile, start, length, true));
        }
      }
      this.#resolvedModuleDeclarations = resolvedModuleDeclarations;
    }
  }

  getResolvedNode(start: number, length: number) {
    return getResolvedSpan(this.#resolvedNodes, start, length);
  }

  getResolvedDeclarationNode(start: number, length: number, isModule: boolean) {
    const resolved = isModule ? this.#resolvedModuleDeclarations : this.#resolvedDeclarations;
    return getResolvedSpan(resolved, start, length);
  }
}

/** @internal */
export function findDocumentSpanNode(sourceFile: SourceFile, start: number, width: number): Node {
  // more relaxed getDescendantAtStartWithWidth because the position may be within a string literal
  const compilerSourceFile = sourceFile.compilerNode;
  const targetEnd = start + width;
  let bestNode: ts.Node = compilerSourceFile;
  let foundNode: ts.Node | undefined;
  let nextNode: ts.Node | undefined = compilerSourceFile;

  while (nextNode != null) {
    if (foundNode == null)
      bestNode = nextNode;
    if (nextNode.end === targetEnd && nextNode.getStart(compilerSourceFile) === start)
      bestNode = foundNode = nextNode;
    else if (foundNode != null)
      break; // no need to keep looking

    if (start < nextNode.pos || start >= nextNode.end)
      break;

    nextNode = findChildContainingPosition(ExtendedParser.getCompilerChildren(nextNode, compilerSourceFile), start);
  }

  return bestNode === compilerSourceFile ? sourceFile : sourceFile._getNodeFromCompilerNode(bestNode);
}

/** @internal */
export function findDefinitionDeclarationNode(sourceFile: SourceFile, start: number, length: number, isModule: boolean): Node | undefined {
  const end = start + length;
  if (isModule && start === sourceFile.getStart() && end === sourceFile.getEnd())
    return sourceFile;
  if (start === end)
    return undefined;

  const compilerSourceFile = sourceFile.compilerNode;
  const spanNode = findDefinitionSpanCompilerNode(compilerSourceFile, compilerSourceFile, start, end);
  if (spanNode == null)
    return undefined;

  // the text span is either a declaration name (ex. an identifier or `#prop`) or,
  // for anonymous declarations (ex. `export default function() {}`), the declaration itself
  const parent = spanNode.parent;
  if (parent != null && (spanNode.kind === SYNTAX_KIND_IDENTIFIER || ts.getNameOfDeclaration(parent as ts.Declaration) === spanNode))
    return sourceFile._getNodeFromCompilerNode(parent);
  return sourceFile._getNodeFromCompilerNode(spanNode);
}

function findChildContainingPosition(children: readonly ts.Node[], pos: number): ts.Node | undefined {
  const len = children.length;
  if (len === 0)
    return undefined;

  if (len <= 6) {
    for (let i = 0; i < len; i++) {
      const child = children[i];
      if (pos >= child.pos && pos < child.end)
        return child;
    }
    return undefined;
  }

  // children are ordered by end position (comments and JSDoc nodes may have a larger pos than a following sibling)
  let low = 0;
  let high = len;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (children[mid].end <= pos)
      low = mid + 1;
    else
      high = mid;
  }

  for (let i = low; i < len; i++) {
    const child = children[i];
    if (pos >= child.pos)
      return child;
  }
  return undefined;
}

function findDefinitionSpanCompilerNode(node: ts.Node, compilerSourceFile: ts.SourceFile, start: number, end: number): ts.Node | undefined {
  const children = ExtendedParser.getCompilerChildren(node, compilerSourceFile);
  const len = children.length;
  if (len === 0)
    return undefined;

  let i = len > 6 ? findFirstChildIndexWithEndAtLeast(children, end) : 0;
  for (; i < len; i++) {
    const child = children[i];
    if (child.end >= end && child.pos <= start) {
      const inner = findDefinitionSpanCompilerNode(child, compilerSourceFile, start, end);
      if (inner != null)
        return inner;
      if (child.kind !== SYNTAX_KIND_SYNTAX_LIST && !isComment(child) && child.end === end && child.getStart(compilerSourceFile) === start)
        return child;
    }
  }

  return undefined;
}

function findFirstChildIndexWithEndAtLeast(children: readonly ts.Node[], end: number): number {
  let low = 0;
  let high = children.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (children[mid].end < end)
      low = mid + 1;
    else
      high = mid;
  }
  return low;
}

function addPendingSpan(pending: PendingSpanEntries, start: number, length: number) {
  const existing = pending.get(start);
  if (existing == null)
    pending.set(start, length);
  else if (typeof existing === "number") {
    if (existing !== length)
      pending.set(start, new Set([existing, length]));
  } else {
    existing.add(length);
  }
}

function getResolvedSpan<T>(resolved: ResolvedSpanEntries<T> | undefined, start: number, length: number): T | undefined {
  const entry = resolved?.get(start);
  if (entry == null)
    return undefined;
  if (entry instanceof Map)
    return entry.get(length);
  return entry.length === length ? entry.value : undefined;
}

function setResolvedSpan<T>(resolved: ResolvedSpanEntries<T>, start: number, length: number, value: T) {
  const existing = resolved.get(start);
  if (existing == null)
    resolved.set(start, { length, value });
  else if (existing instanceof Map)
    existing.set(length, value);
  else if (existing.length === length)
    existing.value = value;
  else {
    const byLength = new Map<number, T>();
    byLength.set(existing.length, existing.value);
    byLength.set(length, value);
    resolved.set(start, byLength);
  }
}
