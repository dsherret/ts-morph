import { errors, getSyntaxKindName, StandardizedFilePath, ts } from "@ts-morph/common";
import { IfStatement, JsxElement, ModuleDeclaration, Node, RenameLocation, SourceFile } from "../../compiler";
import { CommentNodeParser, ExtendedParser } from "../../compiler/ast/utils";
import { findCompilerChildIndex } from "../helpers";
import {
  NodeHandler,
  NodeHandlerFactory,
  NodeHandlerHelper,
  ParentFinderReplacementNodeHandler,
  RangeParentHandler,
  StraightReplacementNodeHandler,
} from "../nodeHandlers";
import {
  FullReplacementTextManipulator,
  getTextForError,
  InsertionTextManipulator,
  RenameLocationTextManipulator,
  UnchangedTextManipulator,
} from "../textManipulators";
import { doManipulation } from "./doManipulation";

const nodeHandlerFactory = new NodeHandlerFactory();

export interface ReplaceNodeTextOptions {
  sourceFile: SourceFile;
  start: number;
  replacingLength: number;
  newText: string;
}

/**
 * Replaces text in a source file. Will forget any changed nodes.
 */
export function replaceNodeText(opts: ReplaceNodeTextOptions) {
  doManipulation(
    opts.sourceFile,
    new InsertionTextManipulator({
      insertPos: opts.start,
      newText: opts.newText,
      replacingLength: opts.replacingLength,
    }),
    nodeHandlerFactory.getForForgetChanged(opts.sourceFile._context.compilerFactory),
  );
}

/**
 * Replaces the full text in a source file while keeping unchanged nodes and forgetting any changed nodes.
 */
export function replaceSourceFileTextForForgetChanged(opts: { sourceFile: SourceFile; newText: string }) {
  doManipulation(
    opts.sourceFile,
    new FullReplacementTextManipulator(opts.newText),
    nodeHandlerFactory.getForForgetChanged(opts.sourceFile._context.compilerFactory),
  );
}

/**
 * Replaces the text in a source file and assumes only the nodes will shift (no tree structure should change).
 *
 * This is very useful when making formatting changes that won't change the AST structure.
 */
export function replaceSourceFileTextForFormatting(opts: { sourceFile: SourceFile; newText: string }) {
  replaceSourceFileTextStraight(opts);
}

/**
 * Replaces the source file text and assumes the wrapped nodes will be the same (no tree structure should change).
 */
export function replaceSourceFileTextStraight(opts: { sourceFile: SourceFile; newText: string }) {
  const { sourceFile, newText } = opts;
  doManipulation(
    sourceFile,
    new FullReplacementTextManipulator(newText),
    nodeHandlerFactory.getForStraightReplacement(sourceFile._context.compilerFactory),
  );
}

/**
 * Replaces the text in a source file based on rename locations.
 */
export function replaceSourceFileTextForRename(opts: { sourceFile: SourceFile; renameLocations: RenameLocation[]; newName: string }) {
  const { sourceFile, renameLocations, newName } = opts;

  doManipulation(
    sourceFile,
    new RenameLocationTextManipulator(renameLocations, newName),
    nodeHandlerFactory.getForTryOrForget(nodeHandlerFactory.getForRename(sourceFile._context.compilerFactory)),
  );
}

export interface ReplaceTextPossiblyCreatingChildNodesOptions {
  replacePos: number;
  replacingLength: number;
  newText: string;
  parent: Node;
}

/**
 * Replaces a node text while possibly creating new child nodes.
 */
export function replaceTextPossiblyCreatingChildNodes(opts: ReplaceTextPossiblyCreatingChildNodesOptions) {
  const { replacePos, replacingLength, newText, parent } = opts;

  doManipulation(
    parent._sourceFile,
    new InsertionTextManipulator({
      insertPos: replacePos,
      replacingLength,
      newText,
    }),
    nodeHandlerFactory.getForParentRange({
      parent,
      start: replacePos,
      end: replacePos + newText.length,
      replacingLength,
    }),
  );
}

export interface ReplaceSourceFileForFilePathMoveOptions {
  sourceFile: SourceFile;
  newFilePath: StandardizedFilePath;
}

/**
 * Replaces a source file for a file path move.
 */
