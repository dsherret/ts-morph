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

    if (this.#isCommaSeparated)
      this.#handleCommaSeparatedChildren(currentNode, currentChildren, newChildren, newSourceFile);
    else {
      const currentChildrenInNewOrder = this.#getChildrenInNewOrder(currentChildren);

      errors.throwIfNotEqual(newChildren.length, currentChildrenInNewOrder.length, "New children length should match the old children length.");

      for (let i = 0; i < newChildren.length; i++)
        this.#helper.handleForValues(this.#straightReplacementNodeHandler, currentChildrenInNewOrder[i], newChildren[i], newSourceFile);
    }

    this.#compilerFactory.replaceCompilerNode(currentNode, newNode);
  }

  #handleCommaSeparatedChildren(currentNode: Node, currentChildren: readonly ts.Node[], newChildren: readonly ts.Node[], newSourceFile: ts.SourceFile) {
    const currentNonCommaChildren = currentChildren.filter(c => c.kind !== SyntaxKind.CommaToken);
    const newNonCommaChildren = newChildren.filter(c => c.kind !== SyntaxKind.CommaToken);
    const expectedOrder = this.#getChildrenInNewOrder(currentNonCommaChildren);

    const expectedRealChildren = expectedOrder.filter(c => !isComment(c));
    const newRealChildren = newNonCommaChildren.filter(c => !isComment(c));
    errors.throwIfNotEqual(newRealChildren.length, expectedRealChildren.length, "New children length should match the old children length.");

    for (let i = 0; i < newRealChildren.length; i++)
      this.#helper.handleForValues(this.#straightReplacementNodeHandler, expectedRealChildren[i], newRealChildren[i], newSourceFile);

    const expectedComments = expectedOrder.filter(isComment);
    const newComments = newNonCommaChildren.filter(isComment);
    if (expectedComments.length === newComments.length) {
      for (let i = 0; i < newComments.length; i++)
        this.#helper.handleForValues(this.#straightReplacementNodeHandler, expectedComments[i], newComments[i], newSourceFile);
    } else {
      // comment node boundaries can shift when comments move into or out of the trailing region of a list
      const currentSourceFile = currentNode._sourceFile.compilerNode;
      let newCommentIndex = 0;
      for (const currentComment of expectedComments) {
        const currentText = currentComment.getText(currentSourceFile);
        let matchIndex = -1;
        for (let i = newCommentIndex; i < newComments.length; i++) {
          if (newComments[i].kind === currentComment.kind && newComments[i].getText(newSourceFile) === currentText) {
            matchIndex = i;
            break;
          }
        }
        if (matchIndex !== -1) {
          this.#helper.handleForValues(this.#straightReplacementNodeHandler, currentComment, newComments[matchIndex], newSourceFile);
          newCommentIndex = matchIndex + 1;
        } else {
          this.#helper.forgetNodeIfNecessary(currentComment);
        }
      }
    }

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
