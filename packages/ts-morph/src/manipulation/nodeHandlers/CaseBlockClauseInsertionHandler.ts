import { errors, getSyntaxKindName, SyntaxKind, ts } from "@ts-morph/common";
import { Node } from "../../compiler";
import { ExtendedParser } from "../../compiler/ast/utils";
import { CompilerFactory } from "../../factories";
import { NodeHandler } from "./NodeHandler";
import { NodeHandlerHelper } from "./NodeHandlerHelper";
import { StraightReplacementNodeHandler } from "./StraightReplacementNodeHandler";

export interface CaseBlockClauseInsertionHandlerOptions {
  insertIndex: number;
  insertPos: number;
}

/**
 * Handler for replacing a CaseBlock's child SyntaxList after inserting clauses,
 * reconciling trailing CommentStatement boundary changes on the immediately preceding clause.
 */
export class CaseBlockClauseInsertionHandler implements NodeHandler {
  readonly #compilerFactory: CompilerFactory;
  readonly #straightReplacementHandler: StraightReplacementNodeHandler;
  readonly #helper: NodeHandlerHelper;
  readonly #insertIndex: number;
  readonly #insertPos: number;

  constructor(compilerFactory: CompilerFactory, opts: CaseBlockClauseInsertionHandlerOptions) {
    this.#compilerFactory = compilerFactory;
    this.#helper = new NodeHandlerHelper(compilerFactory);
    this.#straightReplacementHandler = new StraightReplacementNodeHandler(compilerFactory, this.#helper);
    this.#insertIndex = opts.insertIndex;
    this.#insertPos = opts.insertPos;
  }

  handleNode(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile) {
    const currentSourceFile = currentNode._sourceFile.compilerNode;
    const currentChildren = ExtendedParser.getCompilerChildren(currentNode.compilerNode, currentSourceFile);
    const newChildren = ExtendedParser.getCompilerChildren(newNode, newSourceFile);
    const insertedCount = newChildren.length - currentChildren.length;
    if (insertedCount < 0)
      throw new Error(`Error replacing tree: Expected at least ${currentChildren.length} clauses, but found ${newChildren.length}.`);

    const prevIndex = this.#insertIndex - 1;

    for (let i = 0; i < prevIndex; i++)
      this.#helper.handleForValues(this.#straightReplacementHandler, currentChildren[i], newChildren[i], newSourceFile, currentSourceFile);

    if (prevIndex >= 0)
      this.#reconcilePrecedingClause(currentChildren[prevIndex], newChildren[prevIndex], currentSourceFile, newSourceFile);

    for (let i = this.#insertIndex; i < currentChildren.length; i++)
      this.#helper.handleForValues(this.#straightReplacementHandler, currentChildren[i], newChildren[i + insertedCount], newSourceFile, currentSourceFile);

    this.#compilerFactory.replaceCompilerNode(currentNode, newNode);
  }

  #reconcilePrecedingClause(oldClauseNode: ts.Node, newClauseNode: ts.Node, oldSourceFile: ts.SourceFile, newSourceFile: ts.SourceFile) {
    const currentClause = this.#compilerFactory.getExistingNodeFromCompilerNode(oldClauseNode);
    if (currentClause == null)
      return;

    if (currentClause.getKind() !== newClauseNode.kind) {
      throw new errors.InvalidOperationError(
        `Error replacing tree! Perhaps a syntax error was inserted `
          + `(Current: ${currentClause.getKindName()} -- New: ${getSyntaxKindName(newClauseNode.kind)}).`,
      );
    }

    if (currentClause._hasWrappedChildren()) {
      if (ExtendedParser.hasParsedTokens(oldClauseNode))
        this.#reconcileParsedClauseChildren(oldClauseNode, newClauseNode, oldSourceFile, newSourceFile);
      else
        this.#reconcileUnparsedClauseChildren(oldClauseNode, newClauseNode, oldSourceFile, newSourceFile);
    }

    this.#compilerFactory.replaceCompilerNode(currentClause, newClauseNode);
  }

  #reconcileParsedClauseChildren(oldClauseNode: ts.Node, newClauseNode: ts.Node, oldSourceFile: ts.SourceFile, newSourceFile: ts.SourceFile) {
    const oldChildren = ExtendedParser.getCompilerChildren(oldClauseNode, oldSourceFile);
    const newChildren = ExtendedParser.getCompilerChildren(newClauseNode, newSourceFile);
    if (oldChildren.length !== newChildren.length) {
      throw new Error(
        `Error replacing tree: The children of the old and new trees were expected to have the `
          + `same count (${oldChildren.length}:${newChildren.length}).`,
      );
    }