export function replaceSourceFileForFilePathMove(opts: ReplaceSourceFileForFilePathMoveOptions) {
  const { sourceFile, newFilePath } = opts;

  doManipulation(
    sourceFile,
    new UnchangedTextManipulator(),
    nodeHandlerFactory.getForForgetChanged(sourceFile._context.compilerFactory),
    newFilePath,
  );
}

/**
 * Replaces the source file and all its descendant nodes in the cache.
 * @param sourceFile - Source file.
 */
export function replaceSourceFileForCacheUpdate(sourceFile: SourceFile) {
  replaceSourceFileForFilePathMove({ sourceFile, newFilePath: sourceFile.getFilePath() });
}

export interface ReplaceModuleDeclarationNameOptions {
  moduleDeclaration: ModuleDeclaration;
  start: number;
  end: number;
  newName: string;
}

/**
 * Replaces a module declaration's name while preserving its inner body and descendants.
 */
export function replaceModuleDeclarationName(opts: ReplaceModuleDeclarationNameOptions) {
  const { moduleDeclaration, start, end, newName } = opts;
  const compilerFactory = moduleDeclaration._context.compilerFactory;
  const helper = new NodeHandlerHelper(compilerFactory);
  const straightHandler = new StraightReplacementNodeHandler(compilerFactory, helper);

  const handler: NodeHandler = {
    handleNode(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile) {
      const currentModule = currentNode as ModuleDeclaration;
      const newModule = newNode as ts.ModuleDeclaration;
      const currentSourceFile = currentNode._sourceFile;
      const currentCompilerSourceFile = currentSourceFile.compilerNode;
      const currentChildren = ExtendedParser.getCompilerChildren(currentNode.compilerNode, currentCompilerSourceFile);
      const newChildren = ExtendedParser.getCompilerChildren(newNode, newSourceFile);
      let currentIndex = 0;
      let newIndex = 0;

      while (
        currentIndex < currentChildren.length
        && newIndex < newChildren.length
        && currentChildren[currentIndex].end <= start
        && newChildren[newIndex].end <= start
      ) {
        straightHandler.handleCompilerNode(currentChildren[currentIndex++], newChildren[newIndex++], currentCompilerSourceFile, newSourceFile);
      }

      const oldCompilerInnerBody = getCompilerInnerBody(currentModule.compilerNode);
      const oldInnerBody = oldCompilerInnerBody != null ? compilerFactory.getExistingNodeFromCompilerNode(oldCompilerInnerBody) : undefined;
      const newCompilerInnerBody = getCompilerInnerBody(newModule);
      const canPreserveInnerBody = oldInnerBody != null && newCompilerInnerBody != null && oldInnerBody.getKind() === newCompilerInnerBody.kind;

      if (canPreserveInnerBody) {
        const oldBodyParent = compilerFactory.getExistingNodeFromCompilerNode(oldInnerBody.compilerNode.parent);
        straightHandler.handleNode(oldInnerBody, newCompilerInnerBody, newSourceFile);
        if (oldBodyParent != null)
          oldBodyParent._wrappedChildCount--;
      }

      while (currentIndex < currentChildren.length)
        helper.forgetNodeIfNecessary(currentChildren[currentIndex++], currentCompilerSourceFile);

      compilerFactory.replaceCompilerNode(currentNode, newNode);

      if (canPreserveInnerBody) {
        const newBodyParent = compilerFactory.getNodeFromCompilerNode(newCompilerInnerBody.parent, currentSourceFile);
        newBodyParent._wrappedChildCount++;
        compilerFactory.syncParentForgetPoint(newBodyParent, oldInnerBody);
      }
    },
  };

  doManipulation(
    moduleDeclaration._sourceFile,
    new InsertionTextManipulator({
      insertPos: start,
      replacingLength: end - start,
      newText: newName,
    }),
    new ParentFinderReplacementNodeHandler(compilerFactory, handler, moduleDeclaration),
  );
}

/**
 * Replaces both opening and closing tag names of a JSX element in a single pass so nested same-tag elements stay balanced.
 */
