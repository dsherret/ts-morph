import { errors, SyntaxKind, ts } from "@ts-morph/common";
import { Node } from "../../compiler";
import { isComment } from "../../compiler/ast/utils";
import { CompilerFactory } from "../../factories";
import { NodeHandler } from "./NodeHandler";
import { NodeHandlerHelper } from "./NodeHandlerHelper";
import { StraightReplacementNodeHandler } from "./StraightReplacementNodeHandler";

export interface ChangeChildOrderParentHandlerOptions {
  oldIndex: number;
  newIndex: number;
  isCommaSeparated?: boolean;
}

/**
 * Node handler for dealing with a parent who has a child that will change order.
 */
export class ChangeChildOrderParentHandler implements NodeHandler {
  readonly #compilerFactory: CompilerFactory;
  readonly #straightReplacementNodeHandler: NodeHandler;
  readonly #helper: NodeHandlerHelper;
  readonly #oldIndex: number;
  readonly #newIndex: number;
  readonly #isCommaSeparated: boolean;

  constructor(compilerFactory: CompilerFactory, opts: ChangeChildOrderParentHandlerOptions) {
    this.#straightReplacementNodeHandler = new StraightReplacementNodeHandler(compilerFactory);
    this.#helper = new NodeHandlerHelper(compilerFactory);
    this.#oldIndex = opts.oldIndex;
    this.#newIndex = opts.newIndex;
    this.#isCommaSeparated = opts.isCommaSeparated ?? false;
    this.#compilerFactory = compilerFactory;
  }

  handleNode(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile) {
    const [currentChildren, newChildren] = this.#helper.getCompilerChildren(currentNode, newNode, newSourceFile);

    if (this.#isCommaSeparated) {
      this.#handleReorderedChildren(
        currentNode,
        currentChildren.filter(c => c.kind !== SyntaxKind.CommaToken),
        newChildren.filter(c => c.kind !== SyntaxKind.CommaToken),
        newSourceFile,
      );
      this.#handleCommaTokens(currentChildren, newChildren, newSourceFile);
    } else {
      this.#handleReorderedChildren(currentNode, currentChildren, newChildren, newSourceFile);
    }

    // trailing `/** ... */` comments at EOF attach to SourceFile#endOfFileToken as JSDoc
    if (currentNode.compilerNode.parent?.kind === SyntaxKind.SourceFile) {
      const currentEof = currentNode._sourceFile.compilerNode.endOfFileToken;
      const wrappedEof = this.#compilerFactory.getExistingNodeFromCompilerNode(currentEof);
      if (wrappedEof != null && wrappedEof._hasWrappedChildren())
        this.#handleRealChildWithPossibleJsDocShift(currentEof, newSourceFile.endOfFileToken, newSourceFile);
    }

