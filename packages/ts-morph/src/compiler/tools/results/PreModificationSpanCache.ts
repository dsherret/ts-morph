import { SyntaxKind, ts } from "@ts-morph/common";
import type { Node, SourceFile } from "../../ast";
import { ExtendedParser, isComment } from "../../ast/utils";

type PendingSpanEntries = Map<number, number | Set<number>>;
type ResolvedSpanEntries<T> = Map<number, Map<number, T>>;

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
      forEachPendingSpan(pendingNodeSpans, (start, length) => {
        setResolvedSpan(resolvedNodes, start, length, findDocumentSpanNode(sourceFile, start, length));
      });
      this.#resolvedNodes = resolvedNodes;
    }

    if (pendingDeclarationSpans != null) {
      const resolvedDeclarations: ResolvedSpanEntries<Node | undefined> = new Map();
      forEachPendingSpan(pendingDeclarationSpans, (start, length) => {
        setResolvedSpan(resolvedDeclarations, start, length, findDefinitionDeclarationNode(sourceFile, start, length, false));
      });
      this.#resolvedDeclarations = resolvedDeclarations;
    }

    if (pendingModuleDeclarationSpans != null) {
      const resolvedModuleDeclarations: ResolvedSpanEntries<Node | undefined> = new Map();
      forEachPendingSpan(pendingModuleDeclarationSpans, (start, length) => {
        setResolvedSpan(resolvedModuleDeclarations, start, length, findDefinitionDeclarationNode(sourceFile, start, length, true));
      });
      this.#resolvedModuleDeclarations = resolvedModuleDeclarations;
    }
  }

  getResolvedNode(start: number, length: number) {
    return this.#resolvedNodes?.get(start)?.get(length);
  }

  getResolvedDeclarationNode(start: number, length: number, isModule: boolean) {
    const resolved = isModule ? this.#resolvedModuleDeclarations : this.#resolvedDeclarations;
    return resolved?.get(start)?.get(length);
  }
}

/** @internal */
export function findDocumentSpanNode(sourceFile: SourceFile, start: number, width: number): Node {
  // more relaxed getDescendantAtStartWithWidth because the position may be within a string literal
  let bestNode: Node | undefined;

  sourceFile._context.compilerFactory.forgetNodesCreatedInBlockInternal(remember => {
    let foundNode: Node | undefined;
    let nextNode: Node | undefined = sourceFile;

    while (nextNode != null) {
      if (foundNode == null)
        bestNode = nextNode;
      if (nextNode.getStart() === start && nextNode.getWidth() === width)
        bestNode = foundNode = nextNode;
      else if (foundNode != null)
        break; // no need to keep looking
      nextNode = nextNode.getChildAtPos(start);
    }

    if (bestNode != null)
      remember(bestNode);
  });

  return bestNode!;
}

/** @internal */
export function findDefinitionDeclarationNode(sourceFile: SourceFile, start: number, length: number, isModule: boolean): Node | undefined {
  const end = start + length;
  if (isModule && start === sourceFile.getStart() && end === sourceFile.getEnd())
    return sourceFile;
  if (start === end)
    return undefined;

  const compilerSourceFile = sourceFile.compilerNode;
  const spanNode = findNode(compilerSourceFile);
  if (spanNode == null)
    return undefined;

  // the text span is either a declaration name (ex. an identifier or `#prop`) or,
  // for anonymous declarations (ex. `export default function() {}`), the declaration itself
  const parent = spanNode.parent;
  if (parent != null && (spanNode.kind === SyntaxKind.Identifier || ts.getNameOfDeclaration(parent as ts.Declaration) === spanNode))
    return sourceFile._getNodeFromCompilerNode(parent);
  return sourceFile._getNodeFromCompilerNode(spanNode);

  function findNode(node: ts.Node): ts.Node | undefined {
    for (const child of ExtendedParser.getCompilerChildren(node, compilerSourceFile)) {
      if (child.pos <= start && child.end >= end) {
        const inner = findNode(child);
        if (inner != null)
          return inner;
        if (child.kind !== SyntaxKind.SyntaxList && !isComment(child) && child.getStart(compilerSourceFile) === start && child.end === end)
          return child;
      }
    }

    return undefined;
  }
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

function forEachPendingSpan(pending: PendingSpanEntries, action: (start: number, length: number) => void) {
  for (const [start, lengthOrSet] of pending) {
    if (typeof lengthOrSet === "number")
      action(start, lengthOrSet);
    else {
      for (const length of lengthOrSet)
        action(start, length);
    }
  }
}

function setResolvedSpan<T>(resolved: ResolvedSpanEntries<T>, start: number, length: number, value: T) {
  let byLength = resolved.get(start);
  if (byLength == null) {
    byLength = new Map();
    resolved.set(start, byLength);
  }
  byLength.set(length, value);
}