export function replaceJsxElementTagName(jsxElement: JsxElement, newName: string) {
  const sourceFile = jsxElement._sourceFile;
  const compilerSourceFile = sourceFile.compilerNode;
  const openTagName = jsxElement.compilerNode.openingElement.tagName;
  const closeTagName = jsxElement.compilerNode.closingElement.tagName;
  const openStart = openTagName.getStart(compilerSourceFile);
  const openEnd = openTagName.end;
  const closeStart = closeTagName.getStart(compilerSourceFile);
  const closeEnd = closeTagName.end;

  const compilerFactory = jsxElement._context.compilerFactory;
  const helper = new NodeHandlerHelper(compilerFactory);
  const straightHandler = new StraightReplacementNodeHandler(compilerFactory, helper);

  const handler: NodeHandler = {
    handleNode(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile) {
      if (currentNode.getKind() !== newNode.kind) {
        throw new Error(
          `Error replacing tree: Expected ${currentNode.getKindName()} but got ${getSyntaxKindName(newNode.kind)}.`,
        );
      }

      if (currentNode._hasWrappedChildren()) {
        const currentJsx = currentNode.compilerNode as ts.JsxElement;
        const currentSourceFile = currentNode._sourceFile.compilerNode;
        const hasParsedTokens = ExtendedParser.hasParsedTokens(currentJsx);
        const currentChildren = hasParsedTokens
          ? ExtendedParser.getCompilerChildren(currentJsx, currentSourceFile)
          : ExtendedParser.getCompilerForEachChildrenWithJsDoc(currentJsx, currentSourceFile);
        const newChildren = hasParsedTokens
          ? ExtendedParser.getCompilerChildren(newNode, newSourceFile)
          : ExtendedParser.getCompilerForEachChildrenWithJsDoc(newNode, newSourceFile);
        if (currentChildren.length !== newChildren.length) {
          throw new Error(
            `Error replacing tree: The children of the old and new trees were expected to have the same count (${currentChildren.length}:${newChildren.length}).`,
          );
        }

        for (let i = 0; i < currentChildren.length; i++) {
          if (currentChildren[i] === currentJsx.openingElement)
            handleTagNamedChild(currentChildren[i], newChildren[i], currentJsx.openingElement.tagName, currentSourceFile, newSourceFile);
          else if (currentChildren[i] === currentJsx.closingElement)
            handleTagNamedChild(currentChildren[i], newChildren[i], currentJsx.closingElement.tagName, currentSourceFile, newSourceFile);
          else
            straightHandler.handleCompilerNode(currentChildren[i], newChildren[i], currentSourceFile, newSourceFile);
        }
      }

      compilerFactory.replaceCompilerNode(currentNode, newNode);
    },
  };

  doManipulation(
    sourceFile,
    {
      getNewText(inputText: string) {
        return inputText.slice(0, openStart) + newName + inputText.slice(openEnd, closeStart) + newName + inputText.slice(closeEnd);
      },
      getTextForError(newText: string) {
        return getTextForError(newText, openStart, newName.length);
      },
    },
    new ParentFinderReplacementNodeHandler(compilerFactory, handler, jsxElement),
  );

  function handleTagNamedChild(
    currentChild: ts.Node,
    newChild: ts.Node,
    currentTagName: ts.Node,
    currentSourceFile: ts.SourceFile,
    newSourceFile: ts.SourceFile,
  ) {
    const wrappedChild = compilerFactory.getExistingNodeFromCompilerNode(currentChild);
    if (wrappedChild == null)
      return;
    if (wrappedChild.getKind() !== newChild.kind) {
      throw new Error(
        `Error replacing tree: Expected ${wrappedChild.getKindName()} but got ${getSyntaxKindName(newChild.kind)}.`,
      );
    }

    if (wrappedChild._hasWrappedChildren()) {
      const hasParsedTokens = ExtendedParser.hasParsedTokens(currentChild);
      const currentChildren = hasParsedTokens
        ? ExtendedParser.getCompilerChildren(currentChild, currentSourceFile)
        : ExtendedParser.getCompilerForEachChildrenWithJsDoc(currentChild, currentSourceFile);
      const newChildren = hasParsedTokens
        ? ExtendedParser.getCompilerChildren(newChild, newSourceFile)
        : ExtendedParser.getCompilerForEachChildrenWithJsDoc(newChild, newSourceFile);
      if (currentChildren.length !== newChildren.length) {
        throw new Error(
          `Error replacing tree: The children of the old and new trees were expected to have the same count (${currentChildren.length}:${newChildren.length}).`,
        );
      }

      for (let i = 0; i < currentChildren.length; i++) {
        if (currentChildren[i] === currentTagName) {
          if (currentChildren[i].kind === newChildren[i].kind) {
            const wrappedTagName = compilerFactory.getExistingNodeFromCompilerNode(currentChildren[i]);
            if (wrappedTagName != null) {
              wrappedTagName.forgetDescendants();
              compilerFactory.replaceCompilerNode(wrappedTagName, newChildren[i]);
            }
          } else {
            helper.forgetNodeIfNecessary(currentChildren[i], currentSourceFile);
          }
        } else {
          straightHandler.handleCompilerNode(currentChildren[i], newChildren[i], currentSourceFile, newSourceFile);
        }
      }
    }

    compilerFactory.replaceCompilerNode(wrappedChild, newChild);
  }
}

