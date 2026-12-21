import { errors, getSyntaxKindName, SyntaxKind, ts } from "@ts-morph/common";
import { ExportSpecifier, ImportSpecifier, Node, ShorthandPropertyAssignment } from "../../compiler";
import { ExtendedParser } from "../../compiler/ast/utils";
import { CompilerFactory } from "../../factories";
import { hasParsedCommentChildren } from "./NodeHandlerHelper";
import { StraightReplacementNodeHandler } from "./StraightReplacementNodeHandler";

/**
 * Replacement handler that handles renames
 */
export class RenameNodeHandler extends StraightReplacementNodeHandler {
  #currentStack: ts.Node[] | undefined;
  #newStack: ts.Node[] | undefined;
  #pushCurrent: ((child: ts.Node) => void) | undefined;
  #pushNew: ((child: ts.Node) => void) | undefined;

  constructor(compilerFactory: CompilerFactory) {
    super(compilerFactory);
  }

  override handleNode(currentNode: Node, newNode: ts.Node, newSourceFile: ts.SourceFile) {
    const currentCompilerNode = currentNode.compilerNode;
    const currentSourceFile = currentNode._sourceFile.compilerNode;
    const currentBase = this.#currentStack?.length ?? 0;
    const newBase = this.#newStack?.length ?? 0;
    try {
      this.#handleWrappedNode(currentNode, currentCompilerNode, newNode, currentSourceFile, newSourceFile);
    } catch (err) {
      if (this.#currentStack != null)
        this.#currentStack.length = currentBase;
      if (this.#newStack != null)
        this.#newStack.length = newBase;
      throw err;
    }
  }

  override handleUnwrappedSyntaxList(currentNode: ts.SyntaxList, newNode: ts.Node, currentSourceFile: ts.SourceFile, newSourceFile: ts.SourceFile) {
    const currentBase = this.#currentStack?.length ?? 0;
    const newBase = this.#newStack?.length ?? 0;
    try {
      this.#handleUnwrappedSyntaxList(currentNode, newNode, currentSourceFile, newSourceFile);
    } catch (err) {
      if (this.#currentStack != null)
        this.#currentStack.length = currentBase;
      if (this.#newStack != null)
        this.#newStack.length = newBase;
      throw err;
    }
  }

  #handleCompilerNode(currentCompilerNode: ts.Node, newNode: ts.Node, currentSourceFile: ts.SourceFile, newSourceFile: ts.SourceFile) {
    const existingNode = this.compilerFactory.getExistingNodeFromCompilerNode(currentCompilerNode);
    if (existingNode != null)
      this.#handleWrappedNode(existingNode, currentCompilerNode, newNode, currentSourceFile, newSourceFile);
    else if (currentCompilerNode.kind === SyntaxKind.SyntaxList)
      this.#handleUnwrappedSyntaxList(currentCompilerNode as ts.SyntaxList, newNode, currentSourceFile, newSourceFile);
  }

  #handleWrappedNode(
    currentNode: Node,
    currentCompilerNode: ts.Node,
    newNode: ts.Node,
    currentSourceFile: ts.SourceFile,
    newSourceFile: ts.SourceFile,
  ) {
    const currentNodeKind = currentCompilerNode.kind;
    const newNodeKind = newNode.kind;

    if (currentNodeKind === SyntaxKind.ShorthandPropertyAssignment && newNodeKind === SyntaxKind.PropertyAssignment) {
      // move the identifier to the initializer. Ex. { a } -> { a: b } -- move a -> b
      const currentSourceFileNode = currentNode._sourceFile;
      const currentIdentifier = (currentNode as ShorthandPropertyAssignment).getNameNode();
      const newIdentifier = (newNode as ts.PropertyAssignment).initializer;
      this.compilerFactory.replaceCompilerNode(currentIdentifier, newIdentifier);
      currentNode.forget();
      // ensure the parent is wrapped
      this.compilerFactory.getNodeFromCompilerNode(newNode, currentSourceFileNode);
      return;
    } else if (
      currentNodeKind === SyntaxKind.BindingElement && newNodeKind === SyntaxKind.BindingElement
      && (currentCompilerNode as ts.BindingElement).propertyName == null && (newNode as ts.BindingElement).propertyName != null
    ) {
      this.#handleBindingElement(currentNode, currentCompilerNode as ts.BindingElement, newNode as ts.BindingElement, currentSourceFile, newSourceFile);
      return;
    } else if (
      currentNodeKind === SyntaxKind.ExportSpecifier && newNodeKind === SyntaxKind.ExportSpecifier
      && (currentCompilerNode as ts.ExportSpecifier).propertyName == null && (newNode as ts.ExportSpecifier).propertyName != null
    ) {
      handleImportOrExportSpecifier(this.compilerFactory, currentNode as ExportSpecifier, newNode as ts.ExportSpecifier);
      return;
    } else if (
      currentNodeKind === SyntaxKind.ImportSpecifier && newNodeKind === SyntaxKind.ImportSpecifier
      && (currentCompilerNode as ts.ImportSpecifier).propertyName == null && (newNode as ts.ImportSpecifier).propertyName != null
    ) {
      handleImportOrExportSpecifier(this.compilerFactory, currentNode as ImportSpecifier, newNode as ts.ImportSpecifier);
      return;
    }

    if (currentNodeKind !== newNodeKind) {
      if (
        (currentNodeKind === SyntaxKind.Identifier && newNodeKind === SyntaxKind.PrivateIdentifier)
        || (currentNodeKind === SyntaxKind.PrivateIdentifier && newNodeKind === SyntaxKind.Identifier)
      ) {
        currentNode.forget();
        return;
      }

      throw new errors.InvalidOperationError(
        `Error replacing tree! Perhaps a syntax error was inserted `
          + `(Current: ${getSyntaxKindName(currentNodeKind)} -- New: ${getSyntaxKindName(newNodeKind)}).`,
      );
    }

    if (currentNode._wrappedChildCount > 0 || currentNodeKind === SyntaxKind.SyntaxList)
      this.#handleChildren(currentCompilerNode, currentNodeKind, newNode, currentSourceFile, newSourceFile);

    this.compilerFactory.replaceCompilerNode(currentNode, newNode);
  }

  #handleUnwrappedSyntaxList(currentNode: ts.SyntaxList, newNode: ts.Node, currentSourceFile: ts.SourceFile, newSourceFile: ts.SourceFile) {
    if (newNode.kind !== SyntaxKind.SyntaxList) {
      throw new errors.InvalidOperationError(
        `Error replacing tree! Perhaps a syntax error was inserted `
          + `(Current: SyntaxList -- New: ${getSyntaxKindName(newNode.kind)}).`,
      );
    }

    const currentChildren = ExtendedParser.getCompilerChildren(currentNode, currentSourceFile);
    const newChildren = ExtendedParser.getCompilerChildren(newNode, newSourceFile);
    this.#handleChildRange(currentChildren, 0, currentChildren.length, newChildren, 0, newChildren.length, currentSourceFile, newSourceFile);
  }

  #handleChildren(
    currentCompilerNode: ts.Node,
    currentKind: ts.SyntaxKind,
    newNode: ts.Node,
    currentSourceFile: ts.SourceFile,
    newSourceFile: ts.SourceFile,
  ) {
    if (currentKind === SyntaxKind.SyntaxList || ExtendedParser.hasParsedTokens(currentCompilerNode)) {
      const currentChildren = ExtendedParser.getCompilerChildren(currentCompilerNode, currentSourceFile);
      const newChildren = ExtendedParser.getCompilerChildren(newNode, newSourceFile);
      this.#handleChildRange(currentChildren, 0, currentChildren.length, newChildren, 0, newChildren.length, currentSourceFile, newSourceFile);
      return;
    }

    if (hasParsedCommentChildren(currentCompilerNode, currentSourceFile)) {
      const currentChildren = ExtendedParser.getCompilerForEachChildrenWithJsDoc(currentCompilerNode, currentSourceFile);
      const newChildren = ExtendedParser.getCompilerForEachChildrenWithJsDoc(newNode, newSourceFile);
      this.#handleChildRange(currentChildren, 0, currentChildren.length, newChildren, 0, newChildren.length, currentSourceFile, newSourceFile);
      return;
    }

    let currentStack = this.#currentStack;
    let newStack = this.#newStack;
    if (currentStack == null) {
      currentStack = this.#currentStack = [];
      newStack = this.#newStack = [];
      const cur = currentStack;
      const nxt = newStack;
      this.#pushCurrent = child => {
        cur.push(child);
      };
      this.#pushNew = child => {
        nxt.push(child);
      };
    }

    const currentBase = currentStack.length;
    const newBase = newStack!.length;

    const currentJsDocs = (currentCompilerNode as ts.Node & { jsDoc?: ts.NodeArray<ts.JSDoc> }).jsDoc;
    if (currentJsDocs != null) {
      for (let i = 0; i < currentJsDocs.length; i++)
        currentStack.push(currentJsDocs[i]);
    }
    currentCompilerNode.forEachChild(this.#pushCurrent!);

    const newJsDocs = (newNode as ts.Node & { jsDoc?: ts.NodeArray<ts.JSDoc> }).jsDoc;
    if (newJsDocs != null) {
      for (let i = 0; i < newJsDocs.length; i++)
        newStack!.push(newJsDocs[i]);
    }
    newNode.forEachChild(this.#pushNew!);

    const currentLength = currentStack.length - currentBase;
    const newLength = newStack!.length - newBase;
    if (currentLength !== newLength) {
      throw new Error(
        `Error replacing tree: The children of the old and new trees were expected to have the `
          + `same count (${currentLength}:${newLength}).`,
      );
    }

    for (let i = 0; i < currentLength; i++)
      this.#handleCompilerNode(currentStack[currentBase + i], newStack![newBase + i], currentSourceFile, newSourceFile);

    currentStack.length = currentBase;
    newStack!.length = newBase;
  }

  #handleChildRange(
    currentChildren: readonly ts.Node[],
    currentOffset: number,
    currentLength: number,
    newChildren: readonly ts.Node[],
    newOffset: number,
    newLength: number,
    currentSourceFile: ts.SourceFile,
    newSourceFile: ts.SourceFile,
  ) {
    if (currentLength !== newLength) {
      throw new Error(
        `Error replacing tree: The children of the old and new trees were expected to have the `
          + `same count (${currentLength}:${newLength}).`,
      );
    }

    for (let i = 0; i < currentLength; i++)
      this.#handleCompilerNode(currentChildren[currentOffset + i], newChildren[newOffset + i], currentSourceFile, newSourceFile);
  }

  #handleBindingElement(
    currentNode: Node,
    currentBinding: ts.BindingElement,
    newBinding: ts.BindingElement,
    currentSourceFile: ts.SourceFile,
    newSourceFile: ts.SourceFile,
  ) {
    if (currentBinding.dotDotDotToken != null || newBinding.dotDotDotToken != null)
      throw new Error("Error replacing tree: Unexpected dot-dot-dot token on binding element.");

    if (currentNode._wrappedChildCount > 0) {
      const hasParsedTokens = ExtendedParser.hasParsedTokens(currentBinding);
      const currentChildren = hasParsedTokens
        ? ExtendedParser.getCompilerChildren(currentBinding, currentSourceFile)
        : ExtendedParser.getCompilerForEachChildrenWithJsDoc(currentBinding, currentSourceFile);
      const newChildren = hasParsedTokens
        ? ExtendedParser.getCompilerChildren(newBinding, newSourceFile)
        : ExtendedParser.getCompilerForEachChildrenWithJsDoc(newBinding, newSourceFile);
      // adding a propertyName inserts [propertyName, ColonToken] when tokens are parsed, or [propertyName] otherwise
      const offset = hasParsedTokens ? 2 : 1;
      if (
        newChildren.length !== currentChildren.length + offset
        || currentChildren[0] !== currentBinding.name
        || newChildren[offset] !== newBinding.name
      ) {
        throw new Error(
          `Error replacing tree: Unexpected binding element child layout (${currentChildren.length}:${newChildren.length}).`,
        );
      }

      for (let i = 0; i < currentChildren.length; i++)
        this.#handleCompilerNode(currentChildren[i], newChildren[i + offset], currentSourceFile, newSourceFile);
    }

    this.compilerFactory.replaceCompilerNode(currentNode, newBinding);
  }
}

function handleImportOrExportSpecifier(
  compilerFactory: CompilerFactory,
  currentNode: ImportSpecifier | ExportSpecifier,
  newSpecifier: ts.ImportSpecifier | ts.ExportSpecifier,
) {
  // move the name to the property name. Ex. { a } -> { b as a } or { a } -> { a as b }
  const currentName = currentNode.getNameNode();
  const newPropertyName = newSpecifier.propertyName!;
  const newName = newSpecifier.name;
  const newIdentifier = getNameText(newPropertyName) === getNameText(currentName.compilerNode) ? newName : newPropertyName;

  compilerFactory.replaceCompilerNode(currentName, newIdentifier);
  compilerFactory.replaceCompilerNode(currentNode, newSpecifier);
}

function getNameText(node: ts.ModuleExportName) {
  return node.kind === SyntaxKind.Identifier ? node.escapedText : node.text;
}
