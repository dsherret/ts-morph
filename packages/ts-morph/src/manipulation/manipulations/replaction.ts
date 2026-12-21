import { getSyntaxKindName, StandardizedFilePath, ts } from "@ts-morph/common";
import { JsxElement, ModuleDeclaration, Node, RenameLocation, SourceFile } from "../../compiler";
import { NodeHandler, NodeHandlerFactory, NodeHandlerHelper, ParentFinderReplacementNodeHandler, StraightReplacementNodeHandler } from "../nodeHandlers";
import {
  FullReplacementTextManipulator,
  getTextForError,
  InsertionTextManipulator,
  RenameLocationTextManipulator,
  UnchangedTextManipulator,
} from "../textManipulators";
import { doManipulation } from "./doManipulation";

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
    new NodeHandlerFactory().getForForgetChanged(opts.sourceFile._context.compilerFactory),
  );
}

/**
 * Replaces the full text in a source file while keeping unchanged nodes and forgetting any changed nodes.
 */
export function replaceSourceFileTextForForgetChanged(opts: { sourceFile: SourceFile; newText: string }) {
  doManipulation(
    opts.sourceFile,
    new FullReplacementTextManipulator(opts.newText),
    new NodeHandlerFactory().getForForgetChanged(opts.sourceFile._context.compilerFactory),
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
    new NodeHandlerFactory().getForStraightReplacement(sourceFile._context.compilerFactory),
  );
}

/**
 * Replaces the text in a source file based on rename locations.
 */
export function replaceSourceFileTextForRename(opts: { sourceFile: SourceFile; renameLocations: RenameLocation[]; newName: string }) {
  const { sourceFile, renameLocations, newName } = opts;
  const nodeHandlerFactory = new NodeHandlerFactory();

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
    new NodeHandlerFactory().getForParentRange({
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
    new NodeHandlerFactory().getForForgetChanged(sourceFile._context.compilerFactory),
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
  const straightHandler = new StraightReplacementNodeHandler(compilerFactory);
  const helper = new NodeHandlerHelper(compilerFactory);

  const handler: NodeHandler = {
    handleNode(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile) {
      const currentModule = currentNode as ModuleDeclaration;
      const newModule = newNode as ts.ModuleDeclaration;
      const currentSourceFile = currentNode._sourceFile;
      const [currentChildren, newChildren] = helper.getCompilerChildrenAsIterators(currentNode, newNode, newSourceFile);

      while (!currentChildren.done && !newChildren.done && currentChildren.peek.end <= start && newChildren.peek.end <= start)
        helper.handleForValues(straightHandler, currentChildren.next(), newChildren.next(), newSourceFile);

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

      while (!currentChildren.done)
        helper.forgetNodeIfNecessary(currentChildren.next());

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
  const straightHandler = new StraightReplacementNodeHandler(compilerFactory);
  const helper = new NodeHandlerHelper(compilerFactory);

  const handler: NodeHandler = {
    handleNode(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile) {
      if (currentNode.getKind() !== newNode.kind) {
        throw new Error(
          `Error replacing tree: Expected ${currentNode.getKindName()} but got ${getSyntaxKindName(newNode.kind)}.`,
        );
      }

      if (currentNode._hasWrappedChildren()) {
        const currentJsx = currentNode.compilerNode as ts.JsxElement;
        const [currentChildren, newChildren] = helper.getChildrenFast(currentNode, newNode, newSourceFile);
        if (currentChildren.length !== newChildren.length) {
          throw new Error(
            `Error replacing tree: The children of the old and new trees were expected to have the same count (${currentChildren.length}:${newChildren.length}).`,
          );
        }

        for (let i = 0; i < currentChildren.length; i++) {
          if (currentChildren[i] === currentJsx.openingElement)
            handleTagNamedChild(currentChildren[i], newChildren[i], currentJsx.openingElement.tagName, newSourceFile);
          else if (currentChildren[i] === currentJsx.closingElement)
            handleTagNamedChild(currentChildren[i], newChildren[i], currentJsx.closingElement.tagName, newSourceFile);
          else
            helper.handleForValues(straightHandler, currentChildren[i], newChildren[i], newSourceFile);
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

  function handleTagNamedChild(currentChild: ts.Node, newChild: ts.Node, currentTagName: ts.Node, newSourceFile: ts.SourceFile) {
    const wrappedChild = compilerFactory.getExistingNodeFromCompilerNode(currentChild);
    if (wrappedChild == null)
      return;
    if (wrappedChild.getKind() !== newChild.kind) {
      throw new Error(
        `Error replacing tree: Expected ${wrappedChild.getKindName()} but got ${getSyntaxKindName(newChild.kind)}.`,
      );
    }

    if (wrappedChild._hasWrappedChildren()) {
      const [currentChildren, newChildren] = helper.getChildrenFast(wrappedChild, newChild, newSourceFile);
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
              compilerFactory.replaceCompilerNode(currentChildren[i], newChildren[i]);
            }
          } else {
            helper.forgetNodeIfNecessary(currentChildren[i]);
          }
        } else {
          helper.handleForValues(straightHandler, currentChildren[i], newChildren[i], newSourceFile);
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
}

/**
 * Replaces a node's text range with one of its descendants while preserving that descendant's wrapper identity and subtree.
 */
export function replaceNodePreservingChild(opts: ReplaceNodePreservingChildOptions): Node {
  const { node, childToPreserve, start, end, newText } = opts;
  const parent = node.getParentSyntaxList() || node.getParentOrThrow();
  const childIndex = node.getChildIndex();
  const compilerFactory = node._context.compilerFactory;
  const straightHandler = new StraightReplacementNodeHandler(compilerFactory);
  const helper = new NodeHandlerHelper(compilerFactory);
  const preservedCompilerNode = childToPreserve.compilerNode;

  const handler: NodeHandler = {
    handleNode(currentParent: Node, newParent: ts.Node, newSourceFile: ts.SourceFile) {
      const [currentChildren, newChildren] = helper.getCompilerChildrenAsIterators(currentParent, newParent, newSourceFile);

      let i = 0;
      while (!currentChildren.done && !newChildren.done && i++ < childIndex)
        helper.handleForValues(straightHandler, currentChildren.next(), newChildren.next(), newSourceFile);

      const oldReplacedCompilerNode = currentChildren.next();
      const newReplacementCompilerNode = newChildren.next();
      const logicalParent = oldReplacedCompilerNode.parent == null
        ? undefined
        : compilerFactory.getExistingNodeFromCompilerNode(oldReplacedCompilerNode.parent);

      const existingPreserved = compilerFactory.getExistingNodeFromCompilerNode(preservedCompilerNode);
      const canPreserve = existingPreserved != null && existingPreserved.getKind() === newReplacementCompilerNode.kind;

      if (canPreserve)
        straightHandler.handleNode(existingPreserved, newReplacementCompilerNode, newSourceFile);

      // forget the collapsed node and its remaining descendants; the preserved subtree already points at the new compiler nodes
      helper.forgetNodeIfNecessary(oldReplacedCompilerNode);

      while (!currentChildren.done)
        helper.handleForValues(straightHandler, currentChildren.next(), newChildren.next(), newSourceFile);

      if (!newChildren.done)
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

function getCompilerInnerBody(moduleDec: ts.ModuleDeclaration) {
  let body: ts.ModuleBody | ts.JSDocNamespaceDeclaration | undefined = moduleDec.body;
  while (body != null && ts.isModuleDeclaration(body))
    body = body.body;
  return body;
}