export interface ReplaceNodePreservingChildOptions {
  node: Node;
  childToPreserve: Node;
  start: number;
  end: number;
  newText: string;
  discardPreservedLeadingJsDocs?: boolean;
}

/**
 * Replaces a node's text range with one of its descendants while preserving that descendant's wrapper identity and subtree.
 */
export function replaceNodePreservingChild(opts: ReplaceNodePreservingChildOptions): Node {
  const { node, childToPreserve, start, end, newText, discardPreservedLeadingJsDocs = false } = opts;
  const parent = node.getParentSyntaxList() || node.getParentOrThrow();
  const childIndex = findCompilerChildIndex(parent._getCompilerChildren(), node.compilerNode);
  if (childIndex === -1)
    throw new errors.NotImplementedError("For some reason the child's parent did not contain the child.");
  const compilerFactory = node._context.compilerFactory;
  const helper = new NodeHandlerHelper(compilerFactory);
  const straightHandler = new StraightReplacementNodeHandler(compilerFactory, helper);
  const preservedCompilerNode = childToPreserve.compilerNode;

  const handler: NodeHandler = {
    handleNode(currentParent: Node, newParent: ts.Node, newSourceFile: ts.SourceFile) {
      const currentSourceFile = currentParent._sourceFile.compilerNode;
      const currentChildren = ExtendedParser.getCompilerChildren(currentParent.compilerNode, currentSourceFile);
      const newChildren = ExtendedParser.getCompilerChildren(newParent, newSourceFile);
      const currentLen = currentChildren.length;
      const newLen = newChildren.length;
      let currentIndex = 0;
      let newIndex = 0;

      while (currentIndex < currentLen && newIndex < newLen && currentIndex < childIndex)
        straightHandler.handleCompilerNode(currentChildren[currentIndex++], newChildren[newIndex++], currentSourceFile, newSourceFile);

      if (currentIndex >= currentLen || newIndex >= newLen)
        throw new errors.InvalidOperationError("Cannot get the next when at the end of the iterator.");

      const oldReplacedCompilerNode = currentChildren[currentIndex++];
      const newReplacementCompilerNode = newChildren[newIndex++];
      const logicalParent = oldReplacedCompilerNode.parent == null
        ? undefined
        : compilerFactory.getExistingNodeFromCompilerNode(oldReplacedCompilerNode.parent);

      const existingPreserved = compilerFactory.getExistingNodeFromCompilerNode(preservedCompilerNode);
      const canPreserve = existingPreserved != null && existingPreserved.getKind() === newReplacementCompilerNode.kind;

      if (canPreserve) {
        reconcileNodeWithLeadingJsDocs(
          existingPreserved,
          newReplacementCompilerNode,
          newSourceFile,
          compilerFactory,
          straightHandler,
          helper,
          discardPreservedLeadingJsDocs,
        );
      }

      // forget the collapsed node and its remaining descendants; the preserved subtree already points at the new compiler nodes
      helper.forgetNodeIfNecessary(oldReplacedCompilerNode, currentSourceFile);

      while (currentIndex < currentLen) {
        if (newIndex >= newLen)
          throw new errors.InvalidOperationError("Cannot get the next when at the end of the iterator.");
        straightHandler.handleCompilerNode(currentChildren[currentIndex++], newChildren[newIndex++], currentSourceFile, newSourceFile);
      }

      if (newIndex < newLen)
        throw new Error("Error replacing tree: Should not have children left over.");

      compilerFactory.replaceCompilerNode(currentParent, newParent);

      if (canPreserve && logicalParent != null) {
        logicalParent._wrappedChildCount++;
        compilerFactory.syncParentForgetPoint(logicalParent, existingPreserved);
      }
    },
  };

  doManipulation(
    node._sourceFile,
    new InsertionTextManipulator({
      insertPos: start,
      replacingLength: end - start,
      newText,
    }),
    new ParentFinderReplacementNodeHandler(compilerFactory, handler, parent),
  );

  return parent.getChildAtIndex(childIndex);
}