    for (let i = 0; i < oldChildren.length; i++) {
      const oldChild = oldChildren[i];
      const newChild = newChildren[i];
      if (oldChild.kind === SyntaxKind.SyntaxList && newChild.kind === SyntaxKind.SyntaxList) {
        this.#reconcileStatementList(
          ExtendedParser.getCompilerChildren(oldChild, oldSourceFile),
          ExtendedParser.getCompilerChildren(newChild, newSourceFile),
          oldSourceFile,
          newSourceFile,
        );
        const wrappedList = this.#compilerFactory.getExistingNodeFromCompilerNode(oldChild);
        if (wrappedList != null)
          this.#compilerFactory.replaceCompilerNode(wrappedList, newChild);
      } else {
        this.#helper.handleForValues(this.#straightReplacementHandler, oldChild, newChild, newSourceFile, oldSourceFile);
      }
    }
  }

  #reconcileUnparsedClauseChildren(oldClauseNode: ts.Node, newClauseNode: ts.Node, oldSourceFile: ts.SourceFile, newSourceFile: ts.SourceFile) {
    // reconcile wrapped JSDoc nodes since ts.forEachChild does not visit jsDoc
    const oldJsDocs = (oldClauseNode as ts.Node & { jsDoc?: ts.NodeArray<ts.JSDoc> }).jsDoc;
    const newJsDocs = (newClauseNode as ts.Node & { jsDoc?: ts.NodeArray<ts.JSDoc> }).jsDoc;
    if (oldJsDocs != null && newJsDocs != null && oldJsDocs.length === newJsDocs.length) {
      for (let i = 0; i < oldJsDocs.length; i++)
        this.#helper.handleForValues(this.#straightReplacementHandler, oldJsDocs[i], newJsDocs[i], newSourceFile, oldSourceFile);
    }

    this.#reconcileStatementList(
      ExtendedParser.getCompilerForEachChildren(oldClauseNode, oldSourceFile),
      ExtendedParser.getCompilerForEachChildren(newClauseNode, newSourceFile),
      oldSourceFile,
      newSourceFile,
    );
  }

  #reconcileStatementList(
    oldChildren: readonly ts.Node[],
    newChildren: readonly ts.Node[],
    oldSourceFile: ts.SourceFile,
    newSourceFile: ts.SourceFile,
  ) {
    const oldTrailingStart = getTrailingCommentsStartIndex(oldChildren);
    const newTrailingStart = getTrailingCommentsStartIndex(newChildren);

    if (oldTrailingStart !== newTrailingStart) {
      throw new Error(
        `Error replacing tree: The children of the old and new trees were expected to have the `
          + `same count (${oldTrailingStart}:${newTrailingStart}).`,
      );
    }

    for (let i = 0; i < oldTrailingStart; i++)
      this.#helper.handleForValues(this.#straightReplacementHandler, oldChildren[i], newChildren[i], newSourceFile, oldSourceFile);

    // match trailing comments preserved before insertPos; forget detached old ones and skip newly attached ones
    let oldIdx = oldTrailingStart;
    let newIdx = newTrailingStart;
    while (oldIdx < oldChildren.length && newIdx < newChildren.length) {
      const oldComment = oldChildren[oldIdx];
      const newComment = newChildren[newIdx];
      if (
        oldComment.end <= this.#insertPos
        && oldComment.kind === newComment.kind
        && oldComment.getText(oldSourceFile) === newComment.getText(newSourceFile)
      ) {
        this.#helper.handleForValues(this.#straightReplacementHandler, oldComment, newComment, newSourceFile, oldSourceFile);
        oldIdx++;
        newIdx++;
      } else {
        break;
      }
    }

    for (; oldIdx < oldChildren.length; oldIdx++)
      this.#helper.forgetNodeIfNecessary(oldChildren[oldIdx], oldSourceFile);
  }
}

function getTrailingCommentsStartIndex(children: readonly ts.Node[]) {
  let i = children.length;
  while (i > 0 && isCommentTrivia(children[i - 1]))
    i--;
  return i;
}

function isCommentTrivia(node: ts.Node) {
  return node.kind === SyntaxKind.SingleLineCommentTrivia || node.kind === SyntaxKind.MultiLineCommentTrivia;
}
