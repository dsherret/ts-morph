import { errors, SyntaxKind, ts } from "@ts-morph/common";
import { Node } from "../../compiler";
import { ExtendedParser, isComment } from "../../compiler/ast/utils";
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
    this.#helper = new NodeHandlerHelper(compilerFactory);
    this.#straightReplacementNodeHandler = new StraightReplacementNodeHandler(compilerFactory, this.#helper);
    this.#oldIndex = opts.oldIndex;
    this.#newIndex = opts.newIndex;
    this.#isCommaSeparated = opts.isCommaSeparated ?? false;
    this.#compilerFactory = compilerFactory;
  }

  handleNode(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile) {
    const currentSourceFile = currentNode._sourceFile.compilerNode;
    const currentChildren = ExtendedParser.getCompilerChildren(currentNode.compilerNode, currentSourceFile);
    const newChildren = ExtendedParser.getCompilerChildren(newNode, newSourceFile);

    if (this.#isCommaSeparated) {
      this.#handleReorderedChildren(currentSourceFile, currentChildren, newChildren, true, newSourceFile);
      this.#handleCommaTokens(currentChildren, newChildren, currentSourceFile, newSourceFile);
    } else {
      this.#handleReorderedChildren(currentSourceFile, currentChildren, newChildren, false, newSourceFile);
    }

    // trailing `/** ... */` comments at EOF attach to SourceFile#endOfFileToken as JSDoc
    if (currentNode.compilerNode.parent?.kind === SyntaxKind.SourceFile) {
      const currentEof = currentSourceFile.endOfFileToken;
      const wrappedEof = this.#compilerFactory.getExistingNodeFromCompilerNode(currentEof);
      if (wrappedEof != null && wrappedEof._hasWrappedChildren())
        this.#handleRealChildWithPossibleJsDocShift(currentEof, newSourceFile.endOfFileToken, currentSourceFile, newSourceFile);
    }

    this.#compilerFactory.replaceCompilerNode(currentNode, newNode);
  }

  #handleReorderedChildren(
    currentSourceFile: ts.SourceFile,
    currentItems: readonly ts.Node[],
    newItems: readonly ts.Node[],
    skipCommas: boolean,
    newSourceFile: ts.SourceFile,
  ) {
    const expectedOrder = this.#getChildrenInNewOrder(currentItems, skipCommas);
    const { realChildren: expectedRealChildren, commentBuckets: expectedCommentBuckets } = partitionChildren(expectedOrder, false);
    const { realChildren: newRealChildren, commentBuckets: newCommentBuckets } = partitionChildren(newItems, skipCommas);

    errors.throwIfNotEqual(newRealChildren.length, expectedRealChildren.length, "New children length should match the old children length.");

    for (let i = 0; i < newRealChildren.length; i++)
      this.#handleRealChildWithPossibleJsDocShift(expectedRealChildren[i], newRealChildren[i], currentSourceFile, newSourceFile);

    if (expectedCommentBuckets != null) {
      const bucketCount = expectedRealChildren.length + 1;
      for (let k = 0; k < bucketCount; k++) {
        const expectedBucket = expectedCommentBuckets[k];
        if (expectedBucket == null)
          continue;
        this.#reconcileCommentBucket(expectedBucket, newCommentBuckets?.[k], currentSourceFile, newSourceFile);
      }
    }
  }

  #reconcileCommentBucket(
    expectedBucket: readonly ts.Node[],
    newBucket: readonly ts.Node[] | undefined,
    currentSourceFile: ts.SourceFile,
    newSourceFile: ts.SourceFile,
  ) {
    if (newBucket == null || newBucket.length === 0) {
      for (let i = 0; i < expectedBucket.length; i++)
        this.#helper.forgetNodeIfNecessary(expectedBucket[i], currentSourceFile);
      return;
    }

    if (areCommentBucketsEqual(expectedBucket, newBucket, currentSourceFile, newSourceFile)) {
      for (let i = 0; i < newBucket.length; i++)
        this.#helper.handleForValues(this.#straightReplacementNodeHandler, expectedBucket[i], newBucket[i], newSourceFile, currentSourceFile);
      return;
    }

    // comment node boundaries can shift when comments move into or out of the trailing region of a list
    // (for example, a trailing `/** ... */` comment moving ahead of a node attaches as JSDoc)
    let newCommentIndex = 0;
    for (let j = 0; j < expectedBucket.length; j++) {
      const currentComment = expectedBucket[j];
      const currentText = currentComment.getText(currentSourceFile);
      let matchIndex = -1;
      for (let i = newCommentIndex; i < newBucket.length; i++) {
        if (newBucket[i].kind === currentComment.kind && newBucket[i].getText(newSourceFile) === currentText) {
          matchIndex = i;
          break;
        }
      }
      if (matchIndex !== -1) {
        this.#helper.handleForValues(this.#straightReplacementNodeHandler, currentComment, newBucket[matchIndex], newSourceFile, currentSourceFile);
        newCommentIndex = matchIndex + 1;
      } else {
        this.#helper.forgetNodeIfNecessary(currentComment, currentSourceFile);
      }
    }
  }

  #handleRealChildWithPossibleJsDocShift(
    currentCompilerNode: ts.Node,
    newCompilerNode: ts.Node,
    currentSourceFile: ts.SourceFile,
    newSourceFile: ts.SourceFile,
  ) {
    const currentChild = this.#compilerFactory.getExistingNodeFromCompilerNode(currentCompilerNode);
    if (currentChild == null || !currentChild._hasWrappedChildren() || currentChild.getKind() !== newCompilerNode.kind) {
      this.#helper.handleForValues(this.#straightReplacementNodeHandler, currentCompilerNode, newCompilerNode, newSourceFile, currentSourceFile);
      return;
    }

    const oldChildren = ExtendedParser.hasParsedTokens(currentCompilerNode)
      ? ExtendedParser.getCompilerChildren(currentCompilerNode, currentSourceFile)
      : ExtendedParser.getCompilerForEachChildrenWithJsDoc(currentCompilerNode, currentSourceFile);
    const newChildren = ExtendedParser.hasParsedTokens(currentCompilerNode)
      ? ExtendedParser.getCompilerChildren(newCompilerNode, newSourceFile)
      : ExtendedParser.getCompilerForEachChildrenWithJsDoc(newCompilerNode, newSourceFile);
    const oldJsDocCount = countLeadingJsDocs(oldChildren);
    const newJsDocCount = countLeadingJsDocs(newChildren);

    if (oldJsDocCount === newJsDocCount && areLeadingJsDocsMatching(oldChildren, newChildren, oldJsDocCount, currentSourceFile, newSourceFile)) {
      if (oldChildren.length !== newChildren.length) {
        throw new Error(
          `Error replacing tree: The children of the old and new trees were expected to have the `
            + `same count (${oldChildren.length}:${newChildren.length}).`,
        );
      }
      for (let i = 0; i < oldChildren.length; i++)
        this.#helper.handleForValues(this.#straightReplacementNodeHandler, oldChildren[i], newChildren[i], newSourceFile, currentSourceFile);
      this.#compilerFactory.replaceCompilerNode(currentChild, newCompilerNode);
      return;
    }

    const oldRestCount = oldChildren.length - oldJsDocCount;
    const newRestCount = newChildren.length - newJsDocCount;
    errors.throwIfNotEqual(newRestCount, oldRestCount, "New children length should match the old children length.");

    // match from the tail so prepending a duplicate-text JSDoc preserves the existing JSDoc's identity
    let matchedNewJsDocIndices: Set<number> | undefined;
    for (let i = oldJsDocCount - 1; i >= 0; i--) {
      const oldJsDoc = oldChildren[i];
      const oldText = oldJsDoc.getText(currentSourceFile);
      let matchIndex = -1;
      for (let j = newJsDocCount - 1; j >= 0; j--) {
        if ((matchedNewJsDocIndices == null || !matchedNewJsDocIndices.has(j)) && newChildren[j].getText(newSourceFile) === oldText) {
          matchIndex = j;
          break;
        }
      }
      if (matchIndex !== -1) {
        if (i > 0) {
          if (matchedNewJsDocIndices == null)
            matchedNewJsDocIndices = new Set<number>();
          matchedNewJsDocIndices.add(matchIndex);
        }
        this.#helper.handleForValues(this.#straightReplacementNodeHandler, oldJsDoc, newChildren[matchIndex], newSourceFile, currentSourceFile);
      } else {
        this.#helper.forgetNodeIfNecessary(oldJsDoc, currentSourceFile);
      }
    }

    for (let i = 0; i < oldRestCount; i++) {
      this.#helper.handleForValues(
        this.#straightReplacementNodeHandler,
        oldChildren[oldJsDocCount + i],
        newChildren[newJsDocCount + i],
        newSourceFile,
        currentSourceFile,
      );
    }

    this.#compilerFactory.replaceCompilerNode(currentChild, newCompilerNode);
  }

  #handleCommaTokens(
    currentChildren: readonly ts.Node[],
    newChildren: readonly ts.Node[],
    currentSourceFile: ts.SourceFile,
    newSourceFile: ts.SourceFile,
  ) {
    let newIndex = 0;
    for (let i = 0; i < currentChildren.length; i++) {
      const currentChild = currentChildren[i];
      if (currentChild.kind !== SyntaxKind.CommaToken)
        continue;

      while (newIndex < newChildren.length && newChildren[newIndex].kind !== SyntaxKind.CommaToken)
        newIndex++;

      if (newIndex < newChildren.length)
        this.#helper.handleForValues(this.#straightReplacementNodeHandler, currentChild, newChildren[newIndex++], newSourceFile, currentSourceFile);
      else
        this.#helper.forgetNodeIfNecessary(currentChild, currentSourceFile);
    }
  }

  #getChildrenInNewOrder(children: readonly ts.Node[], skipCommas: boolean) {
    let result: ts.Node[];
    if (skipCommas) {
      result = [];
      for (let i = 0; i < children.length; i++) {
        if (children[i].kind !== SyntaxKind.CommaToken)
          result.push(children[i]);
      }
    } else {
      result = children.slice();
    }
    const movingNode = result.splice(this.#oldIndex, 1)[0];
    result.splice(this.#newIndex, 0, movingNode);
    return result;
  }
}

function partitionChildren(items: readonly ts.Node[], skipCommas: boolean) {
  const realChildren: ts.Node[] = [];
  let commentBuckets: (ts.Node[] | undefined)[] | undefined;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (skipCommas && item.kind === SyntaxKind.CommaToken)
      continue;
    if (isComment(item)) {
      if (commentBuckets == null)
        commentBuckets = [];
      const bucketIndex = realChildren.length;
      let bucket = commentBuckets[bucketIndex];
      if (bucket == null) {
        bucket = [];
        commentBuckets[bucketIndex] = bucket;
      }
      bucket.push(item);
    } else {
      realChildren.push(item);
    }
  }
  return { realChildren, commentBuckets };
}

function areCommentBucketsEqual(
  expectedBucket: readonly ts.Node[],
  newBucket: readonly ts.Node[],
  currentSourceFile: ts.SourceFile,
  newSourceFile: ts.SourceFile,
) {
  if (expectedBucket.length !== newBucket.length)
    return false;
  for (let i = 0; i < expectedBucket.length; i++) {
    if (expectedBucket[i].kind !== newBucket[i].kind || expectedBucket[i].getText(currentSourceFile) !== newBucket[i].getText(newSourceFile))
      return false;
  }
  return true;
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
