import { errors, StringUtils, ts } from "@ts-morph/common";
import { Node } from "../../compiler";
import { ExtendedParser } from "../../compiler/ast/utils";
import { CompilerFactory } from "../../factories";
import { CharCodes } from "../../utils";
import { getPreviousMatchingPos } from "../textSeek";
import { NodeHandler } from "./NodeHandler";
import { NodeHandlerHelper } from "./NodeHandlerHelper";
import { StraightReplacementNodeHandler } from "./StraightReplacementNodeHandler";

export interface RangeParentHandlerOptions {
  start: number;
  end: number;
  replacingLength?: number;
  replacingNodes?: Node[];
  customMappings?: (newParentNode: ts.Node, newSourceFile: ts.SourceFile) => { currentNode: Node; newNode: ts.Node }[];
  recurseAncestors?: ReadonlySet<ts.Node>;
}

/**
 * Handler for deailing with a parent that is going to have a child replaced based on the range.
 */
export class RangeParentHandler implements NodeHandler {
  readonly #compilerFactory: CompilerFactory;
  readonly #straightReplacementNodeHandler: StraightReplacementNodeHandler;
  readonly #helper: NodeHandlerHelper;
  readonly #start: number;
  readonly #end: number;
  readonly #replacingLength: number | undefined;
  #singleReplacingNode: ts.Node | undefined;
  readonly #replacingNodes: Set<ts.Node> | undefined;
  readonly #customMappings?: (newParentNode: ts.Node, newSourceFile: ts.SourceFile) => { currentNode: Node; newNode: ts.Node }[];
  readonly #recurseAncestors: ReadonlySet<ts.Node> | undefined;
  #nestedHandler: NodeHandler | undefined;

  constructor(compilerFactory: CompilerFactory, opts: RangeParentHandlerOptions) {
    this.#helper = new NodeHandlerHelper(compilerFactory);
    this.#straightReplacementNodeHandler = new StraightReplacementNodeHandler(compilerFactory, this.#helper);
    this.#start = opts.start;
    this.#end = opts.end;
    this.#replacingLength = opts.replacingLength;
    const replacingNodes = opts.replacingNodes;
    if (replacingNodes != null && replacingNodes.length > 0) {
      if (replacingNodes.length === 1)
        this.#singleReplacingNode = replacingNodes[0].compilerNode;
      else {
        const set = new Set<ts.Node>();
        for (let i = 0; i < replacingNodes.length; i++)
          set.add(replacingNodes[i].compilerNode);
        this.#replacingNodes = set;
      }
    }
    this.#customMappings = opts.customMappings;
    this.#recurseAncestors = opts.recurseAncestors;
    this.#compilerFactory = compilerFactory;
  }

  handleNode(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile) {
    this.#handleNode(currentNode, newNode, newSourceFile, true);
  }

  #handleNode(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile, isRoot: boolean) {
    // todo: decide whether to use forEachChild or forEachKind here (might be hard with custom mappings)
    const currentSourceFile = currentNode._sourceFile.compilerNode;
    const currentChildren = ExtendedParser.getCompilerChildren(currentNode.compilerNode, currentSourceFile);
    const newChildren = ExtendedParser.getCompilerChildren(newNode, newSourceFile);
    const currentLen = currentChildren.length;
    const newLen = newChildren.length;
    const start = this.#start;
    const recurseAncestors = this.#recurseAncestors;
    let currentIndex = 0;
    let newIndex = 0;

    // handle any custom mappings
    if (isRoot)
      this.#handleCustomMappings(newNode, newSourceFile);

    // straight-replace unaffected leading children strictly before the edited range
    while (currentIndex < currentLen && newIndex < newLen) {
      const currentChild = currentChildren[currentIndex];
      const newChild = newChildren[newIndex];
      if (currentChild.kind !== newChild.kind)
        break;
      if (recurseAncestors != null && recurseAncestors.has(currentChild))
        break;
      // when end < start, getRealStart <= end < start and getRealEnd <= end < start without scanning trivia
      if (newChild.end >= start) {
        if (getRealStart(newChild, newSourceFile) >= start || getRealEnd(newChild, newSourceFile) > start)
          break;
      }
      if (currentChild.end > start && getRealEnd(currentChild, currentSourceFile) > start)
        break;

      currentIndex++;
      newIndex++;
      this.#straightReplace(currentChild, newChild, currentSourceFile, newSourceFile);
    }