    this.#compilerFactory.replaceCompilerNode(currentNode, newNode);
  }

  #handleReorderedChildren(currentNode: Node, currentItems: readonly ts.Node[], newItems: readonly ts.Node[], newSourceFile: ts.SourceFile) {
    const expectedOrder = this.#getChildrenInNewOrder(currentItems);
    const { realChildren: expectedRealChildren, commentBuckets: expectedCommentBuckets } = partitionChildren(expectedOrder);
    const { realChildren: newRealChildren, commentBuckets: newCommentBuckets } = partitionChildren(newItems);

    errors.throwIfNotEqual(newRealChildren.length, expectedRealChildren.length, "New children length should match the old children length.");

    for (let i = 0; i < newRealChildren.length; i++)
      this.#handleRealChildWithPossibleJsDocShift(expectedRealChildren[i], newRealChildren[i], newSourceFile);

    const currentSourceFile = currentNode._sourceFile.compilerNode;
    for (let k = 0; k < expectedCommentBuckets.length; k++)
      this.#reconcileCommentBucket(expectedCommentBuckets[k], newCommentBuckets[k], currentSourceFile, newSourceFile);
  }

  #reconcileCommentBucket(
    expectedBucket: readonly ts.Node[],
    newBucket: readonly ts.Node[],
    currentSourceFile: ts.SourceFile,
    newSourceFile: ts.SourceFile,
  ) {
    if (
      expectedBucket.length === newBucket.length
      && expectedBucket.every((comment, i) => comment.kind === newBucket[i].kind && comment.getText(currentSourceFile) === newBucket[i].getText(newSourceFile))
    ) {
      for (let i = 0; i < newBucket.length; i++)
        this.#helper.handleForValues(this.#straightReplacementNodeHandler, expectedBucket[i], newBucket[i], newSourceFile);
      return;
    }

    // comment node boundaries can shift when comments move into or out of the trailing region of a list
    // (for example, a trailing `/** ... */` comment moving ahead of a node attaches as JSDoc)
    let newCommentIndex = 0;
    for (const currentComment of expectedBucket) {
      const currentText = currentComment.getText(currentSourceFile);
      let matchIndex = -1;
      for (let i = newCommentIndex; i < newBucket.length; i++) {
        if (newBucket[i].kind === currentComment.kind && newBucket[i].getText(newSourceFile) === currentText) {
          matchIndex = i;
          break;
        }
      }
      if (matchIndex !== -1) {
        this.#helper.handleForValues(this.#straightReplacementNodeHandler, currentComment, newBucket[matchIndex], newSourceFile);
        newCommentIndex = matchIndex + 1;
      } else {
        this.#helper.forgetNodeIfNecessary(currentComment);
      }
    }
  }

  #handleRealChildWithPossibleJsDocShift(currentCompilerNode: ts.Node, newCompilerNode: ts.Node, newSourceFile: ts.SourceFile) {
    const currentChild = this.#compilerFactory.getExistingNodeFromCompilerNode(currentCompilerNode);
    if (currentChild == null || !currentChild._hasWrappedChildren() || currentChild.getKind() !== newCompilerNode.kind) {
      this.#helper.handleForValues(this.#straightReplacementNodeHandler, currentCompilerNode, newCompilerNode, newSourceFile);
      return;
    }

    const [oldChildren, newChildren] = this.#helper.getChildrenFast(currentChild, newCompilerNode, newSourceFile);
    const oldJsDocCount = countLeadingJsDocs(oldChildren);
    const newJsDocCount = countLeadingJsDocs(newChildren);

    const currentSourceFile = currentChild._sourceFile.compilerNode;
    if (oldJsDocCount === newJsDocCount && areLeadingJsDocsMatching(oldChildren, newChildren, oldJsDocCount, currentSourceFile, newSourceFile)) {
      this.#helper.handleForValues(this.#straightReplacementNodeHandler, currentCompilerNode, newCompilerNode, newSourceFile);
      return;
    }

    const oldRestCount = oldChildren.length - oldJsDocCount;
    const newRestCount = newChildren.length - newJsDocCount;
    errors.throwIfNotEqual(newRestCount, oldRestCount, "New children length should match the old children length.");

    // match from the tail so prepending a duplicate-text JSDoc preserves the existing JSDoc's identity
    const matchedNewJsDocIndices = new Set<number>();
    for (let i = oldJsDocCount - 1; i >= 0; i--) {
      const oldJsDoc = oldChildren[i];
      const oldText = oldJsDoc.getText(currentSourceFile);
      let matchIndex = -1;
      for (let j = newJsDocCount - 1; j >= 0; j--) {
        if (!matchedNewJsDocIndices.has(j) && newChildren[j].getText(newSourceFile) === oldText) {
          matchIndex = j;
          break;
        }
      }
      if (matchIndex !== -1) {
        matchedNewJsDocIndices.add(matchIndex);
        this.#helper.handleForValues(this.#straightReplacementNodeHandler, oldJsDoc, newChildren[matchIndex], newSourceFile);
      } else {
        this.#helper.forgetNodeIfNecessary(oldJsDoc);
      }
    }

    for (let i = 0; i < oldRestCount; i++) {
      this.#helper.handleForValues(
        this.#straightReplacementNodeHandler,
        oldChildren[oldJsDocCount + i],
        newChildren[newJsDocCount + i],
        newSourceFile,
      );
    }

    this.#compilerFactory.replaceCompilerNode(currentChild, newCompilerNode);
  }

  #handleCommaTokens(currentChildren: readonly ts.Node[], newChildren: readonly ts.Node[], newSourceFile: ts.SourceFile) {
    const currentCommas = currentChildren.filter(c => c.kind === SyntaxKind.CommaToken);
    const newCommas = newChildren.filter(c => c.kind === SyntaxKind.CommaToken);
    const sharedCommaCount = Math.min(currentCommas.length, newCommas.length);
    for (let i = 0; i < sharedCommaCount; i++)
      this.#helper.handleForValues(this.#straightReplacementNodeHandler, currentCommas[i], newCommas[i], newSourceFile);
    for (let i = sharedCommaCount; i < currentCommas.length; i++)
      this.#helper.forgetNodeIfNecessary(currentCommas[i]);
  }

  #getChildrenInNewOrder(children: readonly ts.Node[]) {
    const result = [...children];
    const movingNode = result.splice(this.#oldIndex, 1)[0];
    result.splice(this.#newIndex, 0, movingNode);
    return result;
  }
}

function partitionChildren(items: readonly ts.Node[]) {
  const realChildren: ts.Node[] = [];
  const commentBuckets: ts.Node[][] = [[]];
  for (const item of items) {
    if (isComment(item))
      commentBuckets[commentBuckets.length - 1].push(item);
    else {
      realChildren.push(item);
      commentBuckets.push([]);
    }
  }
  return { realChildren, commentBuckets };
}

function countLeadingJsDocs(children: readonly ts.Node[]) {
  let count = 0;
  while (count < children.length && children[count].kind === SyntaxKind.JSDoc)
    count++;
  return count;
}

function areLeadingJsDocsMatching(
  oldChildren: readonly ts.Node[],
  newChildren: readonly ts.Node[],
  count: number,
  currentSourceFile: ts.SourceFile,
  newSourceFile: ts.SourceFile,
) {
  for (let i = 0; i < count; i++) {
    if (oldChildren[i].getText(currentSourceFile) !== newChildren[i].getText(newSourceFile))
      return false;
  }
  return true;
}