export interface InsertElseIfBeforeTrailingElseOptions {
  ifStatement: IfStatement;
  insertPos: number;
  replacingLength: number;
  newText: string;
}

/**
 * Inserts an `else if` branch before an if statement's trailing `else`, preserving the trailing `else` statement's wrapper identity and subtree.
 */
export function insertElseIfBeforeTrailingElse(opts: InsertElseIfBeforeTrailingElseOptions) {
  const { ifStatement, insertPos, replacingLength, newText } = opts;
  const compilerFactory = ifStatement._context.compilerFactory;
  const helper = new NodeHandlerHelper(compilerFactory);
  const straightHandler = new StraightReplacementNodeHandler(compilerFactory, helper);
  const trailingElseCompilerNode = ifStatement.compilerNode.elseStatement!;

  const handler: NodeHandler = {
    handleNode(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile) {
      if (
        !ts.isIfStatement(newNode)
        || newNode.elseStatement == null
        || !ts.isIfStatement(newNode.elseStatement)
        || newNode.elseStatement.elseStatement == null
      ) {
        throw new Error("Error inserting else-if statement before trailing else.");
      }

      const currentSourceFile = currentNode._sourceFile;
      const currentCompilerSourceFile = currentSourceFile.compilerNode;
      const currentChildren = ExtendedParser.getCompilerChildren(currentNode.compilerNode, currentCompilerSourceFile);
      const newChildren = ExtendedParser.getCompilerChildren(newNode, newSourceFile);
      let currentIndex = 0;
      let newIndex = 0;

      while (currentIndex < currentChildren.length && newIndex < newChildren.length && currentChildren[currentIndex].kind !== ts.SyntaxKind.ElseKeyword)
        straightHandler.handleCompilerNode(currentChildren[currentIndex++], newChildren[newIndex++], currentCompilerSourceFile, newSourceFile);

      const newTrailingElse = newNode.elseStatement.elseStatement;
      const oldTrailingElse = compilerFactory.getExistingNodeFromCompilerNode(trailingElseCompilerNode);
      const canPreserveTrailingElse = oldTrailingElse != null && oldTrailingElse.getKind() === newTrailingElse.kind;

      if (canPreserveTrailingElse) {
        straightHandler.handleNode(oldTrailingElse, newTrailingElse, newSourceFile);
        currentNode._wrappedChildCount--;
      }

      while (currentIndex < currentChildren.length)
        helper.forgetNodeIfNecessary(currentChildren[currentIndex++], currentCompilerSourceFile);

      compilerFactory.replaceCompilerNode(currentNode, newNode);

      if (canPreserveTrailingElse) {
        const newElseIfWrapper = compilerFactory.getNodeFromCompilerNode(newTrailingElse.parent, currentSourceFile);
        newElseIfWrapper._wrappedChildCount++;
        compilerFactory.syncParentForgetPoint(newElseIfWrapper, oldTrailingElse);
      }
    },
  };

  doManipulation(
    ifStatement._sourceFile,
    new InsertionTextManipulator({
      insertPos,
      replacingLength,
      newText,
    }),
    new ParentFinderReplacementNodeHandler(compilerFactory, handler, ifStatement),
  );
}

export interface InsertIntoNodeRangeAllowingTrailingCommentSplitOptions {
  parent: Node;
  insertPos: number;
  newText: string;
  replacing?: {
    textLength: number;
    nodes?: Node[];
  };
}

/**
 * Inserts into a node's text range while tolerating a same-line trailing block comment
 * becoming a standalone CommentStatement in an enclosing statement container's SyntaxList.
 */
