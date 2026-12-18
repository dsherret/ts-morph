import { StandardizedFilePath, ts } from "@ts-morph/common";
import { ModuleDeclaration, Node, RenameLocation, SourceFile } from "../../compiler";
import { NodeHandler, NodeHandlerFactory, NodeHandlerHelper, ParentFinderReplacementNodeHandler, StraightReplacementNodeHandler } from "../nodeHandlers";
import { FullReplacementTextManipulator, InsertionTextManipulator, RenameLocationTextManipulator, UnchangedTextManipulator } from "../textManipulators";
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

function getCompilerInnerBody(moduleDec: ts.ModuleDeclaration) {
  let body: ts.ModuleBody | ts.JSDocNamespaceDeclaration | undefined = moduleDec.body;
  while (body != null && ts.isModuleDeclaration(body))
    body = body.body;
  return body;
}
