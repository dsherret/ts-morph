import { StringUtils, ts } from "@ts-morph/common";
import { Node } from "../../compiler";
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
  readonly #replacingNodes: ts.Node[] | undefined;
  readonly #customMappings?: (newParentNode: ts.Node, newSourceFile: ts.SourceFile) => { currentNode: Node; newNode: ts.Node }[];
  readonly #recurseAncestors: ReadonlySet<ts.Node> | undefined;

  constructor(compilerFactory: CompilerFactory, opts: RangeParentHandlerOptions) {
    this.#straightReplacementNodeHandler = new StraightReplacementNodeHandler(compilerFactory);
    this.#helper = new NodeHandlerHelper(compilerFactory);
    this.#start = opts.start;
    this.#end = opts.end;
    this.#replacingLength = opts.replacingLength;
    this.#replacingNodes = opts.replacingNodes?.map(n => n.compilerNode);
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
    const [currentNodeChildren, newNodeChildren] = this.#helper.getCompilerChildrenAsIterators(currentNode, newNode, newSourceFile);

    // handle any custom mappings
    if (isRoot)
      this.#handleCustomMappings(newNode, newSourceFile);

    // straight-replace unaffected leading children strictly before the edited range
    while (
      !currentNodeChildren.done
      && !newNodeChildren.done
      && currentNodeChildren.peek.kind === newNodeChildren.peek.kind
      && !this.#recurseAncestors?.has(currentNodeChildren.peek)
      && getRealStart(newNodeChildren.peek, newSourceFile) < this.#start
      && getRealEnd(newNodeChildren.peek, newSourceFile) <= this.#start
      && getRealEnd(currentNodeChildren.peek, currentSourceFile) <= this.#start
    ) {
      this.#straightReplace(currentNodeChildren.next(), newNodeChildren.next(), newSourceFile);
    }

    // collect affected new and old children, expanding bounds when edits merge adjacent siblings (ex. JsxText)
    const replacingEnd = this.#start + (this.#replacingLength ?? 0);
    const delta = this.#end - replacingEnd;
    let newRangeEnd = this.#end;
    let oldRangeEnd = replacingEnd;
    const newNodes: ts.Node[] = [];
    const oldNodes: ts.Node[] = [];

    let advanced = true;
    while (advanced) {
      advanced = false;

      while (!newNodeChildren.done) {
        const peek = newNodeChildren.peek;
        const peekStart = getRealStart(peek, newSourceFile);
        const peekEnd = getRealEnd(peek, newSourceFile);
        const isInNewRange = this.#replacingLength != null
          ? peekStart < newRangeEnd || peekEnd <= newRangeEnd
          : peekStart < newRangeEnd;
        if (!isInNewRange)
          break;

        newNodes.push(newNodeChildren.next());
        advanced = true;
        if (peekEnd > newRangeEnd) {
          newRangeEnd = peekEnd;
          oldRangeEnd = Math.max(oldRangeEnd, peekEnd - delta);
        }
      }

      while (!currentNodeChildren.done) {
        const peek = currentNodeChildren.peek;
        const peekStart = getRealStart(peek, currentSourceFile);
        const peekEnd = getRealEnd(peek, currentSourceFile);
        const isInOldRange = this.#replacingLength != null
          ? peekStart < oldRangeEnd || peekEnd <= oldRangeEnd
          : peekStart < oldRangeEnd;
        if (!isInOldRange)
          break;

        oldNodes.push(currentNodeChildren.next());
        advanced = true;
        if (peekEnd > oldRangeEnd) {
          oldRangeEnd = peekEnd;
          newRangeEnd = Math.max(newRangeEnd, peekEnd + delta);
        }
      }
    }

    if (oldNodes.length > 0) {
      // if the new node kinds and the old node kinds are the same, then don't forget the existing nodes
      if (oldNodes.length === newNodes.length && oldNodes.every((node, i) => node.kind === newNodes[i].kind)) {
        for (let i = 0; i < oldNodes.length; i++) {
          if (this.#tryReplaceNode(oldNodes[i]))
            continue;
          if (this.#recurseAncestors?.has(oldNodes[i])) {
            this.#helper.handleForValues(
              { handleNode: (currentChild, newChild, sf) => this.#handleNode(currentChild, newChild, sf, false) },
              oldNodes[i],
              newNodes[i],
              newSourceFile,
            );
            continue;
          }
          const node = this.#compilerFactory.getExistingNodeFromCompilerNode(oldNodes[i]);
          if (node != null) {
            node.forgetDescendants();
            this.#compilerFactory.replaceCompilerNode(oldNodes[i], newNodes[i]);
          }
        }
      } else {
        oldNodes.forEach(node => this.#helper.forgetNodeIfNecessary(node));
      }
    }

    // handle the rest
    while (!currentNodeChildren.done)
      this.#straightReplace(currentNodeChildren.next(), newNodeChildren.next(), newSourceFile);

    // ensure the new children iterator is done too
    if (!newNodeChildren.done)
      throw new Error("Error replacing tree: Should not have children left over.");

    this.#compilerFactory.replaceCompilerNode(currentNode, newNode);
  }

  #handleCustomMappings(newParentNode: ts.Node, newSourceFile: ts.SourceFile) {
    if (this.#customMappings == null)
      return;
    const customMappings = this.#customMappings(newParentNode, newSourceFile);

    for (const mapping of customMappings)
      mapping.currentNode._context.compilerFactory.replaceCompilerNode(mapping.currentNode, mapping.newNode);
  }

  #straightReplace(currentNode: ts.Node, nextNode: ts.Node, newSourceFile: ts.SourceFile) {
    if (!this.#tryReplaceNode(currentNode))
      this.#helper.handleForValues(this.#straightReplacementNodeHandler, currentNode, nextNode, newSourceFile);
  }

  #tryReplaceNode(currentCompilerNode: ts.Node) {
    if (this.#replacingNodes == null || this.#replacingNodes.length === 0)
      return false;
    const index = this.#replacingNodes.indexOf(currentCompilerNode);

    if (index === -1)
      return false;

    this.#replacingNodes.splice(index, 1);
    this.#helper.forgetNodeIfNecessary(currentCompilerNode);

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
  if (node.kind >= ts.SyntaxKind.FirstJSDocNode && node.kind <= ts.SyntaxKind.LastJSDocNode) {
    return getPreviousMatchingPos(
      sourceFile.text,
      node.end,
      charCode => charCode !== CharCodes.ASTERISK && !StringUtils.isWhitespaceCharCode(charCode),
    );
  }

  return node.end;
}