export function insertIntoNodeRangeAllowingTrailingCommentSplit(opts: InsertIntoNodeRangeAllowingTrailingCommentSplitOptions) {
  const { parent, insertPos, newText, replacing } = opts;
  const compilerFactory = parent._context.compilerFactory;

  let topStatement: Node = parent;
  let parentSyntaxList = topStatement.getParentSyntaxList();
  while (parentSyntaxList == null) {
    const parentNode = topStatement.getParent();
    if (parentNode == null || parentNode.getEnd() !== topStatement.getEnd())
      break;
    topStatement = parentNode;
    parentSyntaxList = topStatement.getParentSyntaxList();
  }

  const containerParent = parentSyntaxList?.getParent();
  if (parentSyntaxList == null || containerParent == null || !CommentNodeParser.shouldParseChildren(containerParent.compilerNode)) {
    doManipulation(
      parent._sourceFile,
      new InsertionTextManipulator({
        insertPos,
        newText,
        replacingLength: replacing?.textLength,
      }),
      nodeHandlerFactory.getForParentRange({
        parent,
        start: insertPos,
        end: insertPos + newText.length,
        replacingLength: replacing?.textLength,
        replacingNodes: replacing?.nodes,
      }),
    );
    return;
  }

  const helper = new NodeHandlerHelper(compilerFactory);
  const straightHandler = new StraightReplacementNodeHandler(compilerFactory, helper);
  const topChildIndex = findCompilerChildIndex(parentSyntaxList._getCompilerChildren(), topStatement.compilerNode);
  if (topChildIndex === -1)
    throw new errors.NotImplementedError("For some reason the child's parent did not contain the child.");
  const rangeHandler = new RangeParentHandler(compilerFactory, {
    start: insertPos,
    end: insertPos + newText.length,
    replacingLength: replacing?.textLength,
    replacingNodes: replacing?.nodes,
  });
  const topStatementHandler: NodeHandler = topStatement === parent
    ? rangeHandler
    : new ParentFinderReplacementNodeHandler(compilerFactory, rangeHandler, parent);

  const syntaxListHandler: NodeHandler = {
    handleNode(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile) {
      const currentSourceFile = currentNode._sourceFile.compilerNode;
      const currentChildList = ExtendedParser.getCompilerChildren(currentNode.compilerNode, currentSourceFile);
      const newChildList = ExtendedParser.getCompilerChildren(newNode, newSourceFile);
      const diff = newChildList.length - currentChildList.length;
      let curIdx = 0;
      let newIdx = 0;

      while (curIdx < topChildIndex && newIdx < newChildList.length)
        straightHandler.handleCompilerNode(currentChildList[curIdx++], newChildList[newIdx++], currentSourceFile, newSourceFile);

      helper.handleForValues(topStatementHandler, currentChildList[curIdx++], newChildList[newIdx++], newSourceFile, currentSourceFile);

      if (diff > 0) {
        let skipped = 0;
        while (skipped < diff && newIdx < newChildList.length && CommentNodeParser.isCommentStatement(newChildList[newIdx])) {
          newIdx++;
          skipped++;
        }
      } else if (diff < 0) {
        // a trailing JSDoc moved onto its own line before an existing comment statement stops CommentNodeParser from emitting it
        let dropped = 0;
        while (dropped < -diff && curIdx < currentChildList.length && CommentNodeParser.isCommentStatement(currentChildList[curIdx])) {
          helper.forgetNodeIfNecessary(currentChildList[curIdx++], currentSourceFile);
          dropped++;
        }
      }

      while (
        curIdx < currentChildList.length
        && newIdx < newChildList.length
        && CommentNodeParser.isCommentStatement(currentChildList[curIdx])
        && CommentNodeParser.isCommentStatement(newChildList[newIdx])
      ) {
        straightHandler.handleCompilerNode(currentChildList[curIdx++], newChildList[newIdx++], currentSourceFile, newSourceFile);
      }

      if (curIdx < currentChildList.length && newIdx < newChildList.length) {
        const nextCurrent = compilerFactory.getExistingNodeFromCompilerNode(currentChildList[curIdx]);
        if (nextCurrent != null) {
          reconcileNodeWithLeadingJsDocs(
            nextCurrent,
            newChildList[newIdx],
            newSourceFile,
            compilerFactory,
            straightHandler,
            helper,
            false,
          );
        }
        curIdx++;
        newIdx++;
      } else if (curIdx === currentChildList.length && ts.isSourceFile(containerParent.compilerNode)) {
        const wrappedEof = compilerFactory.getExistingNodeFromCompilerNode(containerParent.compilerNode.endOfFileToken);
        if (wrappedEof != null && wrappedEof._hasWrappedChildren()) {
          reconcileNodeWithLeadingJsDocs(
            wrappedEof,
            newSourceFile.endOfFileToken,
            newSourceFile,
            compilerFactory,
            straightHandler,
            helper,
            false,
          );
        }
      }

      while (curIdx < currentChildList.length)
        straightHandler.handleCompilerNode(currentChildList[curIdx++], newChildList[newIdx++], currentSourceFile, newSourceFile);

      if (newIdx !== newChildList.length)
        throw new Error("Error replacing tree: Should not have children left over.");

      compilerFactory.replaceCompilerNode(currentNode, newNode);
    },
  };

  doManipulation(
    parent._sourceFile,
    new InsertionTextManipulator({
      insertPos,
      newText,
      replacingLength: replacing?.textLength,
    }),
    new ParentFinderReplacementNodeHandler(compilerFactory, syntaxListHandler, parentSyntaxList),
  );
}