    // collect affected new and old children, expanding bounds when edits merge adjacent siblings (ex. JsxText)
    const hasReplacingLength = this.#replacingLength != null;
    const replacingEnd = start + (this.#replacingLength ?? 0);
    const delta = this.#end - replacingEnd;
    let newRangeEnd = this.#end;
    let oldRangeEnd = replacingEnd;
    const oldStartIndex = currentIndex;
    const newStartIndex = newIndex;

    let advanced = true;
    while (advanced) {
      advanced = false;

      while (newIndex < newLen) {
        const peek = newChildren[newIndex];
        if (hasReplacingLength ? peek.pos > newRangeEnd : peek.pos >= newRangeEnd)
          break;
        const peekStart = getRealStart(peek, newSourceFile);
        const peekEnd = getRealEnd(peek, newSourceFile);
        const isInNewRange = hasReplacingLength
          ? peekStart < newRangeEnd || peekEnd <= newRangeEnd
          : peekStart < newRangeEnd;
        if (!isInNewRange)
          break;

        newIndex++;
        advanced = true;
        if (peekEnd > newRangeEnd) {
          newRangeEnd = peekEnd;
          oldRangeEnd = Math.max(oldRangeEnd, peekEnd - delta);
        }
      }

      while (currentIndex < currentLen) {
        const peek = currentChildren[currentIndex];
        if (hasReplacingLength ? peek.pos > oldRangeEnd : peek.pos >= oldRangeEnd)
          break;
        const peekStart = getRealStart(peek, currentSourceFile);
        const peekEnd = getRealEnd(peek, currentSourceFile);
        const isInOldRange = hasReplacingLength
          ? peekStart < oldRangeEnd || peekEnd <= oldRangeEnd
          : peekStart < oldRangeEnd;
        if (!isInOldRange)
          break;

        currentIndex++;
        advanced = true;
        if (peekEnd > oldRangeEnd) {
          oldRangeEnd = peekEnd;
          newRangeEnd = Math.max(newRangeEnd, peekEnd + delta);
        }
      }
    }

    const oldCount = currentIndex - oldStartIndex;
    const newCount = newIndex - newStartIndex;
    if (oldCount > 0) {
      // if the new node kinds and the old node kinds are the same, then don't forget the existing nodes
      let kindsMatch = oldCount === newCount;
      if (kindsMatch) {
        for (let i = 0; i < oldCount; i++) {
          if (currentChildren[oldStartIndex + i].kind !== newChildren[newStartIndex + i].kind) {
            kindsMatch = false;
            break;
          }
        }
      }

      if (kindsMatch) {
        for (let i = 0; i < oldCount; i++) {
          const oldChild = currentChildren[oldStartIndex + i];
          const newChild = newChildren[newStartIndex + i];
          if (this.#tryReplaceNode(oldChild, currentSourceFile))
            continue;
          if (recurseAncestors != null && recurseAncestors.has(oldChild)) {
            this.#helper.handleForValues(
              this.#getNestedHandler(),
              oldChild,
              newChild,
              newSourceFile,
              currentSourceFile,
            );
            continue;
          }
          const node = this.#compilerFactory.getExistingNodeFromCompilerNode(oldChild);
          if (node != null) {
            node.forgetDescendants();
            this.#compilerFactory.replaceCompilerNode(node, newChild);
          } else if (oldChild.kind === ts.SyntaxKind.SyntaxList) {
            this.#helper.forgetUnwrappedSyntaxList(oldChild as ts.SyntaxList, currentSourceFile);
          }
        }
      } else {
        for (let i = 0; i < oldCount; i++)
          this.#helper.forgetNodeIfNecessary(currentChildren[oldStartIndex + i], currentSourceFile);
      }
    }

    // handle the rest
    while (currentIndex < currentLen) {
      if (newIndex >= newLen)
        throw new errors.InvalidOperationError("Cannot get the next when at the end of the iterator.");
      this.#straightReplace(currentChildren[currentIndex++], newChildren[newIndex++], currentSourceFile, newSourceFile);
    }

    // ensure all new children were handled too
    if (newIndex < newLen)
      throw new Error("Error replacing tree: Should not have children left over.");

    this.#compilerFactory.replaceCompilerNode(currentNode, newNode);
  }

  #getNestedHandler() {
    return this.#nestedHandler ?? (this.#nestedHandler = {
      handleNode: (currentChild, newChild, sf) => this.#handleNode(currentChild, newChild, sf, false),
    });
  }

  #handleCustomMappings(newParentNode: ts.Node, newSourceFile: ts.SourceFile) {
    if (this.#customMappings == null)
      return;
    const customMappings = this.#customMappings(newParentNode, newSourceFile);

    for (const mapping of customMappings)
      mapping.currentNode._context.compilerFactory.replaceCompilerNode(mapping.currentNode, mapping.newNode);
  }

  #straightReplace(currentNode: ts.Node, nextNode: ts.Node, currentSourceFile: ts.SourceFile, newSourceFile: ts.SourceFile) {
    if (!this.#tryReplaceNode(currentNode, currentSourceFile))
      this.#straightReplacementNodeHandler.handleCompilerNode(currentNode, nextNode, currentSourceFile, newSourceFile);
  }

  #tryReplaceNode(currentCompilerNode: ts.Node, currentSourceFile: ts.SourceFile) {
    if (this.#singleReplacingNode != null) {
      if (currentCompilerNode !== this.#singleReplacingNode)
        return false;
      this.#singleReplacingNode = undefined;
      this.#helper.forgetNodeIfNecessary(currentCompilerNode, currentSourceFile);
      return true;
    }

    if (this.#replacingNodes == null || this.#replacingNodes.size === 0)
      return false;
    if (!this.#replacingNodes.delete(currentCompilerNode))
      return false;

    this.#helper.forgetNodeIfNecessary(currentCompilerNode, currentSourceFile);
    return true;
  }
}

// JsxText owns leading whitespace and comment-like text, which getStart() skips as trivia
function getRealStart(node: ts.Node, sourceFile: ts.SourceFile) {
  if (node.kind === ts.SyntaxKind.JsxText)
    return node.pos;
  return node.getStart(sourceFile);
}

// this is sadly necessary due to TS issue #35455 where a JSDocTag node's end will not actually be the end
export function getRealEnd(node: ts.Node, sourceFile: ts.SourceFile) {
  if (node.kind >= ts.SyntaxKind.FirstJSDocNode && node.kind <= ts.SyntaxKind.LastJSDocNode)
    return getPreviousMatchingPos(sourceFile.text, node.end, isNotAsteriskOrWhitespace);

  return node.end;
}

function isNotAsteriskOrWhitespace(charCode: number) {
  return charCode !== CharCodes.ASTERISK && !StringUtils.isWhitespaceCharCode(charCode);
}