function reconcileNodeWithLeadingJsDocs(
  currentNode: Node,
  newNode: ts.Node,
  newSourceFile: ts.SourceFile,
  compilerFactory: Node["_context"]["compilerFactory"],
  straightHandler: StraightReplacementNodeHandler,
  helper: NodeHandlerHelper,
  discardOldJsDocs: boolean,
) {
  if (currentNode.getKind() !== newNode.kind) {
    throw new errors.InvalidOperationError(
      `Error replacing tree! Perhaps a syntax error was inserted `
        + `(Current: ${currentNode.getKindName()} -- New: ${getSyntaxKindName(newNode.kind)}).`,
    );
  }

  if (!currentNode._hasWrappedChildren()) {
    compilerFactory.replaceCompilerNode(currentNode, newNode);
    return;
  }

  const currentCompilerNode = currentNode.compilerNode;
  const currentSourceFile = currentNode._sourceFile.compilerNode;
  const hasParsedTokens = ExtendedParser.hasParsedTokens(currentCompilerNode);
  const currentChildren = hasParsedTokens
    ? ExtendedParser.getCompilerChildren(currentCompilerNode, currentSourceFile)
    : ExtendedParser.getCompilerForEachChildrenWithJsDoc(currentCompilerNode, currentSourceFile);
  const newChildren = hasParsedTokens
    ? ExtendedParser.getCompilerChildren(newNode, newSourceFile)
    : ExtendedParser.getCompilerForEachChildrenWithJsDoc(newNode, newSourceFile);
  let oldJsDocCount = 0;
  while (oldJsDocCount < currentChildren.length && currentChildren[oldJsDocCount].kind === ts.SyntaxKind.JSDoc)
    oldJsDocCount++;

  let newJsDocCount = 0;
  while (newJsDocCount < newChildren.length && newChildren[newJsDocCount].kind === ts.SyntaxKind.JSDoc)
    newJsDocCount++;

  if (oldJsDocCount === 0 && newJsDocCount === 0) {
    if (currentChildren.length !== newChildren.length) {
      throw new Error(
        `Error replacing tree: The children of the old and new trees were expected to have the same count (${currentChildren.length}:${newChildren.length}).`,
      );
    }
    for (let i = 0; i < currentChildren.length; i++)
      straightHandler.handleCompilerNode(currentChildren[i], newChildren[i], currentSourceFile, newSourceFile);
    compilerFactory.replaceCompilerNode(currentNode, newNode);
    return;
  }

  const oldRestCount = currentChildren.length - oldJsDocCount;
  const newRestCount = newChildren.length - newJsDocCount;
  if (oldRestCount !== newRestCount) {
    throw new Error(
      `Error replacing tree: The children of the old and new trees were expected to have the same count (${currentChildren.length}:${newChildren.length}).`,
    );
  }

  if (!discardOldJsDocs && newJsDocCount >= oldJsDocCount) {
    const prependedCount = newJsDocCount - oldJsDocCount;
    for (let i = 0; i < oldJsDocCount; i++)
      straightHandler.handleCompilerNode(currentChildren[i], newChildren[i + prependedCount], currentSourceFile, newSourceFile);
  } else {
    for (let i = 0; i < oldJsDocCount; i++)
      helper.forgetNodeIfNecessary(currentChildren[i], currentSourceFile);
  }

  for (let i = 0; i < oldRestCount; i++)
    straightHandler.handleCompilerNode(currentChildren[oldJsDocCount + i], newChildren[newJsDocCount + i], currentSourceFile, newSourceFile);

  compilerFactory.replaceCompilerNode(currentNode, newNode);
}

function getCompilerInnerBody(moduleDec: ts.ModuleDeclaration) {
  let body: ts.ModuleBody | ts.JSDocNamespaceDeclaration | undefined = moduleDec.body;
  while (body != null && ts.isModuleDeclaration(body))
    body = body.body;
  return body;
}
