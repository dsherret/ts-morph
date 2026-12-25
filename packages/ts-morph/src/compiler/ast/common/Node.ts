import {
  ArrayUtils,
  errors,
  getLastToken as getCompilerLastToken,
  getSyntaxKindName,
  nameof,
  RemoveSourceFileOptions,
  StoredComparer,
  StringUtils,
  SymbolFlags,
  SyntaxKind,
  ts,
} from "@ts-morph/common";
import { CodeBlockWriter } from "../../../codeBlockWriter";
import * as compiler from "../../../compiler";
import {
  getNextMatchingPos,
  getNextNonWhitespacePos,
  getPreviousNonWhitespacePos,
  getRealEnd,
  getTextFromTextChanges,
  hasNewLineInRange,
  insertIntoParentTextRange,
  replaceSourceFileTextForFormatting,
  replaceSourceFileTextStraight,
} from "../../../manipulation";
import { Project } from "../../../Project";
import { ProjectContext } from "../../../ProjectContext";
import { Structures } from "../../../structures";
import { WriterFunction } from "../../../types";
import { CharCodes, getParentSyntaxList, getTextFromStringOrWriter, isStringKind, PrintNodeOptions } from "../../../utils";
import { Symbol } from "../../symbols";
import { FormatCodeSettings } from "../../tools";
import { Type } from "../../types";
import { CommentRange } from "../comment/CommentRange";
import { CompilerNodeToWrappedType } from "../CompilerNodeToWrappedType";
import { Expression } from "../expression";
import { KindToNodeMappings } from "../kindToNodeMappings.generated";
import { SourceFile } from "../module";
import { Statement } from "../statement";
import { CommentNodeParser, ExtendedParser, isComment } from "../utils";
import { SyntaxList } from "./SyntaxList";
import { TextRange } from "./TextRange";
import { ForEachDescendantTraversalControl, transformRemoveResult, TransformRemoveResult, TransformTraversalControl } from "./TraversalControl";
import { TreeOrder } from "./TreeOrder";

export type NodePropertyToWrappedType<NodeType extends ts.Node, KeyName extends keyof NodeType, NonNullableNodeType = NonNullable<NodeType[KeyName]>> =
  NodeType[KeyName] extends ts.NodeArray<infer ArrayNodeTypeForNullable> | undefined ? CompilerNodeToWrappedType<ArrayNodeTypeForNullable>[] | undefined
    : NodeType[KeyName] extends ts.NodeArray<infer ArrayNodeType> ? CompilerNodeToWrappedType<ArrayNodeType>[]
    : NodeType[KeyName] extends ts.Node ? CompilerNodeToWrappedType<NodeType[KeyName]>
    : NonNullableNodeType extends ts.Node ? CompilerNodeToWrappedType<NonNullableNodeType> | undefined
    : NodeType[KeyName];

export type NodeParentType<NodeType extends ts.Node> = NodeType extends ts.SourceFile ? undefined
  : ts.Node extends NodeType ? CompilerNodeToWrappedType<NodeType["parent"]> | undefined
  : CompilerNodeToWrappedType<NodeType["parent"]>;

/**
 * Compiler transformer factory accepted by `Node#transform()`.
 */
export type NodeTransformerFactory<NodeType extends ts.Node = ts.Node> =
  | ((context: ts.TransformationContext) => (node: NodeType) => ts.Node)
  | ([NodeType] extends [ts.SourceFile] ? ts.CustomTransformerFactory : never);

export class Node<NodeType extends ts.Node = ts.Node> {
  #compilerNode: NodeType | undefined;
  #resolveCompilerNode: (() => NodeType) | undefined;
  #forgottenText: string | undefined;
  #childStringRanges: number[] | undefined;
  #leadingCommentRanges: CommentRange[] | undefined;
  #trailingCommentRanges: CommentRange[] | undefined;
  /** @internal */
  _wrappedChildCount = 0;

  /** @internal */
  readonly _context: ProjectContext;
  /** @internal */
  protected __sourceFile: SourceFile | undefined;

  /** @internal */
  get _sourceFile(): SourceFile {
    if (this.__sourceFile == null)
      throw new errors.InvalidOperationError("Operation cannot be performed on a node that has no source file.");
    return this.__sourceFile;
  }

  /**
   * Gets the underlying compiler node.
   */
  get compilerNode(): NodeType {
    if (this.#compilerNode == null && this.#resolveCompilerNode != null) {
      const resolve = this.#resolveCompilerNode;
      this.#resolveCompilerNode = undefined; // cleared first, so a resolve that comes back here does not recurse
      try {
        this.#compilerNode = resolve();
      } catch (err) {
        // put back, because a node with one still to come is not a forgotten one:
        // dropped, this would report every later access as a node that was removed
        // and lose whatever actually went wrong here
        this.#resolveCompilerNode = resolve;
        throw err;
      }
    }
    if (this.#compilerNode == null) {
      let message = "Attempted to get information from a node that was removed or forgotten.";
      if (this.#forgottenText != null)
        message += `\n\nNode text: ${this.#forgottenText}`;
      if (this._context.shouldSuggestPostOrderTraversal()) {
        message += "\n\nNote: If this occurred while manipulating nodes during a pre-order tree traversal, "
          + "consider traversing in post-order using TreeOrder.Post.";
      }
      throw new errors.InvalidOperationError(message);
    }
    return this.#compilerNode;
  }

  /**
   * Initializes a new instance.
   * @private
   * @param context - Project context.
   * @param node - Underlying node, or a function producing it the first time it is
   * asked for. Parsing a file is what forces the compiler to open the project, and
   * a file the caller has only just written may never be read at all, so a source
   * file created from text is wrapped around the second (see CompilerFactory).
   * @param sourceFile - Source file for the node.
   */
  constructor(
    context: ProjectContext,
    node: NodeType | (() => NodeType),
    sourceFile: SourceFile | undefined,
  ) {
    if (context == null || context.compilerFactory == null) {
      throw new errors.InvalidOperationError(
        "Constructing a node is not supported. Please create a source file from the default export "
          + "of the package and manipulate the source file from there.",
      );
    }

    this._context = context;
    if (typeof node === "function")
      this.#resolveCompilerNode = node;
    else
      this.#compilerNode = node;
    this.__sourceFile = sourceFile;
  }

  /**
   * Releases the node and all its descendants from the underlying node cache and ast.
   *
   * This is useful if you want to improve the performance of manipulation by not tracking this node anymore.
   */
  forget() {
    if (this.wasForgotten())
      return;

    if (this.#compilerNode != null)
      this.forgetDescendants();
    this._forgetOnlyThis();
  }

  /**
   * Forgets the descendants of this node.
   */
  forgetDescendants() {
    const compilerNode = this.compilerNode;
    if (!this._hasWrappedChildren())
      return;

    const compilerFactory = this._context.compilerFactory;
    const sourceFile = this._sourceFile.compilerNode;
    if (ExtendedParser.hasParsedTokens(compilerNode)) {
      const children = ExtendedParser.getCompilerChildren(compilerNode, sourceFile);
      for (let i = 0; i < children.length; i++) {
        const child = children[i];
        const existing = compilerFactory.getExistingNodeFromCompilerNode(child);
        if (existing != null)
          existing.forget();
        else if (child.kind === SyntaxKind.SyntaxList) {
          // syntax lists can contain wrapped children even when the syntax list itself is not in cache
          forgetCachedChildrenOfSyntaxList(child, sourceFile, compilerFactory);
        }
      }
      return;
    }

    const forgetChild = (child: ts.Node) => {
      const existing = compilerFactory.getExistingNodeFromCompilerNode(child);
      if (existing != null)
        existing.forget();
    };

    const jsDocs = (compilerNode as NodeWithJsDoc).jsDoc;
    if (jsDocs != null) {
      for (let i = 0; i < jsDocs.length; i++)
        forgetChild(jsDocs[i]);
    }
    if (compilerNode.kind >= SyntaxKind.FirstNode) {
      compilerNode.forEachChild(forgetChild);
      // only check comments when already parsed since unparsed comment nodes cannot exist in cache
      if (CommentNodeParser.shouldParseChildren(compilerNode) && CommentNodeParser.hasParsedChildren(compilerNode)) {
        const containerChildren = CommentNodeParser.getOrParseChildren(compilerNode, sourceFile);
        for (let i = 0; i < containerChildren.length; i++) {
          const child = containerChildren[i];
          if (isComment(child))
            forgetChild(child);
        }
      }
    }
  }

  /**
   * Only forgets this node.
   * @internal
   */
  _forgetOnlyThis(options?: RemoveSourceFileOptions) {
    if (this.wasForgotten())
      return;

    const compilerNode = this.#compilerNode;
    const compilerFactory = this._context.compilerFactory;
    const compilerParent = compilerNode?.parent;
    if (compilerParent != null) {
      const parent = compilerFactory.getExistingNodeFromCompilerNode(compilerParent);
      if (parent != null)
        parent._wrappedChildCount--;
    }

    this.#storeTextForForgetting();
    compilerFactory.removeNodeFromCache(this, options);
    this._clearInternals();
  }

  /**
   * Releases internal references when the owning project is disposed.
   * @internal
   */
  _dispose() {
    this._clearInternals();
  }

  /**
   * Gets if the compiler node was forgotten.
   *
   * This will be true when the compiler node was forgotten or removed.
   */
  wasForgotten() {
    // a node that has not been asked for its compiler node yet still has one waiting
    return this.#compilerNode == null && this.#resolveCompilerNode == null;
  }

  /**
   * Gets if this node has any wrapped children.
   * @internal
   */
  _hasWrappedChildren() {
    // always consider syntax lists as having warpped children because tracking
    // them is more work than it's worth
    return this._wrappedChildCount > 0 || this.#compilerNode?.kind === SyntaxKind.SyntaxList;
  }

  /**
   * @internal
   *
   * WARNING: This should only be called by the compiler factory!
   */
  _replaceCompilerNodeFromFactory(compilerNode: NodeType) {
    if (compilerNode == null)
      this.#storeTextForForgetting();
    this._clearInternals();
    this.#compilerNode = compilerNode;
  }

  /** @internal */
  #storeTextForForgetting() {
    // this node's own is asked for first, because reading the source file's resolves
    // it, and a node with none of its own has nothing to describe either way
    const compilerNode = this.#compilerNode;
    if (compilerNode == null)
      return;

    // check for undefined here just in case
    const sourceFile = this.__sourceFile;
    const sourceFileCompilerNode = sourceFile == null ? undefined : sourceFile.#compilerNode;
    if (sourceFileCompilerNode == null)
      return;

    const start = compilerNode.getStart(sourceFileCompilerNode);
    const length = compilerNode.end - start;
    const trimmedLength = Math.min(length, 100);
    const text = sourceFileCompilerNode.text.substring(start, start + trimmedLength);
    this.#forgottenText = trimmedLength !== length ? text + "..." : text;
  }

  /** @internal */
  protected _clearInternals() {
    this.#compilerNode = undefined;
    this.#resolveCompilerNode = undefined;
    this.#childStringRanges = undefined;
    if (this.#leadingCommentRanges != null) {
      clearTextRanges(this.#leadingCommentRanges);
      this.#leadingCommentRanges = undefined;
    }
    if (this.#trailingCommentRanges != null) {
      clearTextRanges(this.#trailingCommentRanges);
      this.#trailingCommentRanges = undefined;
    }
  }

  /**
   * Gets the syntax kind.
   */
  getKind() {
    return this.compilerNode.kind;
  }

  /**
   * Gets the syntax kind name.
   */
  getKindName() {
    return getSyntaxKindName(this.compilerNode.kind);
  }

  /** Gets the node's flags. */
  getFlags() {
    return this.compilerNode.flags;
  }

  /**
   * Prints the node using the compiler's printer.
   * @param options - Options.
   */
  print(options: PrintNodeOptions = {}): string {
    const sourceFile = this._sourceFile;
    return this._context.compilerFactory.documentRegistry.printer.printNode(this.compilerNode, {
      // the printer reads the node's comments and original token text out of the
      // file it was parsed from, so the node is printed alongside its own text
      sourceText: sourceFile.getFullText(),
      fileName: sourceFile.getFilePath(),
      removeComments: options.removeComments,
      // the printer writes the line breaks, so a line break the program text owns
      // — one inside a template literal, say — is left as the source has it
      newLine: options.newLineKind ?? this._context.manipulationSettings.getNewLineKind(),
      preserveSourceNewlines: options.preserveSourceNewlines,
      neverAsciiEscape: options.neverAsciiEscape,
      terminateUnterminatedLiterals: options.terminateUnterminatedLiterals,
    });
  }

  /**
   * Gets the symbol or throws an error if it doesn't exist.
   */
  getSymbolOrThrow(message?: string | (() => string)): Symbol {
    return errors.throwIfNullOrUndefined(this.getSymbol(), message ?? "Could not find the node's symbol.", this);
  }

  /**
   * Gets the compiler symbol or undefined if it doesn't exist.
   */
  getSymbol(): Symbol | undefined {
    const boundSymbol = (this.compilerNode as any).symbol as ts.Symbol | undefined;
    if (boundSymbol != null)
      return this._context.compilerFactory.getSymbol(boundSymbol);

    const typeChecker = this._context.typeChecker;
    const typeCheckerSymbol = typeChecker.getSymbolAtLocation(this);
    if (typeCheckerSymbol != null)
      return typeCheckerSymbol;

    const nameNode = (this.compilerNode as any).name as ts.Node | undefined;
    if (nameNode != null) {
      const nameSymbol = this._getNodeFromCompilerNode(nameNode).getSymbol();
      if (nameSymbol != null)
        return nameSymbol;
    }

    // an anonymous declaration — an arrow function, an object literal, a call
    // signature — has no name for the checker to be asked with, so the
    // declaration itself is what has to be asked
    return typeChecker._getSymbolOfDeclaration(this);
  }

  /**
   * Gets the symbols within the current scope that match the provided meaning.
   * @param meaning - Meaning of symbol to filter by.
   */
  getSymbolsInScope(meaning: SymbolFlags): Symbol[] {
    return this._context.typeChecker.getSymbolsInScope(this, meaning);
  }

  /**
   * Gets the specified local symbol by name or throws if it doesn't exist.
   * @param name - Name of the local symbol.
   */
  getLocalOrThrow(name: string, message?: string | (() => string)): Symbol {
    return this.getLocal(name) ?? throwInvalidOperation(message, `Expected to find local symbol with name: ${name}`, this);
  }

  /**
   * Gets the specified local symbol by name or returns undefined if it doesn't exist.
   * @param name - Name of the local symbol.
   */
  getLocal(name: string): Symbol | undefined {
    return this.getLocals().find(s => s.getName() === name);
  }

  /**
   * Gets the symbols the binder placed in this node's own local scope, in declaration order.
   * Nodes that do not hold locals return an empty array.
   */
  getLocals(): Symbol[] {
    return this._context.typeChecker.getLocals(this);
  }

  /**
   * Gets the type of the node.
   */
  getType(): Type {
    return this._context.typeChecker.getTypeAtLocation(this);
  }

  /**
   * If the node contains the provided range (inclusive).
   * @param pos - Start position.
   * @param end - End position.
   */
  containsRange(pos: number, end: number) {
    return this.getPos() <= pos && end <= this.getEnd();
  }

  /**
   * Gets if the specified position is within a string.
   * @param pos - Position.
   */
  isInStringAtPos(pos: number) {
    const compilerNode = this.compilerNode;
    const start = compilerNode.pos;
    const end = compilerNode.end;
    if (pos < start || pos > end)
      errors.throwIfOutOfRange(pos, [start, end], "pos");

    let ranges = this.#childStringRanges;
    if (ranges == null) {
      ranges = [];
      const sourceFile = this._sourceFile.compilerNode;
      const collectStringRanges = (node: ts.Node) => {
        if (node.kind < SyntaxKind.FirstNode) {
          if (isStringKind(node.kind)) {
            ranges!.push(node.getStart(sourceFile), node.end);
          } else if (node.kind === SyntaxKind.EndOfFile) {
            const jsDocs = (node as NodeWithJsDoc).jsDoc;
            if (jsDocs != null) {
              for (let i = 0; i < jsDocs.length; i++)
                collectStringRanges(jsDocs[i]);
            }
          }
          return;
        }
        const jsDocs = (node as NodeWithJsDoc).jsDoc;
        if (jsDocs != null) {
          for (let i = 0; i < jsDocs.length; i++)
            collectStringRanges(jsDocs[i]);
        }
        node.forEachChild(collectStringRanges);
      };

      if (compilerNode.kind === SyntaxKind.SyntaxList) {
        const children = this._getCompilerChildren();
        for (let i = 0; i < children.length; i++)
          collectStringRanges(children[i]);
      } else {
        const jsDocs = (compilerNode as NodeWithJsDoc).jsDoc;
        if (jsDocs != null) {
          for (let i = 0; i < jsDocs.length; i++)
            collectStringRanges(jsDocs[i]);
        }
        if (compilerNode.kind >= SyntaxKind.FirstNode)
          compilerNode.forEachChild(collectStringRanges);
      }

      this.#childStringRanges = ranges;
    }

    let bottom = 0;
    let top = (ranges.length >>> 1) - 1;
    while (bottom <= top) {
      const mid = (bottom + top) >>> 1;
      const rangeIndex = mid * 2;
      if (pos <= ranges[rangeIndex])
        top = mid - 1;
      else if (pos >= ranges[rangeIndex + 1] - 1)
        bottom = mid + 1;
      else
        return true;
    }

    return false;
  }

  /**
   * Gets the node as the specified kind if it is equal to that kind, otherwise throws.
   * @param kind - Syntax kind.
   */
  asKindOrThrow<TKind extends SyntaxKind>(kind: TKind, message?: string | (() => string)): KindToNodeMappings[TKind] {
    if (this.getKind() === kind)
      return this as unknown as KindToNodeMappings[TKind];
    throwInvalidOperation(message, `Expected the node to be of kind ${getSyntaxKindName(kind)}, but it was ${getSyntaxKindName(this.getKind())}.`, this);
  }

  /**
   * Returns if the node is the specified kind.
   *
   * This is a type guard.
   * @param kind - Syntax kind.
   */
  isKind<TKind extends SyntaxKind>(kind: TKind): this is KindToNodeMappings[TKind] {
    return this.getKind() === kind;
  }

  /**
   * Gets the node as the specified kind if it is equal to that kind, otherwise returns undefined.
   * @param kind - Syntax kind.
   */
  asKind<TKind extends SyntaxKind>(kind: TKind): KindToNodeMappings[TKind] | undefined {
    if (this.isKind(kind))
      return this;
    else
      return undefined;
  }

  /**
   * Gets the first child by a condition or throws.
   * @param condition - Condition.
   */
  getFirstChildOrThrow<T extends Node>(condition?: (node: Node) => node is T, message?: string | (() => string)): T;
  /**
   * Gets the first child by a condition or throws.
   * @param condition - Condition.
   */
  getFirstChildOrThrow(condition?: (node: Node) => boolean, message?: string | (() => string)): Node;
  getFirstChildOrThrow(condition?: (node: Node) => boolean, message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getFirstChild(condition), message ?? "Could not find a child that matched the specified condition.", this);
  }

  /**
   * Gets the first child by a condition.
   * @param condition - Condition.
   */
  getFirstChild<T extends Node>(condition?: (node: Node) => node is T): T | undefined;
  /**
   * Gets the first child by a condition.
   * @param condition - Condition.
   */
  getFirstChild(condition?: (node: Node) => boolean): Node | undefined;
  getFirstChild(condition?: (node: Node) => boolean) {
    const children = this._getCompilerChildren();
    const len = children.length;
    if (len === 0)
      return undefined;

    const compilerFactory = this._context.compilerFactory;
    const sourceFile = this._sourceFile;
    if (condition == null)
      return compilerFactory.getNodeFromCompilerNode(children[0], sourceFile);

    for (let i = 0; i < len; i++) {
      const child = compilerFactory.getNodeFromCompilerNode(children[i], sourceFile);
      if (condition(child))
        return child;
    }
    return undefined;
  }

  /**
   * Gets the last child by a condition or throws.
   * @param condition - Condition.
   */
  getLastChildOrThrow<T extends Node>(condition?: (node: Node) => node is T, message?: string | (() => string)): T;
  /**
   * Gets the last child by a condition or throws.
   * @param condition - Condition.
   */
  getLastChildOrThrow(condition?: (node: Node) => boolean, message?: string | (() => string)): Node;
  getLastChildOrThrow(condition?: (node: Node) => boolean, message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getLastChild(condition), message ?? "Could not find a child that matched the specified condition.", this);
  }

  /**
   * Gets the last child by a condition.
   * @param condition - Condition.
   */
  getLastChild<T extends Node>(condition?: (node: Node) => node is T): T | undefined;
  /**
   * Gets the last child by a condition.
   * @param condition - Condition.
   */
  getLastChild(condition?: (node: Node) => boolean): Node | undefined;
  getLastChild(condition?: (node: Node) => boolean): Node | undefined {
    const children = this._getCompilerChildren();
    const len = children.length;
    if (len === 0)
      return undefined;

    const compilerFactory = this._context.compilerFactory;
    const sourceFile = this._sourceFile;
    if (condition == null)
      return compilerFactory.getNodeFromCompilerNode(children[len - 1], sourceFile);

    for (let i = len - 1; i >= 0; i--) {
      const child = compilerFactory.getNodeFromCompilerNode(children[i], sourceFile);
      if (condition(child))
        return child;
    }
    return undefined;
  }

  /**
   * Gets the first descendant by a condition or throws.
   * @param condition - Condition.
   */
  getFirstDescendantOrThrow<T extends Node>(condition?: (node: Node) => node is T, message?: string | (() => string)): T;
  /**
   * Gets the first descendant by a condition or throws.
   * @param condition - Condition.
   */
  getFirstDescendantOrThrow(condition?: (node: Node) => boolean, message?: string | (() => string)): Node;
  getFirstDescendantOrThrow(condition?: (node: Node) => boolean, message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(
      this.getFirstDescendant(condition),
      message ?? "Could not find a descendant that matched the specified condition.",
      this,
    );
  }

  /**
   * Gets the first descendant by a condition.
   * @param condition - Condition.
   */
  getFirstDescendant<T extends Node>(condition?: (node: Node) => node is T): T | undefined;
  /**
   * Gets the first descendant by a condition.
   * @param condition - Condition.
   */
  getFirstDescendant(condition?: (node: Node) => boolean): Node | undefined;
  getFirstDescendant(condition?: (node: Node) => boolean) {
    if (condition == null)
      return this.getFirstChild();

    const compilerNode = this.compilerNode;
    const sourceFileNode = this._sourceFile;
    const sourceFile = sourceFileNode.compilerNode;
    const compilerFactory = this._context.compilerFactory;
    const findFirst = (node: ts.Node): Node | undefined => {
      const children = ExtendedParser.getCompilerChildren(node, sourceFile);
      for (let i = 0; i < children.length; i++) {
        const compilerChild = children[i];
        const child = compilerFactory.getNodeFromCompilerNode(compilerChild, sourceFileNode);
        if (condition(child))
          return child;
        if (compilerChild.kind >= SyntaxKind.FirstNode || compilerChild.kind === SyntaxKind.EndOfFile) {
          const found = findFirst(compilerChild);
          if (found != null)
            return found;
        }
      }
      return undefined;
    };

    return findFirst(compilerNode);
  }

  /**
   * Gets the previous sibling or throws.
   * @param condition - Optional condition for getting the previous sibling.
   */
  getPreviousSiblingOrThrow<T extends Node>(condition?: (node: Node) => node is T, message?: string | (() => string)): T;
  /**
   * Gets the previous sibling or throws.
   * @param condition - Optional condition for getting the previous sibling.
   */
  getPreviousSiblingOrThrow(condition?: (node: Node) => boolean, message?: string | (() => string)): Node;
  getPreviousSiblingOrThrow(condition?: (node: Node) => boolean, message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getPreviousSibling(condition), message ?? "Could not find the previous sibling.", this);
  }

  /**
   * Gets the previous sibling.
   * @param condition - Optional condition for getting the previous sibling.
   */
  getPreviousSibling<T extends Node>(condition?: (node: Node) => node is T): T | undefined;
  /**
   * Gets the previous sibling.
   * @param condition - Optional condition for getting the previous sibling.
   */
  getPreviousSibling(condition?: (node: Node) => boolean): Node | undefined;
  getPreviousSibling(condition?: (node: Node) => boolean): Node | undefined {
    const compilerNode = this.compilerNode;
    const children = this.#getSiblingCompilerChildren();
    const index = indexOfCompilerChild(children, compilerNode);
    const end = index === -1 ? children.length : index;
    if (end === 0)
      return undefined;

    const compilerFactory = this._context.compilerFactory;
    const sourceFile = this._sourceFile;
    if (condition == null)
      return compilerFactory.getNodeFromCompilerNode(children[end - 1], sourceFile);

    for (let i = end - 1; i >= 0; i--) {
      const sibling = compilerFactory.getNodeFromCompilerNode(children[i], sourceFile);
      if (condition(sibling))
        return sibling;
    }
    return undefined;
  }

  /**
   * Gets the next sibling or throws.
   * @param condition - Optional condition for getting the next sibling.
   */
  getNextSiblingOrThrow<T extends Node>(condition?: (node: Node) => node is T, message?: string | (() => string)): T;
  /**
   * Gets the next sibling or throws.
   * @param condition - Optional condition for getting the next sibling.
   */
  getNextSiblingOrThrow(condition?: (node: Node) => boolean, message?: string | (() => string)): Node;
  getNextSiblingOrThrow(condition?: (node: Node) => boolean, message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getNextSibling(condition), message ?? "Could not find the next sibling.", this);
  }

  /**
   * Gets the next sibling.
   * @param condition - Optional condition for getting the next sibling.
   */
  getNextSibling<T extends Node>(condition?: (node: Node) => node is T): T | undefined;
  /**
   * Gets the next sibling.
   * @param condition - Optional condition for getting the next sibling.
   */
  getNextSibling(condition?: (node: Node) => boolean): Node | undefined;
  getNextSibling(condition?: (node: Node) => boolean): Node | undefined {
    const compilerNode = this.compilerNode;
    const children = this.#getSiblingCompilerChildren();
    const index = indexOfCompilerChild(children, compilerNode);
    if (index === -1 || index + 1 >= children.length)
      return undefined;

    const compilerFactory = this._context.compilerFactory;
    const sourceFile = this._sourceFile;
    if (condition == null)
      return compilerFactory.getNodeFromCompilerNode(children[index + 1], sourceFile);

    for (let i = index + 1; i < children.length; i++) {
      const sibling = compilerFactory.getNodeFromCompilerNode(children[i], sourceFile);
      if (condition(sibling))
        return sibling;
    }
    return undefined;
  }

  /**
   * Gets the previous siblings.
   *
   * Note: Closest sibling is the zero index.
   */
  getPreviousSiblings(): Node[] {
    const compilerNode = this.compilerNode;
    const children = this.#getSiblingCompilerChildren();
    const index = indexOfCompilerChild(children, compilerNode);
    const end = index === -1 ? children.length : index;
    if (end === 0)
      return [];
    const compilerFactory = this._context.compilerFactory;
    const sourceFile = this._sourceFile;
    const result = new Array<Node>(end);
    for (let i = end - 1, j = 0; i >= 0; i--, j++)
      result[j] = compilerFactory.getNodeFromCompilerNode(children[i], sourceFile);
    return result;
  }

  /**
   * Gets the next siblings.
   *
   * Note: Closest sibling is the zero index.
   */
  getNextSiblings(): Node[] {
    const compilerNode = this.compilerNode;
    const children = this.#getSiblingCompilerChildren();
    const index = indexOfCompilerChild(children, compilerNode);
    if (index === -1 || index + 1 >= children.length)
      return [];
    const compilerFactory = this._context.compilerFactory;
    const sourceFile = this._sourceFile;
    const count = children.length - index - 1;
    const result = new Array<Node>(count);
    for (let i = 0; i < count; i++)
      result[i] = compilerFactory.getNodeFromCompilerNode(children[index + 1 + i], sourceFile);
    return result;
  }

  /**
   * Gets all the children of the node.
   */
  getChildren(): Node[] {
    const compilerChildren = this._getCompilerChildren();
    const len = compilerChildren.length;
    if (len === 0)
      return [];
    const compilerFactory = this._context.compilerFactory;
    const sourceFile = this._sourceFile;
    const result = new Array<Node>(len);
    for (let i = 0; i < len; i++)
      result[i] = compilerFactory.getNodeFromCompilerNode(compilerChildren[i], sourceFile);
    return result;
  }

  /**
   * Gets the child at the specified index.
   * @param index - Index of the child.
   */
  getChildAtIndex(index: number): Node {
    return this._getNodeFromCompilerNode(this._getCompilerChildAtIndex(index));
  }

  /**
   * @internal
   */
  *_getChildrenIterator(): IterableIterator<Node> {
    for (const compilerChild of this._getCompilerChildren())
      yield this._getNodeFromCompilerNode(compilerChild);
  }

  /**
   * @internal
   */
  *_getChildrenInCacheIterator(): IterableIterator<Node> {
    const compilerNode = this.compilerNode;
    if (!this._hasWrappedChildren())
      return;

    const compilerFactory = this._context.compilerFactory;
    const sourceFile = this._sourceFile;
    const compilerSourceFile = sourceFile.compilerNode;

    if (ExtendedParser.hasParsedTokens(compilerNode)) {
      const children = ExtendedParser.getCompilerChildren(compilerNode, compilerSourceFile);
      for (let i = 0; i < children.length; i++) {
        const child = children[i];
        const existing = compilerFactory.getExistingNodeFromCompilerNode(child);
        if (existing != null)
          yield existing;
        else if (child.kind === SyntaxKind.SyntaxList) {
          // always return syntax lists because their children could be in the cache
          yield compilerFactory.getNodeFromCompilerNode(child, sourceFile);
        }
      }
      return;
    }

    const jsDocs = (compilerNode as NodeWithJsDoc).jsDoc;
    if (jsDocs != null) {
      for (let i = 0; i < jsDocs.length; i++) {
        const existing = compilerFactory.getExistingNodeFromCompilerNode(jsDocs[i]);
        if (existing != null)
          yield existing;
      }
    }

    if (compilerNode.kind >= SyntaxKind.FirstNode) {
      if (CommentNodeParser.shouldParseChildren(compilerNode) && CommentNodeParser.hasParsedChildren(compilerNode)) {
        const children = ExtendedParser.getCompilerForEachChildren(compilerNode, compilerSourceFile);
        for (let i = 0; i < children.length; i++) {
          const existing = compilerFactory.getExistingNodeFromCompilerNode(children[i]);
          if (existing != null)
            yield existing;
        }
      } else {
        const cachedChildren: Node[] = [];
        compilerNode.forEachChild(child => {
          const existing = compilerFactory.getExistingNodeFromCompilerNode(child);
          if (existing != null)
            cachedChildren.push(existing);
        });
        for (let i = 0; i < cachedChildren.length; i++)
          yield cachedChildren[i];
      }
    }
  }

  /**
   * Gets the child syntax list or throws if it doesn't exist.
   */
  getChildSyntaxListOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getChildSyntaxList(), message ?? "A child syntax list was expected.", this);
  }

  /**
   * Gets the child syntax list if it exists.
   */
  getChildSyntaxList(): SyntaxList | undefined {
    const syntaxList = getCompilerChildSyntaxList(this.compilerNode, this._sourceFile.compilerNode);
    return syntaxList == null ? undefined : (this._getNodeFromCompilerNode(syntaxList) as SyntaxList);
  }

  /**
   * Invokes the `cbNode` callback for each child and the `cbNodeArray` for every array of nodes stored in properties of the node.
   * If `cbNodeArray` is not defined, then it will pass every element of the array to `cbNode`.
   * @returns The first truthy value returned by a callback.
   * @param cbNode - Callback invoked for each child.
   * @param cbNodeArray - Callback invoked for each array of nodes.
   */
  forEachChild<T>(cbNode: (node: Node) => T | undefined, cbNodeArray?: (nodes: Node[]) => T | undefined): T | undefined {
    const compilerNode = this.compilerNode;
    if (compilerNode.kind < SyntaxKind.FirstNode)
      return undefined;

    const compilerFactory = this._context.compilerFactory;
    const sourceFile = this.__sourceFile;

    // Get all the nodes from the compiler's forEachChild. Taking this snapshot prevents the results of
    // .forEachChild from returning out of date nodes due to a manipulation or deletion
    if (cbNodeArray == null) {
      let snapshots: Node[] | undefined;
      compilerNode.forEachChild(node => {
        // use function block to ensure a truthy value is not returned
        const wrapped = compilerFactory.getNodeFromCompilerNode(node, sourceFile ?? this._sourceFile);
        if (snapshots == null)
          snapshots = [wrapped];
        else
          snapshots.push(wrapped);
      });

      if (snapshots == null)
        return undefined;

      for (let i = 0; i < snapshots.length; i++) {
        const snapshot = snapshots[i];
        if (snapshot.#compilerNode != null) {
          const returnValue = cbNode(snapshot);
          if (returnValue)
            return returnValue;
        }
      }
      return undefined;
    }

    let snapshots: (Node | Node[])[] | undefined;
    compilerNode.forEachChild(
      node => {
        const wrapped = compilerFactory.getNodeFromCompilerNode(node, sourceFile ?? this._sourceFile);
        if (snapshots == null)
          snapshots = [wrapped];
        else
          snapshots.push(wrapped);
      },
      nodes => {
        const sf = sourceFile ?? this._sourceFile;
        const wrappedNodes = new Array<Node>(nodes.length);
        for (let i = 0; i < nodes.length; i++)
          wrappedNodes[i] = compilerFactory.getNodeFromCompilerNode(nodes[i], sf);
        if (snapshots == null)
          snapshots = [wrappedNodes];
        else
          snapshots.push(wrappedNodes);
      },
    );

    if (snapshots == null)
      return undefined;

    // now send them to the user
    for (let i = 0; i < snapshots.length; i++) {
      const snapshot = snapshots[i];
      if (snapshot instanceof Array) {
        const filteredNodes = filterForgottenNodes(snapshot);
        if (filteredNodes.length > 0) {
          const returnValue = cbNodeArray(filteredNodes);
          if (returnValue)
            return returnValue;
        }
      } else if (snapshot.#compilerNode != null) {
        const returnValue = cbNode(snapshot);
        if (returnValue)
          return returnValue;
      }
    }

    return undefined;
  }

  /**
   * Invokes the `cbNode` callback for each descendant and the `cbNodeArray` for every array of nodes stored in properties of the node and descendant nodes.
   * If `cbNodeArray` is not defined, then it will pass every element of the array to `cbNode`.
   *
   * @returns The first truthy value returned by a callback.
   * @remarks There exists a `traversal` object on the second parameter that allows various control of iteration.
   * @param cbNode - Callback invoked for each descendant.
   * @param cbNodeArray - Callback invoked for each array of nodes.
   */
  forEachDescendant<T>(
    cbNode: (node: Node, traversal: ForEachDescendantTraversalControl) => T | undefined,
    cbNodeArray?: (nodes: Node[], traversal: ForEachDescendantTraversalControl) => T | undefined,
  ): T | undefined;
  /**
   * Invokes the `cbNode` callback for each descendant and the `cbNodeArray` for every array of nodes stored in properties of the node and descendant nodes
   * in the specified tree order.
   * If `cbNodeArray` is not defined, then it will pass every element of the array to `cbNode`.
   *
   * @returns The first truthy value returned by a callback.
   * @remarks There exists a `traversal` object on the second parameter that allows various control of iteration.
   * @param order - Order to traverse the tree.
   * @param cbNode - Callback invoked for each descendant.
   * @param cbNodeArray - Callback invoked for each array of nodes.
   */
  forEachDescendant<T>(
    order: TreeOrder,
    cbNode: (node: Node, traversal: ForEachDescendantTraversalControl) => T | undefined,
    cbNodeArray?: (nodes: Node[], traversal: ForEachDescendantTraversalControl) => T | undefined,
  ): T | undefined;
  forEachDescendant<T>(
    orderOrCbNode: TreeOrder | ((node: Node, traversal: ForEachDescendantTraversalControl) => T | undefined),
    cbNodeOrArray?:
      | ((node: Node, traversal: ForEachDescendantTraversalControl) => T | undefined)
      | ((nodes: Node[], traversal: ForEachDescendantTraversalControl) => T | undefined),
    maybeCbNodeArray?: (nodes: Node[], traversal: ForEachDescendantTraversalControl) => T | undefined,
  ): T | undefined {
    let order: TreeOrder;
    let cbNode: (node: Node, traversal: ForEachDescendantTraversalControl) => T | undefined;
    let cbNodeArray: ((nodes: Node[], traversal: ForEachDescendantTraversalControl) => T | undefined) | undefined;

    if (typeof orderOrCbNode === "function") {
      order = TreeOrder.Pre;
      cbNode = orderOrCbNode;
      cbNodeArray = cbNodeOrArray as ((nodes: Node[], traversal: ForEachDescendantTraversalControl) => T | undefined) | undefined;
    } else {
      order = orderOrCbNode;
      cbNode = cbNodeOrArray as (node: Node, traversal: ForEachDescendantTraversalControl) => T | undefined;
      cbNodeArray = maybeCbNodeArray;
    }

    if (order !== TreeOrder.Pre && order !== TreeOrder.Post)
      return errors.throwNotImplementedForNeverValueError(order);

    // verify this node is not forgotten before entering traversal tracking
    const rootCompilerNode = this.compilerNode;
    if (rootCompilerNode.kind < SyntaxKind.FirstNode)
      return undefined;

    this._context.enterTraversal(order);
    try {
      if (cbNodeArray == null) {
        return order === TreeOrder.Pre
          ? this.#forEachDescendantPre(rootCompilerNode, cbNode)
          : this.#forEachDescendantPost(rootCompilerNode, cbNode);
      }
      return this.#forEachDescendantWithArray(rootCompilerNode, order, cbNode, cbNodeArray);
    } finally {
      this._context.exitTraversal();
    }
  }

  /** @internal */
  #forEachDescendantPre<T>(
    rootCompilerNode: ts.Node,
    cbNode: (node: Node, traversal: ForEachDescendantTraversalControl) => T | undefined,
  ): T | undefined {
    const compilerFactory = this._context.compilerFactory;
    const sourceFile = this._sourceFile;
    // reuse a single flat stack for child snapshots across the traversal without shrinking its backing store
    const stack: Node[] = [];
    let stackLen = 0;
    // bitmask: 1 = stop, 2 = up, 4 = skip
    let flags = 0;
    const traversalControl: ForEachDescendantTraversalControl = {
      stop: () => {
        flags |= 1;
      },
      up: () => {
        flags |= 2;
      },
      skip: () => {
        flags |= 4;
      },
    };
    const pushChild = (compilerChild: ts.Node) => {
      stack[stackLen++] = compilerFactory.getNodeFromCompilerNode(compilerChild, sourceFile);
    };

    const visit = (compilerParent: ts.Node): T | undefined => {
      const start = stackLen;
      compilerParent.forEachChild(pushChild);
      const end = stackLen;
      if (start === end)
        return undefined;

      for (let i = start; i < end; i++) {
        const child = stack[i];
        if (child.#compilerNode == null)
          continue;

        const returnValue = cbNode(child, traversalControl);
        if (returnValue) {
          flags &= ~6;
          stackLen = start;
          return returnValue;
        }
        if (flags !== 0) {
          if ((flags & 1) !== 0) {
            stackLen = start;
            return undefined;
          }
          if ((flags & 2) !== 0) {
            flags = 0;
            stackLen = start;
            return undefined;
          }
          flags = 0;
          continue;
        }

        const childCompilerNode = child.#compilerNode;
        if (childCompilerNode != null && childCompilerNode.kind >= SyntaxKind.FirstNode) {
          const childResult = visit(childCompilerNode);
          if (childResult || flags !== 0) {
            stackLen = start;
            return childResult;
          }
        }
      }

      stackLen = start;
      return undefined;
    };

    return visit(rootCompilerNode);
  }

  /** @internal */
  #forEachDescendantPost<T>(
    rootCompilerNode: ts.Node,
    cbNode: (node: Node, traversal: ForEachDescendantTraversalControl) => T | undefined,
  ): T | undefined {
    const compilerFactory = this._context.compilerFactory;
    const sourceFile = this._sourceFile;
    const stack: Node[] = [];
    let stackLen = 0;
    // bitmask: 1 = stop, 2 = up
    let flags = 0;
    const traversalControl: ForEachDescendantTraversalControl = {
      stop: () => {
        flags |= 1;
      },
      up: () => {
        flags |= 2;
      },
      // descendants are already visited before the callback runs in post-order
      skip: () => {},
    };
    const pushChild = (compilerChild: ts.Node) => {
      stack[stackLen++] = compilerFactory.getNodeFromCompilerNode(compilerChild, sourceFile);
    };

    const visit = (compilerParent: ts.Node): T | undefined => {
      const start = stackLen;
      compilerParent.forEachChild(pushChild);
      const end = stackLen;
      if (start === end)
        return undefined;

      for (let i = start; i < end; i++) {
        const child = stack[i];
        const childCompilerNode = child.#compilerNode;
        if (childCompilerNode == null)
          continue;

        if (childCompilerNode.kind >= SyntaxKind.FirstNode) {
          const childResult = visit(childCompilerNode);
          if (childResult || flags !== 0) {
            stackLen = start;
            return childResult;
          }
        }

        if (child.#compilerNode == null)
          continue;

        const returnValue = cbNode(child, traversalControl);
        if (returnValue) {
          flags &= ~2;
          stackLen = start;
          return returnValue;
        }
        if (flags !== 0) {
          if ((flags & 1) !== 0) {
            stackLen = start;
            return undefined;
          }
          flags = 0;
          stackLen = start;
          return undefined;
        }
      }

      stackLen = start;
      return undefined;
    };

    return visit(rootCompilerNode);
  }

  /** @internal */
  #forEachDescendantWithArray<T>(
    rootCompilerNode: ts.Node,
    order: TreeOrder,
    cbNode: (node: Node, traversal: ForEachDescendantTraversalControl) => T | undefined,
    cbNodeArray: (nodes: Node[], traversal: ForEachDescendantTraversalControl) => T | undefined,
  ): T | undefined {
    const compilerFactory = this._context.compilerFactory;
    const sourceFile = this._sourceFile;
    const stack: (Node | Node[])[] = [];
    let stackLen = 0;
    let flags = 0;
    const traversalControl: ForEachDescendantTraversalControl = order === TreeOrder.Pre
      ? {
        stop: () => {
          flags |= 1;
        },
        up: () => {
          flags |= 2;
        },
        skip: () => {
          flags |= 4;
        },
      }
      : {
        stop: () => {
          flags |= 1;
        },
        up: () => {
          flags |= 2;
        },
        skip: () => {},
      };
    const pushChild = (compilerChild: ts.Node) => {
      stack[stackLen++] = compilerFactory.getNodeFromCompilerNode(compilerChild, sourceFile);
    };
    const pushChildArray = (compilerChildren: ts.NodeArray<ts.Node>) => {
      const wrappedNodes = new Array<Node>(compilerChildren.length);
      for (let i = 0; i < compilerChildren.length; i++)
        wrappedNodes[i] = compilerFactory.getNodeFromCompilerNode(compilerChildren[i], sourceFile);
      stack[stackLen++] = wrappedNodes;
    };

    if (order === TreeOrder.Pre) {
      const visitPreWithArray = (compilerParent: ts.Node): T | undefined => {
        const start = stackLen;
        compilerParent.forEachChild(pushChild, pushChildArray);
        const end = stackLen;
        if (start === end)
          return undefined;

        for (let i = start; i < end; i++) {
          const item = stack[i];
          if (item instanceof Array) {
            const filteredNodes = filterForgottenNodes(item);
            if (filteredNodes.length === 0)
              continue;

            const returnValue = cbNodeArray(filteredNodes, traversalControl);
            if (returnValue) {
              flags &= ~6;
              stackLen = start;
              return returnValue;
            }
            if (flags !== 0) {
              if ((flags & 1) !== 0) {
                stackLen = start;
                return undefined;
              }
              if ((flags & 2) !== 0) {
                flags = 0;
                stackLen = start;
                return undefined;
              }
              flags = 0;
              continue;
            }

            for (let j = 0; j < filteredNodes.length; j++) {
              if (flags !== 0) {
                if ((flags & 1) !== 0) {
                  stackLen = start;
                  return undefined;
                }
                flags = 0;
                stackLen = start;
                return undefined;
              }
              const cn = filteredNodes[j].#compilerNode;
              if (cn != null && cn.kind >= SyntaxKind.FirstNode) {
                const innerResult = visitPreWithArray(cn);
                if (innerResult || flags !== 0) {
                  stackLen = start;
                  return innerResult;
                }
              }
            }
          } else {
            if (item.#compilerNode == null)
              continue;

            const returnValue = cbNode(item, traversalControl);
            if (returnValue) {
              flags &= ~6;
              stackLen = start;
              return returnValue;
            }
            if (flags !== 0) {
              if ((flags & 1) !== 0) {
                stackLen = start;
                return undefined;
              }
              if ((flags & 2) !== 0) {
                flags = 0;
                stackLen = start;
                return undefined;
              }
              flags = 0;
              continue;
            }

            const cn = item.#compilerNode;
            if (cn != null && cn.kind >= SyntaxKind.FirstNode) {
              const innerResult = visitPreWithArray(cn);
              if (innerResult || flags !== 0) {
                stackLen = start;
                return innerResult;
              }
            }
          }
        }

        stackLen = start;
        return undefined;
      };

      return visitPreWithArray(rootCompilerNode);
    }

    const visitPostWithArray = (compilerParent: ts.Node): T | undefined => {
      const start = stackLen;
      compilerParent.forEachChild(pushChild, pushChildArray);
      const end = stackLen;
      if (start === end)
        return undefined;

      for (let i = start; i < end; i++) {
        const item = stack[i];
        if (item instanceof Array) {
          const filteredNodes = filterForgottenNodes(item);
          if (filteredNodes.length === 0)
            continue;

          for (let j = 0; j < filteredNodes.length; j++) {
            if (flags !== 0) {
              stackLen = start;
              return undefined;
            }
            const cn = filteredNodes[j].#compilerNode;
            if (cn != null && cn.kind >= SyntaxKind.FirstNode) {
              const innerResult = visitPostWithArray(cn);
              if (innerResult || flags !== 0) {
                stackLen = start;
                return innerResult;
              }
            }
          }

          if (flags !== 0) {
            stackLen = start;
            return undefined;
          }

          const finalNodes = filterForgottenNodes(filteredNodes);
          if (finalNodes.length === 0)
            continue;

          const returnValue = cbNodeArray(finalNodes, traversalControl);
          if (returnValue) {
            flags &= ~2;
            stackLen = start;
            return returnValue;
          }
          if (flags !== 0) {
            if ((flags & 1) !== 0) {
              stackLen = start;
              return undefined;
            }
            flags = 0;
            stackLen = start;
            return undefined;
          }
        } else {
          const cn = item.#compilerNode;
          if (cn == null)
            continue;

          if (cn.kind >= SyntaxKind.FirstNode) {
            const innerResult = visitPostWithArray(cn);
            if (innerResult || flags !== 0) {
              stackLen = start;
              return innerResult;
            }
          }

          if (item.#compilerNode == null)
            continue;

          const returnValue = cbNode(item, traversalControl);
          if (returnValue) {
            flags &= ~2;
            stackLen = start;
            return returnValue;
          }
          if (flags !== 0) {
            if ((flags & 1) !== 0) {
              stackLen = start;
              return undefined;
            }
            flags = 0;
            stackLen = start;
            return undefined;
          }
        }
      }

      stackLen = start;
      return undefined;
    };

    return visitPostWithArray(rootCompilerNode);
  }

  /**
   * Gets the child nodes passed to the delegate of `node.forEachChild(child => {})` as an array.
   */
  forEachChildAsArray() {
    const compilerNode = this.compilerNode;
    if (compilerNode.kind < SyntaxKind.FirstNode)
      return [];
    const compilerFactory = this._context.compilerFactory;
    const sourceFile = this._sourceFile;
    const children: Node[] = [];
    compilerNode.forEachChild(child => {
      children.push(compilerFactory.getNodeFromCompilerNode(child, sourceFile));
    });
    return children;
  }

  /**
   * Gets the descendant nodes passed to the delegate of `node.forEachDescendant(descendant => {})` as an array.
   * @param order - Order to traverse the tree (defaults to `TreeOrder.Pre`).
   */
  forEachDescendantAsArray(order: TreeOrder = TreeOrder.Pre) {
    if (order !== TreeOrder.Pre && order !== TreeOrder.Post)
      return errors.throwNotImplementedForNeverValueError(order);

    const compilerNode = this.compilerNode;
    if (compilerNode.kind < SyntaxKind.FirstNode)
      return [];

    const compilerFactory = this._context.compilerFactory;
    const sourceFile = this._sourceFile;
    const descendants: Node[] = [];
    if (order === TreeOrder.Pre) {
      const visitPre = (child: ts.Node) => {
        descendants.push(compilerFactory.getNodeFromCompilerNode(child, sourceFile));
        if (child.kind >= SyntaxKind.FirstNode)
          child.forEachChild(visitPre);
      };
      compilerNode.forEachChild(visitPre);
    } else {
      const visitPost = (child: ts.Node) => {
        if (child.kind >= SyntaxKind.FirstNode)
          child.forEachChild(visitPost);
        descendants.push(compilerFactory.getNodeFromCompilerNode(child, sourceFile));
      };
      compilerNode.forEachChild(visitPost);
    }

    return descendants;
  }

  /**
   * Gets the node's descendants.
   * @param order - Order to traverse the tree (defaults to `TreeOrder.Pre`).
   */
  getDescendants(order: TreeOrder = TreeOrder.Pre): Node[] {
    if (order !== TreeOrder.Pre && order !== TreeOrder.Post)
      return errors.throwNotImplementedForNeverValueError(order);

    const compilerNode = this.compilerNode;
    const sourceFileNode = this._sourceFile;
    const sourceFile = sourceFileNode.compilerNode;
    const compilerFactory = this._context.compilerFactory;
    const descendants: Node[] = [];

    if (order === TreeOrder.Pre) {
      const collectPre = (node: ts.Node) => {
        const children = ExtendedParser.getCompilerChildren(node, sourceFile);
        for (let i = 0; i < children.length; i++) {
          const child = children[i];
          descendants.push(compilerFactory.getNodeFromCompilerNode(child, sourceFileNode));
          if (child.kind >= SyntaxKind.FirstNode || child.kind === SyntaxKind.EndOfFile)
            collectPre(child);
        }
      };
      collectPre(compilerNode);
    } else {
      const collectPost = (node: ts.Node) => {
        const children = ExtendedParser.getCompilerChildren(node, sourceFile);
        for (let i = 0; i < children.length; i++) {
          const child = children[i];
          if (child.kind >= SyntaxKind.FirstNode || child.kind === SyntaxKind.EndOfFile)
            collectPost(child);
          descendants.push(compilerFactory.getNodeFromCompilerNode(child, sourceFileNode));
        }
      };
      collectPost(compilerNode);
    }

    return descendants;
  }

  /**
   * Gets the node's descendants as an iterator.
   * @internal
   */
  *_getDescendantsIterator(order: TreeOrder = TreeOrder.Pre): IterableIterator<Node> {
    for (const descendant of this._getCompilerDescendantsIterator(order))
      yield this._getNodeFromCompilerNode(descendant);
  }

  /**
   * Gets the node's descendant statements and any arrow function statement-like expressions (ex. returns the expression `5` in `() => 5`).
   * @param order - Order to traverse the tree (defaults to `TreeOrder.Pre`).
   */
  getDescendantStatements(order: TreeOrder = TreeOrder.Pre): (Statement | Expression)[] {
    if (order !== TreeOrder.Pre && order !== TreeOrder.Post)
      return errors.throwNotImplementedForNeverValueError(order);

    type NodeWithStatements = ts.Node & { statements?: ts.NodeArray<ts.Statement> };
    const compilerNode = this.compilerNode;
    const compilerFactory = this._context.compilerFactory;
    const sourceFile = this._sourceFile;
    const statements: (Statement | Expression)[] = [];
    const handleNode = (node: ts.Node) => {
      const nodeStatements = (node as NodeWithStatements).statements;
      if (nodeStatements != null) {
        for (let i = 0; i < nodeStatements.length; i++) {
          const statement = nodeStatements[i];
          if (order === TreeOrder.Pre)
            statements.push(compilerFactory.getNodeFromCompilerNode(statement, sourceFile));
          handleNode(statement);
          if (order === TreeOrder.Post)
            statements.push(compilerFactory.getNodeFromCompilerNode(statement, sourceFile));
        }
        return;
      }

      if (node.kind === SyntaxKind.ArrowFunction) {
        const arrowFunction = node as ts.ArrowFunction;
        for (let i = 0; i < arrowFunction.parameters.length; i++)
          handleNode(arrowFunction.parameters[i]);
        if (arrowFunction.body.kind !== SyntaxKind.Block) {
          if (order === TreeOrder.Pre)
            statements.push(compilerFactory.getNodeFromCompilerNode(arrowFunction.body, sourceFile));
          handleNode(arrowFunction.body);
          if (order === TreeOrder.Post)
            statements.push(compilerFactory.getNodeFromCompilerNode(arrowFunction.body, sourceFile));
        } else {
          handleNode(arrowFunction.body);
        }
      } else if (node.kind >= SyntaxKind.FirstNode) {
        ts.forEachChild(node, handleNode);
      }
    };

    handleNode(compilerNode);

    return statements;
  }

  /**
   * Gets the number of children the node has.
   */
  getChildCount() {
    // Do not use the compiler's #getChildCount() because it
    // does not take into account comment nodes.
    return this._getCompilerChildren().length;
  }

  /**
   * Gets the child at the provided text position, or undefined if not found.
   * @param pos - Text position to search for.
   */
  getChildAtPos(pos: number): Node | undefined {
    const compilerNode = this.compilerNode;
    if (pos < compilerNode.pos || pos >= compilerNode.end)
      return undefined;

    const sourceFile = this._sourceFile;
    const child = getCompilerChildAtPosInRange(compilerNode, pos, sourceFile.compilerNode);
    return child == null ? undefined : this._context.compilerFactory.getNodeFromCompilerNode(child, sourceFile);
  }

  /**
   * Gets the most specific descendant at the provided text position, or undefined if not found.
   * @param pos - Text position to search for.
   */
  getDescendantAtPos(pos: number): Node | undefined {
    const sourceFileNode = this._sourceFile;
    const sourceFile = sourceFileNode.compilerNode;
    let current: ts.Node = this.compilerNode;
    if (pos < current.pos || pos >= current.end)
      return undefined;

    let found: ts.Node | undefined;

    while (true) {
      const nextNode = getCompilerChildAtPosInRange(current, pos, sourceFile);
      if (nextNode == null)
        return found == null ? undefined : this._context.compilerFactory.getNodeFromCompilerNode(found, sourceFileNode);
      found = nextNode;
      if (nextNode.kind < SyntaxKind.FirstNode && nextNode.kind !== SyntaxKind.EndOfFile)
        return this._context.compilerFactory.getNodeFromCompilerNode(found, sourceFileNode);
      current = nextNode;
    }
  }

  /**
   * Gets the most specific descendant at the provided start text position with the specified width, or undefined if not found.
   * @param start - Start text position to search for.
   * @param width - Text length of the node to search for.
   */
  getDescendantAtStartWithWidth(start: number, width: number): Node | undefined {
    const sourceFileNode = this._sourceFile;
    const sourceFile = sourceFileNode.compilerNode;
    if (start < sourceFile.pos || start >= sourceFile.end)
      return undefined;

    const targetEnd = start + width;
    let current: ts.Node = sourceFile;
    let foundNode: ts.Node | undefined;

    while (true) {
      const nextNode = getCompilerChildAtPosInRange(current, start, sourceFile);
      if (nextNode == null)
        break;
      if (nextNode.end === targetEnd && nextNode.getStart(sourceFile) === start)
        foundNode = nextNode;
      else if (foundNode != null || nextNode.end < targetEnd)
        break; // no need to keep looking
      if (nextNode.kind < SyntaxKind.FirstNode && nextNode.kind !== SyntaxKind.EndOfFile)
        break;
      current = nextNode;
    }

    return foundNode == null ? undefined : this._context.compilerFactory.getNodeFromCompilerNode(foundNode, sourceFileNode);
  }

  /**
   * Gets the source file text position where the node starts that includes the leading trivia (comments and whitespace).
   */
  getPos() {
    return this.compilerNode.pos;
  }

  /**
   * Gets the source file text position where the node ends.
   *
   * @remarks This does not include the following trivia (comments and whitespace).
   */
  getEnd() {
    return this.compilerNode.end;
  }

  /**
   * Gets the source file text position where the node starts that does not include the leading trivia (comments and whitespace).
   * @param includeJsDocComments - Whether to include the JS doc comments.
   */
  getStart(includeJsDocComments?: boolean) {
    // rare time a bool parameter will be used... it's because it's done in the ts compiler
    return this.compilerNode.getStart(this._sourceFile.compilerNode, includeJsDocComments);
  }

  /**
   * Gets the source file text position of the end of the last significant token or the start of the source file.
   */
  getFullStart() {
    return this.compilerNode.getFullStart();
  }

  /**
   * Gets the first source file text position that is not whitespace taking into account comment nodes and a previous node's trailing trivia.
   */
  getNonWhitespaceStart(): number {
    const compilerNode = this.compilerNode;
    const sourceFile = this._sourceFile.compilerNode;
    const parent = compilerNode.parent;
    const pos = compilerNode.pos;
    const parentTakesPrecedence = parent != null
      && parent.kind !== SyntaxKind.SourceFile
      && parent.pos === pos;

    if (parentTakesPrecedence)
      return compilerNode.getStart(sourceFile, true);

    let startSearchPos: number;
    const sourceFileFullText = sourceFile.text;
    const previousSibling = this._getCompilerPreviousSibling();

    if (previousSibling != null && isComment(previousSibling))
      startSearchPos = previousSibling.end;
    else if (previousSibling != null) {
      if (hasNewLineInRange(sourceFileFullText, [pos, compilerNode.getStart(sourceFile, true)]))
        startSearchPos = getTrailingTriviaEndForCompilerNode(previousSibling, sourceFileFullText);
      else
        startSearchPos = pos;
    } else {
      startSearchPos = pos;
    }

    return getNextNonWhitespacePos(sourceFileFullText, startSearchPos);
  }

  /**
   * Gets the source file text position going forward the result of .getTrailingTriviaEnd() that is not whitespace.
   * @internal
   */
  _getTrailingTriviaNonWhitespaceEnd() {
    return getPreviousNonWhitespacePos(this._sourceFile.getFullText(), this.getTrailingTriviaEnd());
  }

  /**
   * Gets the text length of the node without trivia.
   * @param includeJsDocComments - Whether to include the JS doc comments in the width or not.
   */
  getWidth(includeJsDocComments?: boolean) {
    // Compiler code is this.getEnd() - this.getStart(sourceFile), but this
    // takes into account js doc comments as well.
    return this.getEnd() - this.getStart(includeJsDocComments);
  }

  /**
   * Gets the text length of the node with trivia.
   */
  getFullWidth() {
    return this.compilerNode.getFullWidth();
  }

  /**
   * Gets the node's leading trivia's text length.
   */
  getLeadingTriviaWidth() {
    return this.compilerNode.getLeadingTriviaWidth(this._sourceFile.compilerNode);
  }

  /**
   * Gets the text length from the end of the current node to the next significant token or new line.
   */
  getTrailingTriviaWidth() {
    return this.getTrailingTriviaEnd() - this.getEnd();
  }

  /**
   * Gets the text position of the next significant token or new line.
   */
  getTrailingTriviaEnd() {
    const compilerNode = this.compilerNode;
    const parent = compilerNode.parent;
    const end = compilerNode.end;
    if (parent == null || parent.end === end)
      return end;

    const fullText = this._sourceFile.getFullText();
    let searchStart = end;
    if (this.#trailingCommentRanges != null) {
      if (this.#trailingCommentRanges.length > 0)
        searchStart = this.#trailingCommentRanges[this.#trailingCommentRanges.length - 1].getEnd();
    } else if (compilerNode.kind !== SyntaxKind.SourceFile) {
      const trailingComments = ts.getTrailingCommentRanges(fullText, end);
      if (trailingComments != null && trailingComments.length > 0)
        searchStart = trailingComments[trailingComments.length - 1].end;
    }

    return getNextMatchingPos(fullText, searchStart, isNotSpaceOrTab);
  }

  /**
   * Gets the text without leading trivia (comments and whitespace).
   * @param includeJsDocComments - Whether to include the js doc comments when getting the text.
   */
  getText(includeJsDocComments?: boolean): string;
  /**
   * Gets the text without leading trivia (comments and whitespace).
   * @param options - Options for getting the text.
   */
  getText(options: { trimLeadingIndentation?: boolean; includeJsDocComments?: boolean }): string;
  getText(includeJsDocCommentOrOptions?: boolean | { trimLeadingIndentation?: boolean; includeJsDocComments?: boolean }): string {
    const options = typeof includeJsDocCommentOrOptions === "object" ? includeJsDocCommentOrOptions : undefined;
    const includeJsDocComments = includeJsDocCommentOrOptions === true || (options != null && options.includeJsDocComments);
    const trimLeadingIndentation = options != null && options.trimLeadingIndentation;

    const startPos = this.getStart(includeJsDocComments);
    const text = this._sourceFile.getFullText().substring(startPos, this.getEnd());

    if (trimLeadingIndentation) {
      return StringUtils.removeIndentation(text, {
        isInStringAtPos: pos => this._sourceFile.isInStringAtPos(pos + startPos),
        indentSizeInSpaces: this._context.manipulationSettings._getIndentSizeInSpaces(),
      });
    } else {
      return text;
    }
  }

  /**
   * Gets the full text with leading trivia (comments and whitespace).
   */
  getFullText(): string {
    return this.compilerNode.getFullText(this._sourceFile.compilerNode);
  }

  /**
   * Gets the combined modifier flags.
   */
  getCombinedModifierFlags() {
    // todo: make this method only available on declarations in the future.
    return ts.getCombinedModifierFlags(this.compilerNode as any as ts.Declaration);
  }

  /** Gets the source file. */
  getSourceFile(): SourceFile {
    return this._sourceFile;
  }

  /** Gets the project. */
  getProject(): Project {
    return this._context.project;
  }

  /**
   * Gets a compiler node property wrapped in a Node.
   * @param propertyName - Property name.
   */
  getNodeProperty<
    KeyType extends keyof LocalNodeType,
    LocalNodeType extends ts.Node = NodeType, // necessary to make the compiler less strict when assigning "this" to Node<NodeType>
  >(propertyName: KeyType): NodePropertyToWrappedType<LocalNodeType, KeyType> {
    const property = (this.compilerNode as any)[propertyName] as any | any[];

    if (property == null)
      return undefined as any;
    else if (property instanceof Array) {
      const len = property.length;
      if (len === 0)
        return [] as any;
      const compilerFactory = this._context.compilerFactory;
      const sourceFile = this._sourceFile;
      const result = new Array(len);
      for (let i = 0; i < len; i++) {
        const p = property[i];
        result[i] = isCompilerNodeProperty(p) ? compilerFactory.getNodeFromCompilerNode(p, sourceFile) : p;
      }
      return result as any;
    } else if (isCompilerNodeProperty(property))
      return this._getNodeFromCompilerNode(property) as any;
    else
      return property;
  }

  /**
   * Goes up the tree getting all the parents in ascending order.
   */
  getAncestors(): Node[];
  /**
   * @internal - This is internal for now. I'm not sure what the correct behaviour should be.
   */
  getAncestors(includeSyntaxLists: boolean): Node[];
  getAncestors(includeSyntaxLists = false) {
    const ancestors: Node[] = [];
    if (!includeSyntaxLists) {
      let parent = this.compilerNode.parent;
      if (parent == null)
        return ancestors;
      const compilerFactory = this._context.compilerFactory;
      const sourceFile = this._sourceFile;
      const sourceFileCompilerNode = sourceFile.#compilerNode;
      while (parent != null) {
        ancestors.push(
          parent === sourceFileCompilerNode
            ? sourceFile
            : compilerFactory.getNodeFromCompilerNode(parent, sourceFile),
        );
        parent = parent.parent;
      }
      return ancestors;
    }

    let parent = this.getParentSyntaxList() || this.getParent();
    while (parent != null) {
      ancestors.push(parent);
      parent = parent.getParentSyntaxList() || parent.getParent();
    }
    return ancestors;
  }

  /**
   * @internal
   */
  *_getAncestorsIterator(includeSyntaxLists: boolean): IterableIterator<Node> {
    let parent = getParent(this);
    while (parent != null) {
      yield parent;
      parent = getParent(parent!);
    }

    function getParent(node: Node) {
      return includeSyntaxLists ? node.getParentSyntaxList() || node.getParent() : node.getParent();
    }
  }

  /**
   * Get the node's parent.
   */
  getParent() {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.parent);
  }

  /**
   * Gets the parent or throws an error if it doesn't exist.
   */
  getParentOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getParent(), message ?? "Expected to find a parent.", this);
  }

  /**
   * Goes up the parents (ancestors) of the node while a condition is true.
   * Throws if the initial parent doesn't match the condition.
   * @param condition - Condition that tests the parent to see if the expression is true.
   */
  getParentWhileOrThrow<T extends Node>(condition: (parent: Node, node: Node) => parent is T, message?: string | (() => string)): T;
  /**
   * Goes up the parents (ancestors) of the node while a condition is true.
   * Throws if the initial parent doesn't match the condition.
   * @param condition - Condition that tests the parent to see if the expression is true.
   */
  getParentWhileOrThrow(condition: (parent: Node, node: Node) => boolean, message?: string | (() => string)): Node;
  getParentWhileOrThrow(condition: (parent: Node, node: Node) => boolean, message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getParentWhile(condition), message ?? "The initial parent did not match the provided condition.", this);
  }

  /**
   * Goes up the parents (ancestors) of the node while a condition is true.
   * Returns undefined if the initial parent doesn't match the condition.
   * @param condition - Condition that tests the parent to see if the expression is true.
   */
  getParentWhile<T extends Node>(condition: (parent: Node, child: Node) => parent is T): T | undefined;
  /**
   * Goes up the parents (ancestors) of the node while a condition is true.
   * Returns undefined if the initial parent doesn't match the condition.
   * @param condition - Condition that tests the parent to see if the expression is true.
   */
  getParentWhile(condition: (parent: Node, child: Node) => boolean): Node | undefined;
  getParentWhile(condition: (parent: Node, child: Node) => boolean) {
    let compilerParent = this.compilerNode.parent;
    if (compilerParent == null)
      return undefined;

    const compilerFactory = this._context.compilerFactory;
    const sourceFile = this._sourceFile;
    const sourceFileCompilerNode = sourceFile.#compilerNode;
    let node: Node | undefined = undefined;

    while (compilerParent != null) {
      const parent = compilerParent === sourceFileCompilerNode
        ? sourceFile
        : compilerFactory.getNodeFromCompilerNode(compilerParent, sourceFile);
      if (!condition(parent, node ?? this))
        break;
      node = parent;
      compilerParent = compilerParent.parent;
    }

    return node;
  }

  /**
   * Goes up the parents (ancestors) of the node while the parent is the specified syntax kind.
   * Throws if the initial parent is not the specified syntax kind.
   * @param kind - Syntax kind to check for.
   */
  getParentWhileKindOrThrow<TKind extends SyntaxKind>(kind: TKind, message?: string | (() => string)): KindToNodeMappings[TKind] {
    return this.getParentWhileKind(kind) ?? throwInvalidOperation(message, `The initial parent was not a syntax kind of ${getSyntaxKindName(kind)}.`, this);
  }

  /**
   * Goes up the parents (ancestors) of the node while the parent is the specified syntax kind.
   * Returns undefined if the initial parent is not the specified syntax kind.
   * @param kind - Syntax kind to check for.
   */
  getParentWhileKind<TKind extends SyntaxKind>(kind: TKind): KindToNodeMappings[TKind] | undefined {
    let node: ts.Node | undefined;
    let parent = this.compilerNode.parent;
    while (parent != null && parent.kind === kind) {
      node = parent;
      parent = parent.parent;
    }
    return node == null ? undefined : (this._getNodeFromCompilerNode(node) as KindToNodeMappings[TKind]);
  }

  /**
   * Gets the last token of this node. Usually this is a close brace.
   */
  getLastToken(): Node {
    const lastToken = getCompilerLastToken(this.compilerNode, this._sourceFile.compilerNode);
    if (lastToken == null)
      throw new errors.NotImplementedError("Not implemented scenario where the last token does not exist.");

    return this._getNodeFromCompilerNode(lastToken);
  }

  /**
   * Gets if this node is in a syntax list.
   */
  isInSyntaxList(): boolean {
    return this.#getCompilerParentSyntaxList() != null;
  }

  /**
   * Gets the parent if it's a syntax list or throws an error otherwise.
   */
  getParentSyntaxListOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getParentSyntaxList(), message ?? "Expected the parent to be a syntax list.", this);
  }

  /**
   * Gets the parent if it's a syntax list.
   */
  getParentSyntaxList(): SyntaxList | undefined {
    const syntaxList = this.#getCompilerParentSyntaxList();
    return this._getNodeFromCompilerNodeIfExists(syntaxList);
  }

  /**
   * Gets the parent syntax list if it's been wrapped.
   * @internal
   */
  _getParentSyntaxListIfWrapped(): SyntaxList | undefined {
    const parent = this.compilerNode.parent;
    if (parent == null || !ExtendedParser.hasParsedTokens(parent))
      return undefined;
    return this.getParentSyntaxList();
  }

  /**
   * Gets the child index of this node relative to the parent (including tokens such as commas).
   *
   * Note: For an insertion index that excludes separator tokens like commas, use `#getOrder` on child-orderable nodes instead.
   */
  getChildIndex(): number {
    const compilerNode = this.compilerNode;
    const index = indexOfCompilerChild(this.#getSiblingCompilerChildren(), compilerNode);

    if (index === -1)
      throw new errors.NotImplementedError("For some reason the child's parent did not contain the child.");

    return index;
  }

  /**
   * Gets the indentation level of the current node.
   */
  getIndentationLevel() {
    const indentationText = this._context.manipulationSettings.getIndentationText();
    return this._context.languageService.getIdentationAtPosition(this._sourceFile, this.getStart()) / indentationText.length;
  }

  /**
   * Gets the child indentation level of the current node.
   */
  getChildIndentationLevel(): number {
    if (Node.isSourceFile(this))
      return 0;

    return this.getIndentationLevel() + 1;
  }

  /**
   * Gets the indentation text.
   * @param offset - Optional number of levels of indentation to add or remove.
   */
  getIndentationText(offset = 0): string {
    return this.#getIndentationTextForLevel(this.getIndentationLevel() + offset);
  }

  /**
   * Gets the next indentation level text.
   * @param offset - Optional number of levels of indentation to add or remove.
   */
  getChildIndentationText(offset = 0): string {
    return this.#getIndentationTextForLevel(this.getChildIndentationLevel() + offset);
  }

  /**
   * @internal
   */
  #getIndentationTextForLevel(level: number) {
    return this._context.manipulationSettings.getIndentationText().repeat(level);
  }

  /**
   * Gets the position of the start of the line that this node starts on.
   * @param includeJsDocComments - Whether to include the JS doc comments or not.
   */
  getStartLinePos(includeJsDocComments?: boolean) {
    const compilerNode = this.compilerNode;
    const sourceFile = this._sourceFile.compilerNode;
    const sourceFileText = sourceFile.text;
    let pos = compilerNode.getStart(sourceFile, includeJsDocComments);
    while (pos > 0) {
      const charCode = sourceFileText.charCodeAt(pos - 1);
      if (charCode === CharCodes.NEWLINE || charCode === CharCodes.CARRIAGE_RETURN)
        break;
      pos--;
    }
    return pos;
  }

  /**
   * Gets the line number at the start of the node.
   * @param includeJsDocComments - Whether to include the JS doc comments or not.
   */
  getStartLineNumber(includeJsDocComments?: boolean) {
    const compilerNode = this.compilerNode;
    const sourceFile = this._sourceFile.compilerNode;
    return getLineNumberAtPos(sourceFile, compilerNode.getStart(sourceFile, includeJsDocComments));
  }

  /**
   * Gets the line number of the end of the node.
   */
  getEndLineNumber() {
    const compilerNode = this.compilerNode;
    const sourceFile = this._sourceFile.compilerNode;
    return getLineNumberAtPos(sourceFile, compilerNode.end);
  }

  /**
   * Gets if this is the first node on the current line.
   */
  isFirstNodeOnLine() {
    const sourceFileText = this._sourceFile.getFullText();
    const startPos = this.getNonWhitespaceStart();

    for (let i = startPos - 1; i >= 0; i--) {
      const currentChar = sourceFileText.charCodeAt(i);
      if (currentChar === CharCodes.SPACE || currentChar === CharCodes.TAB)
        continue;
      if (currentChar === CharCodes.NEWLINE)
        return true;

      return false;
    }

    return true; // first node on the first line
  }

  /**
   * Replaces the text of the current node with new text.
   *
   * This will forget the current node and return a new node that can be asserted or type guarded to the correct type.
   * @param textOrWriterFunction - Text or writer function to replace with.
   * @returns The new node.
   * @remarks This will replace the text from the `Node#getStart(true)` position (start position with js docs) to `Node#getEnd()`.
   * Use `Node#getText(true)` to get all the text that will be replaced.
   */
  replaceWithText(textOrWriterFunction: string | WriterFunction): Node;
  /** @internal */
  replaceWithText(textOrWriterFunction: string | WriterFunction, writer: CodeBlockWriter): Node;
  replaceWithText(textOrWriterFunction: string | WriterFunction, writer?: CodeBlockWriter): Node {
    const newText = getTextFromStringOrWriter(writer || getReplaceWithTextWriter(this), textOrWriterFunction);
    if (Node.isSourceFile(this)) {
      this.replaceText([this.getPos(), this.getEnd()], newText);
      return this;
    }

    const parent = this.getParentSyntaxList() || this.getParentOrThrow();
    const childIndex = this.getChildIndex();

    const start = this.getStart(true);
    insertIntoParentTextRange({
      parent,
      insertPos: start,
      newText,
      replacing: {
        textLength: this.getEnd() - start,
      },
    });

    const children = parent._getCompilerChildren();
    const sourceFile = parent._sourceFile.compilerNode;
    const limit = Math.min(childIndex, children.length);
    for (let i = 0; i < limit; i++) {
      const child = children[i];
      const childStart = child.kind === SyntaxKind.JsxText ? child.pos : child.getStart(sourceFile, true);
      if (childStart < start && getRealEnd(child, sourceFile) > start)
        return parent._getNodeFromCompilerNode(child);
    }

    return parent._getNodeFromCompilerNodeIfExists(children[childIndex])!;
  }

  /**
   * Prepends the specified whitespace to current node.
   * @param textOrWriterFunction - Text or writer function.
   */
  prependWhitespace(textOrWriterFunction: string | WriterFunction) {
    insertWhiteSpaceTextAtPos(this, this.getStart(true), textOrWriterFunction, nameof(this, "prependWhitespace"));
  }

  /**
   * Appends the specified whitespace to current node.
   * @param textOrWriterFunction - Text or writer function.
   */
  appendWhitespace(textOrWriterFunction: string | WriterFunction) {
    insertWhiteSpaceTextAtPos(this, this.getEnd(), textOrWriterFunction, nameof(this, "appendWhitespace"));
  }

  /**
   * Formats the node's text using the internal TypeScript formatting API.
   * @param settings - Format code settings.
   */
  formatText(settings: FormatCodeSettings = {}) {
    const formattingEdits = this._context.languageService.getFormattingEditsForRange(
      this._sourceFile.getFilePath(),
      [this.getStart(true), this.getEnd()],
      settings,
    );

    replaceSourceFileTextForFormatting({
      sourceFile: this._sourceFile,
      newText: getTextFromTextChanges(this._sourceFile, formattingEdits),
    });
  }

  /**
   * Transforms the node using TypeScript compiler transformer factories and returns
   * the node that was transformed (experimental).
   *
   * WARNING: This will forget descendants of transformed nodes and potentially this node.
   * @param transformers - Compiler transformer factories to apply in order.
   * @example Applies a TypeScript `TransformerFactory` to a source file.
   * ```ts
   * const transformer: ts.TransformerFactory<ts.SourceFile> = context => sourceFile => {
   *   const visitor: ts.Visitor = node => {
   *     if (ts.isNumericLiteral(node))
   *       return context.factory.createNumericLiteral((parseInt(node.text, 10) + 1).toString());
   *     return ts.visitEachChild(node, visitor, context);
   *   };
   *   return ts.visitEachChild(sourceFile, visitor, context);
   * };
   * sourceFile.transform([transformer]);
   * ```
   */
  transform(transformers: ReadonlyArray<NodeTransformerFactory<NodeType>>): Node;
  /**
   * Transforms the node using the compiler api nodes and functions and returns
   * the node that was transformed (experimental).
   *
   * Return a `ts.Node` to replace the node, an array of `ts.Node` to splice multiple nodes,
   * or `traversal.remove()` to remove the node.
   *
   * WARNING: This will forget descendants of transformed nodes and potentially this node.
   * @example Increments all the numeric literals in a source file.
   * ```ts
   * sourceFile.transform(traversal => {
   *   const node = traversal.visitChildren(); // recommend always visiting the children first (post order)
   *   if (ts.isNumericLiteral(node))
   *     return traversal.factory.createNumericLiteral((parseInt(node.text, 10) + 1).toString());
   *   return node;
   * });
   * ```
   * @example Updates the class declaration node without visiting the children.
   * ```ts
   * const classDec = sourceFile.getClassOrThrow("MyClass");
   * classDec.transform(traversal => {
   *   const node = traversal.currentNode;
   *   if (ts.isClassDeclaration(node))
   *     return traversal.factory.updateClassDeclaration(node, undefined, traversal.factory.createIdentifier("MyUpdatedClass"), undefined, undefined, []);
   *   return node;
   * });
   * ```
   * @example Removes all debugger statements from a source file.
   * ```ts
   * sourceFile.transform(traversal => {
   *   const node = traversal.visitChildren();
   *   if (ts.isDebuggerStatement(node))
   *     return traversal.remove();
   *   return node;
   * });
   * ```
   */
  transform(visitNode: (traversal: TransformTraversalControl) => ts.Node | readonly ts.Node[] | TransformRemoveResult): Node;
  transform(
    visitNodeOrTransformers:
      | ((traversal: TransformTraversalControl) => ts.Node | readonly ts.Node[] | TransformRemoveResult)
      | ReadonlyArray<NodeTransformerFactory<NodeType>>,
  ): Node {
    if (ArrayUtils.isReadonlyArray(visitNodeOrTransformers))
      return transformWithFactories(this, visitNodeOrTransformers);
    return transformWithCallback(this, visitNodeOrTransformers);
  }

  /**
   * Gets the leading comment ranges of the current node.
   */
  getLeadingCommentRanges(): CommentRange[] {
    if (this.#leadingCommentRanges != null)
      return this.#leadingCommentRanges;

    const compilerNode = this.compilerNode;
    if (compilerNode.kind === SyntaxKind.SourceFile)
      return this.#leadingCommentRanges = [];

    const sourceFile = this._sourceFile;
    const comments = ts.getLeadingCommentRanges(sourceFile.getFullText(), compilerNode.getFullStart());
    if (comments == null || comments.length === 0)
      return this.#leadingCommentRanges = [];

    // if this is a comment, only include leading comment ranges before this one
    if (compilerNode.kind === SyntaxKind.SingleLineCommentTrivia || compilerNode.kind === SyntaxKind.MultiLineCommentTrivia) {
      const thisPos = compilerNode.pos;
      const result: CommentRange[] = [];
      for (let i = 0; i < comments.length; i++) {
        if (comments[i].pos < thisPos)
          result.push(new CommentRange(comments[i], sourceFile));
      }
      return this.#leadingCommentRanges = result;
    }

    const result = new Array<CommentRange>(comments.length);
    for (let i = 0; i < comments.length; i++)
      result[i] = new CommentRange(comments[i], sourceFile);
    return this.#leadingCommentRanges = result;
  }

  /**
   * Gets the trailing comment ranges of the current node.
   */
  getTrailingCommentRanges(): CommentRange[] {
    if (this.#trailingCommentRanges != null)
      return this.#trailingCommentRanges;

    const compilerNode = this.compilerNode;
    if (compilerNode.kind === SyntaxKind.SourceFile)
      return this.#trailingCommentRanges = [];

    const sourceFile = this._sourceFile;
    const comments = ts.getTrailingCommentRanges(sourceFile.getFullText(), compilerNode.end);
    if (comments == null || comments.length === 0)
      return this.#trailingCommentRanges = [];

    const result = new Array<CommentRange>(comments.length);
    for (let i = 0; i < comments.length; i++)
      result[i] = new CommentRange(comments[i], sourceFile);
    return this.#trailingCommentRanges = result;
  }

  /**
   * Gets the children based on a kind.
   * @param kind - Syntax kind.
   */
  getChildrenOfKind<TKind extends SyntaxKind>(kind: TKind): KindToNodeMappings[TKind][] {
    const compilerNode = this.compilerNode;
    const result: KindToNodeMappings[TKind][] = [];
    const compilerFactory = this._context.compilerFactory;
    const sourceFile = this._sourceFile;
    if (useParseTreeSearchForChildrenOfKind(this, kind)) {
      if (compilerNode.kind < SyntaxKind.FirstNode)
        return result;
      compilerNode.forEachChild(child => {
        if (child.kind === kind)
          result.push(compilerFactory.getNodeFromCompilerNode(child, sourceFile) as KindToNodeMappings[TKind]);
      });
      return result;
    }

    const children = ExtendedParser.getCompilerChildren(compilerNode, sourceFile.compilerNode);
    for (let i = 0; i < children.length; i++) {
      if (children[i].kind === kind)
        result.push(compilerFactory.getNodeFromCompilerNode(children[i], sourceFile) as KindToNodeMappings[TKind]);
    }
    return result;
  }

  /**
   * Gets the first child by syntax kind or throws an error if not found.
   * @param kind - Syntax kind.
   */
  getFirstChildByKindOrThrow<TKind extends SyntaxKind>(kind: TKind, message?: string | (() => string)): KindToNodeMappings[TKind] {
    return this.getFirstChildByKind(kind) ?? throwInvalidOperation(message, `A child of the kind ${getSyntaxKindName(kind)} was expected.`, this);
  }

  /**
   * Gets the first child by syntax kind.
   * @param kind - Syntax kind.
   */
  getFirstChildByKind<TKind extends SyntaxKind>(kind: TKind): KindToNodeMappings[TKind] | undefined {
    const compilerNode = this.compilerNode;
    if (useParseTreeSearchForChildrenOfKind(this, kind)) {
      this._sourceFile;
      if (compilerNode.kind < SyntaxKind.FirstNode)
        return undefined;
      const found = compilerNode.forEachChild(child => child.kind === kind ? child : undefined);
      return found == null ? undefined : (this._getNodeFromCompilerNode(found) as KindToNodeMappings[TKind]);
    }

    const children = this._getCompilerChildren();
    for (let i = 0; i < children.length; i++) {
      if (children[i].kind === kind)
        return this._getNodeFromCompilerNode(children[i]) as KindToNodeMappings[TKind];
    }
    return undefined;
  }

  /**
   * Gets the first child if it matches the specified syntax kind or throws an error if not found.
   * @param kind - Syntax kind.
   */
  getFirstChildIfKindOrThrow<TKind extends SyntaxKind>(kind: TKind, message?: string | (() => string)): KindToNodeMappings[TKind] {
    return this.getFirstChildIfKind(kind) ?? throwInvalidOperation(message, `A first child of the kind ${getSyntaxKindName(kind)} was expected.`, this);
  }

  /**
   * Gets the first child if it matches the specified syntax kind.
   * @param kind - Syntax kind.
   */
  getFirstChildIfKind<TKind extends SyntaxKind>(kind: TKind): KindToNodeMappings[TKind] | undefined {
    const children = this._getCompilerChildren();
    return children.length > 0 && children[0].kind === kind ? (this._getNodeFromCompilerNode(children[0]) as KindToNodeMappings[TKind]) : undefined;
  }

  /**
   * Gets the last child by syntax kind or throws an error if not found.
   * @param kind - Syntax kind.
   */
  getLastChildByKindOrThrow<TKind extends SyntaxKind>(kind: TKind, message?: string | (() => string)): KindToNodeMappings[TKind] {
    return this.getLastChildByKind(kind) ?? throwInvalidOperation(message, `A child of the kind ${getSyntaxKindName(kind)} was expected.`, this);
  }

  /**
   * Gets the last child by syntax kind.
   * @param kind - Syntax kind.
   */
  getLastChildByKind<TKind extends SyntaxKind>(kind: TKind): KindToNodeMappings[TKind] | undefined {
    const compilerNode = this.compilerNode;
    if (useParseTreeSearchForChildrenOfKind(this, kind)) {
      this._sourceFile;
      if (compilerNode.kind < SyntaxKind.FirstNode)
        return undefined;
      let lastChild: ts.Node | undefined;
      compilerNode.forEachChild(child => {
        if (child.kind === kind)
          lastChild = child;
      });
      return lastChild == null ? undefined : (this._getNodeFromCompilerNode(lastChild) as KindToNodeMappings[TKind]);
    }

    const children = this._getCompilerChildren();
    for (let i = children.length - 1; i >= 0; i--) {
      if (children[i].kind === kind)
        return this._getNodeFromCompilerNode(children[i]) as KindToNodeMappings[TKind];
    }
    return undefined;
  }

  /**
   * Gets the last child if it matches the specified syntax kind or throws an error if not found.
   * @param kind - Syntax kind.
   */
  getLastChildIfKindOrThrow<TKind extends SyntaxKind>(kind: TKind, message?: string | (() => string)): KindToNodeMappings[TKind] {
    return this.getLastChildIfKind(kind) ?? throwInvalidOperation(message, `A last child of the kind ${getSyntaxKindName(kind)} was expected.`, this);
  }

  /**
   * Gets the last child if it matches the specified syntax kind.
   * @param kind - Syntax kind.
   */
  getLastChildIfKind<TKind extends SyntaxKind>(kind: TKind): KindToNodeMappings[TKind] | undefined {
    const children = this._getCompilerChildren();
    const lastChild = children.length > 0 ? children[children.length - 1] : undefined;
    return lastChild != null && lastChild.kind === kind ? (this._getNodeFromCompilerNode(lastChild) as KindToNodeMappings[TKind]) : undefined;
  }

  /**
   * Gets the child at the specified index if it's the specified kind or throws an exception.
   * @param index - Child index to get.
   * @param kind - Expected kind.
   */
  getChildAtIndexIfKindOrThrow<TKind extends SyntaxKind>(index: number, kind: TKind, message?: string | (() => string)): KindToNodeMappings[TKind] {
    return this.getChildAtIndexIfKind(index, kind)
      ?? throwInvalidOperation(message, `Child at index ${index} was expected to be ${getSyntaxKindName(kind)}`, this);
  }

  /**
   * Gets the child at the specified index if it's the specified kind or returns undefined.
   * @param index - Child index to get.
   * @param kind - Expected kind.
   */
  getChildAtIndexIfKind<TKind extends SyntaxKind>(index: number, kind: TKind): KindToNodeMappings[TKind] | undefined {
    const node = this._getCompilerChildAtIndex(index);
    return node.kind === kind ? (this._getNodeFromCompilerNode(node) as KindToNodeMappings[TKind]) : undefined;
  }

  /**
   * Gets the previous sibiling if it matches the specified kind, or throws.
   * @param kind - Kind to check.
   */
  getPreviousSiblingIfKindOrThrow<TKind extends SyntaxKind>(kind: TKind, message?: string | (() => string)): KindToNodeMappings[TKind] {
    return this.getPreviousSiblingIfKind(kind) ?? throwInvalidOperation(message, `A previous sibling of kind ${getSyntaxKindName(kind)} was expected.`, this);
  }

  /**
   * Gets the next sibiling if it matches the specified kind, or throws.
   * @param kind - Kind to check.
   */
  getNextSiblingIfKindOrThrow<TKind extends SyntaxKind>(kind: TKind, message?: string | (() => string)): KindToNodeMappings[TKind] {
    return this.getNextSiblingIfKind(kind) ?? throwInvalidOperation(message, `A next sibling of kind ${getSyntaxKindName(kind)} was expected.`, this);
  }

  /**
   * Gets the previous sibling if it matches the specified kind.
   * @param kind - Kind to check.
   */
  getPreviousSiblingIfKind<TKind extends SyntaxKind>(kind: TKind): KindToNodeMappings[TKind] | undefined {
    const previousSibling = this._getCompilerPreviousSibling();
    return previousSibling != null && previousSibling.kind === kind
      ? (this._getNodeFromCompilerNode(previousSibling) as KindToNodeMappings[TKind])
      : undefined;
  }

  /**
   * Gets the next sibling if it matches the specified kind.
   * @param kind - Kind to check.
   */
  getNextSiblingIfKind<TKind extends SyntaxKind>(kind: TKind): KindToNodeMappings[TKind] | undefined {
    const nextSibling = this._getCompilerNextSibling();
    return nextSibling != null && nextSibling.kind === kind ? (this._getNodeFromCompilerNode(nextSibling) as KindToNodeMappings[TKind]) : undefined;
  }

  /**
   * Gets the parent if it matches a certain condition or throws.
   */
  getParentIfOrThrow<T extends Node>(condition: (parent: Node | undefined, node: Node) => parent is T, message?: string | (() => string)): T;
  /**
   * Gets the parent if it matches a certain condition or throws.
   */
  getParentIfOrThrow(condition: (parent: Node | undefined, node: Node) => boolean, message?: string | (() => string)): Node;
  getParentIfOrThrow(condition: (parent: Node | undefined, node: Node) => boolean, message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getParentIf(condition), message ?? "The parent did not match the provided condition.", this);
  }

  /**
   * Gets the parent if it matches a certain condition.
   */
  getParentIf<T extends Node>(condition: (parent: Node | undefined, node: Node) => parent is T): T | undefined;
  /**
   * Gets the parent if it matches a certain condition.
   */
  getParentIf(condition: (parent: Node | undefined, node: Node) => boolean): Node | undefined;
  getParentIf(condition: (parent: Node | undefined, node: Node) => boolean) {
    const parent = this.getParent();
    return condition(parent, this) ? parent : undefined;
  }

  /**
   * Gets the parent if it's a certain syntax kind or throws.
   */
  getParentIfKindOrThrow<TKind extends SyntaxKind>(kind: TKind, message?: string | (() => string)): KindToNodeMappings[TKind] {
    return this.getParentIfKind(kind) ?? throwInvalidOperation(message, `The parent was not a syntax kind of ${getSyntaxKindName(kind)}.`, this);
  }

  /**
   * Gets the parent if it's a certain syntax kind.
   */
  getParentIfKind<TKind extends SyntaxKind>(kind: TKind): KindToNodeMappings[TKind] | undefined {
    const parent = this.compilerNode.parent;
    return parent != null && parent.kind === kind ? (this._getNodeFromCompilerNode(parent) as KindToNodeMappings[TKind]) : undefined;
  }

  /**
   * Gets the first ancestor by syntax kind or throws if not found.
   * @param kind - Syntax kind.
   */
  getFirstAncestorByKindOrThrow<TKind extends SyntaxKind>(kind: TKind, message?: string | (() => string)): KindToNodeMappings[TKind] {
    return this.getFirstAncestorByKind(kind)
      ?? throwInvalidOperation(message, `Expected an ancestor with a syntax kind of ${getSyntaxKindName(kind)}.`, this);
  }

  /**
   * Get the first ancestor by syntax kind.
   * @param kind - Syntax kind.
   */
  getFirstAncestorByKind<TKind extends SyntaxKind>(kind: TKind): KindToNodeMappings[TKind] | undefined {
    if (kind === SyntaxKind.SyntaxList) {
      const initialSyntaxList = this.#getCompilerParentSyntaxList();
      if (initialSyntaxList != null)
        return this._getNodeFromCompilerNode(initialSyntaxList) as KindToNodeMappings[TKind];

      const sourceFile = this._sourceFile.compilerNode;
      let current = this.compilerNode.parent;
      while (current != null) {
        const syntaxList = getParentSyntaxList(current, sourceFile);
        if (syntaxList != null)
          return this._getNodeFromCompilerNode(syntaxList) as KindToNodeMappings[TKind];
        current = current.parent;
      }
      return undefined;
    }

    let parent = this.compilerNode.parent;
    while (parent != null) {
      if (parent.kind === kind)
        return this._getNodeFromCompilerNode(parent) as KindToNodeMappings[TKind];
      parent = parent.parent;
    }
    return undefined;
  }

  /**
   * Gets the first ancestor that matches the provided condition or throws if not found.
   * @param condition - Condition to match.
   */
  getFirstAncestorOrThrow<T extends Node>(condition?: (node: Node) => node is T): T;
  /**
   * Gets the first ancestor that matches the provided condition or throws if not found.
   * @param condition - Condition to match.
   */
  getFirstAncestorOrThrow(condition?: (node: Node) => boolean): Node;
  getFirstAncestorOrThrow(condition?: (node: Node) => boolean, message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(
      this.getFirstAncestor(condition),
      message ?? `Expected to find an ancestor that matched the provided condition.`,
      this,
    );
  }

  /**
   * Gets the first ancestor that matches the provided condition or returns undefined if not found.
   * @param condition - Condition to match.
   */
  getFirstAncestor<T extends Node>(condition?: (node: Node) => node is T): T | undefined;
  /**
   * Gets the first ancestor that matches the provided condition or returns undefined if not found.
   * @param condition - Condition to match.
   */
  getFirstAncestor(condition?: (node: Node) => boolean): Node | undefined;
  getFirstAncestor(condition?: (node: Node) => boolean) {
    if (condition == null)
      return this.getParent();

    let parent = this.compilerNode.parent;
    if (parent == null)
      return undefined;
    const compilerFactory = this._context.compilerFactory;
    const sourceFile = this._sourceFile;
    const sourceFileCompilerNode = sourceFile.#compilerNode;
    while (parent != null) {
      const wrapped = parent === sourceFileCompilerNode
        ? sourceFile
        : compilerFactory.getNodeFromCompilerNode(parent, sourceFile);
      if (condition(wrapped))
        return wrapped;
      parent = parent.parent;
    }
    return undefined;
  }

  /**
   * Gets the descendants that match a specified syntax kind.
   * @param kind - Kind to check.
   * @param order - Order to traverse the tree (defaults to `TreeOrder.Pre`).
   */
  getDescendantsOfKind<TKind extends SyntaxKind>(kind: TKind, order: TreeOrder = TreeOrder.Pre): KindToNodeMappings[TKind][] {
    if (order !== TreeOrder.Pre && order !== TreeOrder.Post)
      return errors.throwNotImplementedForNeverValueError(order);

    const compilerNode = this.compilerNode;
    const sourceFileNode = this._sourceFile;
    const sourceFile = sourceFileNode.compilerNode;
    const compilerFactory = this._context.compilerFactory;
    const descendants: KindToNodeMappings[TKind][] = [];

    if (kind >= SyntaxKind.FirstNode && kind < SyntaxKind.FirstJSDocNode) {
      if (compilerNode.kind < SyntaxKind.FirstNode)
        return descendants;
      const visit = order === TreeOrder.Pre
        ? (node: ts.Node) => {
          if (node.kind === kind)
            descendants.push(compilerFactory.getNodeFromCompilerNode(node, sourceFileNode) as KindToNodeMappings[TKind]);
          if (node.kind >= SyntaxKind.FirstNode)
            node.forEachChild(visit);
        }
        : (node: ts.Node) => {
          if (node.kind >= SyntaxKind.FirstNode)
            node.forEachChild(visit);
          if (node.kind === kind)
            descendants.push(compilerFactory.getNodeFromCompilerNode(node, sourceFileNode) as KindToNodeMappings[TKind]);
        };

      if (compilerNode.kind === SyntaxKind.SyntaxList) {
        const children = ExtendedParser.getCompilerChildren(compilerNode, sourceFile);
        for (let i = 0; i < children.length; i++)
          visit(children[i]);
      } else {
        compilerNode.forEachChild(visit);
      }
      return descendants;
    }

    if (kind === SyntaxKind.Identifier) {
      // identifiers are always leaves, so pre-order and post-order yield the same sequence
      collectIdentifierDescendants(compilerNode, sourceFile, compilerFactory, sourceFileNode, descendants as unknown as Node[]);
      return descendants;
    }

    if (kind >= SyntaxKind.FirstJSDocNode && kind <= SyntaxKind.LastJSDocNode) {
      const visit = order === TreeOrder.Pre
        ? (node: ts.Node) => {
          if (node.kind === kind)
            descendants.push(compilerFactory.getNodeFromCompilerNode(node, sourceFileNode) as KindToNodeMappings[TKind]);
          if (node.kind >= SyntaxKind.FirstNode) {
            const jsDocs = (node as NodeWithJsDoc).jsDoc;
            if (jsDocs != null) {
              for (let i = 0; i < jsDocs.length; i++)
                visit(jsDocs[i]);
            }
            node.forEachChild(visit);
          } else if (node.kind === SyntaxKind.EndOfFile) {
            const jsDocs = (node as NodeWithJsDoc).jsDoc;
            if (jsDocs != null) {
              for (let i = 0; i < jsDocs.length; i++)
                visit(jsDocs[i]);
            }
          }
        }
        : (node: ts.Node) => {
          if (node.kind >= SyntaxKind.FirstNode) {
            const jsDocs = (node as NodeWithJsDoc).jsDoc;
            if (jsDocs != null) {
              for (let i = 0; i < jsDocs.length; i++)
                visit(jsDocs[i]);
            }
            node.forEachChild(visit);
          } else if (node.kind === SyntaxKind.EndOfFile) {
            const jsDocs = (node as NodeWithJsDoc).jsDoc;
            if (jsDocs != null) {
              for (let i = 0; i < jsDocs.length; i++)
                visit(jsDocs[i]);
            }
          }
          if (node.kind === kind)
            descendants.push(compilerFactory.getNodeFromCompilerNode(node, sourceFileNode) as KindToNodeMappings[TKind]);
        };

      if (compilerNode.kind === SyntaxKind.SyntaxList) {
        const children = ExtendedParser.getCompilerChildren(compilerNode, sourceFile);
        for (let i = 0; i < children.length; i++)
          visit(children[i]);
      } else if (compilerNode.kind >= SyntaxKind.FirstNode) {
        const jsDocs = (compilerNode as NodeWithJsDoc).jsDoc;
        if (jsDocs != null) {
          for (let i = 0; i < jsDocs.length; i++)
            visit(jsDocs[i]);
        }
        compilerNode.forEachChild(visit);
      } else if (compilerNode.kind === SyntaxKind.EndOfFile) {
        const jsDocs = (compilerNode as NodeWithJsDoc).jsDoc;
        if (jsDocs != null) {
          for (let i = 0; i < jsDocs.length; i++)
            visit(jsDocs[i]);
        }
      }
      return descendants;
    }

    if (order === TreeOrder.Pre) {
      const collectPre = (node: ts.Node) => {
        const children = ExtendedParser.getCompilerChildren(node, sourceFile);
        for (let i = 0; i < children.length; i++) {
          const child = children[i];
          if (child.kind === kind)
            descendants.push(compilerFactory.getNodeFromCompilerNode(child, sourceFileNode) as KindToNodeMappings[TKind]);
          if (child.kind >= SyntaxKind.FirstNode || child.kind === SyntaxKind.EndOfFile)
            collectPre(child);
        }
      };
      collectPre(compilerNode);
    } else {
      const collectPost = (node: ts.Node) => {
        const children = ExtendedParser.getCompilerChildren(node, sourceFile);
        for (let i = 0; i < children.length; i++) {
          const child = children[i];
          if (child.kind >= SyntaxKind.FirstNode || child.kind === SyntaxKind.EndOfFile)
            collectPost(child);
          if (child.kind === kind)
            descendants.push(compilerFactory.getNodeFromCompilerNode(child, sourceFileNode) as KindToNodeMappings[TKind]);
        }
      };
      collectPost(compilerNode);
    }

    return descendants;
  }

  /**
   * Gets the first descendant by syntax kind or throws.
   * @param kind - Syntax kind.
   * @param order - Order to traverse the tree (defaults to `TreeOrder.Pre`).
   * @param message - Optional error message.
   */
  getFirstDescendantByKindOrThrow<TKind extends SyntaxKind>(
    kind: TKind,
    order: TreeOrder | undefined,
    message?: string | (() => string),
  ): KindToNodeMappings[TKind];
  /**
   * Gets the first descendant by syntax kind or throws.
   * @param kind - Syntax kind.
   * @param message - Optional error message.
   */
  getFirstDescendantByKindOrThrow<TKind extends SyntaxKind>(kind: TKind, message?: string | (() => string)): KindToNodeMappings[TKind];
  getFirstDescendantByKindOrThrow<TKind extends SyntaxKind>(
    kind: TKind,
    orderOrMessage?: TreeOrder | string | (() => string),
    message?: string | (() => string),
  ): KindToNodeMappings[TKind] {
    let order: TreeOrder;
    let errorMessage: string | (() => string) | undefined;

    if (arguments.length >= 3) {
      order = (orderOrMessage as TreeOrder | undefined) ?? TreeOrder.Pre;
      errorMessage = message;
    } else if (orderOrMessage === TreeOrder.Pre || orderOrMessage === TreeOrder.Post) {
      order = orderOrMessage;
    } else {
      order = TreeOrder.Pre;
      errorMessage = orderOrMessage;
    }

    return this.getFirstDescendantByKind(kind, order)
      ?? throwInvalidOperation(errorMessage, `A descendant of kind ${getSyntaxKindName(kind)} was expected to be found.`, this);
  }

  /**
   * Gets the first descendant by syntax kind.
   * @param kind - Syntax kind.
   * @param order - Order to traverse the tree (defaults to `TreeOrder.Pre`).
   */
  getFirstDescendantByKind<TKind extends SyntaxKind>(kind: TKind, order: TreeOrder = TreeOrder.Pre): KindToNodeMappings[TKind] | undefined {
    if (order !== TreeOrder.Pre && order !== TreeOrder.Post)
      return errors.throwNotImplementedForNeverValueError(order);

    const compilerNode = this.compilerNode;
    const sourceFileNode = this._sourceFile;
    const sourceFile = sourceFileNode.compilerNode;
    let found: ts.Node | undefined;

    if (kind >= SyntaxKind.FirstNode && kind < SyntaxKind.FirstJSDocNode) {
      if (compilerNode.kind < SyntaxKind.FirstNode)
        return undefined;
      const find = order === TreeOrder.Pre
        ? (node: ts.Node): ts.Node | undefined => {
          if (node.kind === kind)
            return node;
          if (node.kind >= SyntaxKind.FirstNode)
            return node.forEachChild(find);
          return undefined;
        }
        : (node: ts.Node): ts.Node | undefined => {
          if (node.kind >= SyntaxKind.FirstNode) {
            const match = node.forEachChild(find);
            if (match != null)
              return match;
          }
          return node.kind === kind ? node : undefined;
        };

      if (compilerNode.kind === SyntaxKind.SyntaxList) {
        const children = ExtendedParser.getCompilerChildren(compilerNode, sourceFile);
        for (let i = 0; i < children.length; i++) {
          found = find(children[i]);
          if (found != null)
            break;
        }
      } else {
        found = compilerNode.forEachChild(find);
      }
      return found == null ? undefined : (this._context.compilerFactory.getNodeFromCompilerNode(found, sourceFileNode) as KindToNodeMappings[TKind]);
    }

    if (canUseFastDescendantSearchWithJsDoc(kind)) {
      const find = order === TreeOrder.Pre
        ? (node: ts.Node): ts.Node | undefined => {
          if (node.kind === kind)
            return node;
          if (node.kind >= SyntaxKind.FirstNode) {
            const jsDocs = (node as NodeWithJsDoc).jsDoc;
            if (jsDocs != null) {
              for (let i = 0; i < jsDocs.length; i++) {
                const match = find(jsDocs[i]);
                if (match != null)
                  return match;
              }
            }
            return node.forEachChild(find);
          }
          if (node.kind === SyntaxKind.EndOfFile) {
            const jsDocs = (node as NodeWithJsDoc).jsDoc;
            if (jsDocs != null) {
              for (let i = 0; i < jsDocs.length; i++) {
                const match = find(jsDocs[i]);
                if (match != null)
                  return match;
              }
            }
          }
          return undefined;
        }
        : (node: ts.Node): ts.Node | undefined => {
          if (node.kind >= SyntaxKind.FirstNode) {
            const jsDocs = (node as NodeWithJsDoc).jsDoc;
            if (jsDocs != null) {
              for (let i = 0; i < jsDocs.length; i++) {
                const match = find(jsDocs[i]);
                if (match != null)
                  return match;
              }
            }
            const match = node.forEachChild(find);
            if (match != null)
              return match;
          } else if (node.kind === SyntaxKind.EndOfFile) {
            const jsDocs = (node as NodeWithJsDoc).jsDoc;
            if (jsDocs != null) {
              for (let i = 0; i < jsDocs.length; i++) {
                const match = find(jsDocs[i]);
                if (match != null)
                  return match;
              }
            }
          }
          return node.kind === kind ? node : undefined;
        };

      if (compilerNode.kind === SyntaxKind.SyntaxList) {
        const children = ExtendedParser.getCompilerChildren(compilerNode, sourceFile);
        for (let i = 0; i < children.length; i++) {
          found = find(children[i]);
          if (found != null)
            break;
        }
      } else if (compilerNode.kind >= SyntaxKind.FirstNode) {
        const jsDocs = (compilerNode as NodeWithJsDoc).jsDoc;
        if (jsDocs != null) {
          for (let i = 0; i < jsDocs.length; i++) {
            found = find(jsDocs[i]);
            if (found != null)
              break;
          }
        }
        if (found == null)
          found = compilerNode.forEachChild(find);
      } else if (compilerNode.kind === SyntaxKind.EndOfFile) {
        const jsDocs = (compilerNode as NodeWithJsDoc).jsDoc;
        if (jsDocs != null) {
          for (let i = 0; i < jsDocs.length; i++) {
            found = find(jsDocs[i]);
            if (found != null)
              break;
          }
        }
      }
      return found == null ? undefined : (this._context.compilerFactory.getNodeFromCompilerNode(found, sourceFileNode) as KindToNodeMappings[TKind]);
    }

    if (order === TreeOrder.Pre) {
      const findPre = (node: ts.Node): ts.Node | undefined => {
        const children = ExtendedParser.getCompilerChildren(node, sourceFile);
        for (let i = 0; i < children.length; i++) {
          const child = children[i];
          if (child.kind === kind)
            return child;
          if (child.kind >= SyntaxKind.FirstNode || child.kind === SyntaxKind.EndOfFile) {
            const match = findPre(child);
            if (match != null)
              return match;
          }
        }
        return undefined;
      };
      found = findPre(compilerNode);
    } else {
      const findPost = (node: ts.Node): ts.Node | undefined => {
        const children = ExtendedParser.getCompilerChildren(node, sourceFile);
        for (let i = 0; i < children.length; i++) {
          const child = children[i];
          if (child.kind >= SyntaxKind.FirstNode || child.kind === SyntaxKind.EndOfFile) {
            const match = findPost(child);
            if (match != null)
              return match;
          }
          if (child.kind === kind)
            return child;
        }
        return undefined;
      };
      found = findPost(compilerNode);
    }

    return found == null ? undefined : (this._context.compilerFactory.getNodeFromCompilerNode(found, sourceFileNode) as KindToNodeMappings[TKind]);
  }

  /**
   * Gets the compiler children of the node.
   * @internal
   */
  _getCompilerChildren(): readonly ts.Node[] {
    return ExtendedParser.getCompilerChildren(this.compilerNode, this._sourceFile.compilerNode);
  }

  /**
   * Gets the compiler children of the node using .forEachChild
   * @internal
   */
  _getCompilerForEachChildren(): readonly ts.Node[] {
    return ExtendedParser.getCompilerForEachChildren(this.compilerNode, this._sourceFile.compilerNode);
  }

  /**
   * Gets children using forEachChildren (including JSDoc nodes) if it has no parsed tokens, otherwise getChildren.
   * @internal
   */
  _getCompilerChildrenFast() {
    return ExtendedParser.getCompilerChildrenFast(this.compilerNode, this._sourceFile.compilerNode);
  }

  /**
   * Gets the compiler children of the specified kind.
   * @internal
   */
  _getCompilerChildrenOfKind(kind: SyntaxKind) {
    const compilerNode = this.compilerNode;
    const result: ts.Node[] = [];
    if (useParseTreeSearchForChildrenOfKind(this, kind)) {
      this._sourceFile;
      if (compilerNode.kind < SyntaxKind.FirstNode)
        return result;
      compilerNode.forEachChild(c => {
        if (c.kind === kind)
          result.push(c);
      });
      return result;
    }

    const children = this._getCompilerChildren();
    for (let i = 0; i < children.length; i++) {
      if (children[i].kind === kind)
        result.push(children[i]);
    }
    return result;
  }

  /**
   * Gets the node's descendant compiler nodes filtered by syntax kind, based on an iterator.
   * @internal
   */
  *_getCompilerDescendantsOfKindIterator(kind: SyntaxKind, order: TreeOrder = TreeOrder.Pre): IterableIterator<ts.Node> {
    // if the first node is a SyntaxList then always use `.getCompilerChildren()`... after that go back to the appropriate search method
    const children = useParseTreeSearchForKind(this, kind) ? this._getCompilerForEachChildren() : this._getCompilerChildren();

    switch (order) {
      case TreeOrder.Pre:
        for (const child of children) {
          if (child.kind === kind)
            yield child;

          yield* yieldMatchingDescendants(this, child);
        }
        break;
      case TreeOrder.Post:
        for (const child of children) {
          yield* yieldMatchingDescendants(this, child);

          if (child.kind === kind)
            yield child;
        }
        break;
      default:
        errors.throwNotImplementedForNeverValueError(order);
    }

    function* yieldMatchingDescendants(thisNode: Node, child: ts.Node) {
      const descendants = useParseTreeSearchForKind(child.kind, kind)
        ? getCompilerForEachDescendantsIterator(child, order)
        : getCompilerDescendantsIterator(child, thisNode._sourceFile.compilerNode, order);

      for (const descendant of descendants) {
        if (descendant.kind === kind)
          yield descendant;
      }
    }
  }

  /**
   * Gets the node's descendant compiler nodes as an iterator.
   * @internal
   */
  _getCompilerDescendantsIterator(order: TreeOrder = TreeOrder.Pre): IterableIterator<ts.Node> {
    return getCompilerDescendantsIterator(this.compilerNode, this._sourceFile.compilerNode, order);
  }

  /**
   * Gets the node's for-each descendant compiler nodes as an iterator.
   * @internal
   */
  _getCompilerForEachDescendantsIterator(order: TreeOrder = TreeOrder.Pre): IterableIterator<ts.Node> {
    return getCompilerForEachDescendantsIterator(this.compilerNode, order);
  }

  /**
   * Gets the first compiler node child that matches the condition.
   * @param condition - Condition.
   * @internal
   */
  _getCompilerFirstChild(condition?: (node: ts.Node) => boolean) {
    for (const child of this._getCompilerChildren()) {
      if (condition == null || condition(child))
        return child;
    }
    return undefined;
  }

  /**
   * Gets the last compiler node child that matches the condition.
   * @param condition - Condition.
   * @internal
   */
  _getCompilerLastChild(condition?: (node: ts.Node) => boolean) {
    const children = this._getCompilerChildren();
    for (let i = children.length - 1; i >= 0; i--) {
      const child = children[i];
      if (condition == null || condition(child))
        return child;
    }
    return undefined;
  }

  /**
   * Gets the previous compiler siblings.
   *
   * Note: Closest sibling is the zero index.
   * @internal
   */
  _getCompilerPreviousSiblings() {
    const compilerNode = this.compilerNode;
    const children = this.#getSiblingCompilerChildren();
    const index = indexOfCompilerChild(children, compilerNode);
    const end = index === -1 ? children.length : index;
    const previousSiblings = new Array<ts.Node>(end);
    for (let i = end - 1, j = 0; i >= 0; i--, j++)
      previousSiblings[j] = children[i];
    return previousSiblings;
  }

  /**
   * Gets the next compiler siblings.
   *
   * Note: Closest sibling is the zero index.
   * @internal
   */
  _getCompilerNextSiblings() {
    const compilerNode = this.compilerNode;
    const children = this.#getSiblingCompilerChildren();
    const index = indexOfCompilerChild(children, compilerNode);
    if (index === -1 || index + 1 >= children.length)
      return [];
    return children.slice(index + 1);
  }

  /**
   * Gets the previous compiler sibling.
   * @param condition - Optional condition for getting the previous sibling.
   * @internal
   */
  _getCompilerPreviousSibling(condition?: (node: ts.Node) => boolean) {
    const compilerNode = this.compilerNode;
    const children = this.#getSiblingCompilerChildren();
    const index = indexOfCompilerChild(children, compilerNode);
    const end = index === -1 ? children.length : index;

    if (condition == null)
      return end > 0 ? children[end - 1] : undefined;

    for (let i = end - 1; i >= 0; i--) {
      if (condition(children[i]))
        return children[i];
    }

    return undefined;
  }

  /**
   * Gets the next compiler sibling.
   * @param condition - Optional condition for getting the previous sibling.
   * @internal
   */
  _getCompilerNextSibling(condition?: (node: ts.Node) => boolean) {
    const compilerNode = this.compilerNode;
    const children = this.#getSiblingCompilerChildren();
    const index = indexOfCompilerChild(children, compilerNode);
    if (index === -1)
      return undefined;

    if (condition == null)
      return index + 1 < children.length ? children[index + 1] : undefined;

    for (let i = index + 1; i < children.length; i++) {
      if (condition(children[i]))
        return children[i];
    }

    return undefined;
  }

  /** @internal */
  #getCompilerParentSyntaxList(): ts.SyntaxList | undefined {
    const compilerNode = this.compilerNode;
    const sourceFile = this._sourceFile.compilerNode;
    // comment nodes need special handling because they might not be within the range of the syntax list
    if (compilerNode.kind === SyntaxKind.SingleLineCommentTrivia || compilerNode.kind === SyntaxKind.MultiLineCommentTrivia) {
      const parent = compilerNode.parent ?? this.getParentOrThrow().compilerNode;
      return getCompilerChildSyntaxList(parent, sourceFile);
    }

    return getParentSyntaxList(compilerNode, sourceFile);
  }

  /** @internal */
  #getSiblingCompilerChildren(): readonly ts.Node[] {
    const sourceFile = this._sourceFile.compilerNode;
    const parent = this.#getCompilerParentSyntaxList() ?? this.compilerNode.parent ?? this.getParentOrThrow().compilerNode;
    return ExtendedParser.getCompilerChildren(parent, sourceFile);
  }

  /**
   * Gets the compiler child at the specified index.
   * @param index - Index.
   * @internal
   */
  _getCompilerChildAtIndex(index: number) {
    const children = this._getCompilerChildren();
    errors.throwIfOutOfRange(index, [0, children.length - 1], "index");
    return children[index];
  }

  /**
   * Gets a writer with the indentation text.
   * @internal
   */
  _getWriterWithIndentation() {
    const writer = this._getWriter();
    writer.setIndentationLevel(this.getIndentationLevel());
    return writer;
  }

  /**
   * Gets a writer with the queued indentation text.
   * @internal
   */
  _getWriterWithQueuedIndentation() {
    const writer = this._getWriter();
    writer.queueIndentationLevel(this.getIndentationLevel());
    return writer;
  }

  /**
   * Gets a writer with the child indentation text.
   * @internal
   */
  _getWriterWithChildIndentation() {
    const writer = this._getWriter();
    writer.setIndentationLevel(this.getChildIndentationLevel());
    return writer;
  }

  /**
   * Gets a writer with the queued child indentation text.
   * @internal
   */
  _getWriterWithQueuedChildIndentation() {
    const writer = this._getWriter();
    writer.queueIndentationLevel(this.getChildIndentationLevel());
    return writer;
  }

  /** @internal */
  _getTextWithQueuedChildIndentation(textOrWriterFunc: string | WriterFunction) {
    const writer = this._getWriterWithQueuedChildIndentation();
    if (typeof textOrWriterFunc === "string")
      writer.write(textOrWriterFunc);
    else
      textOrWriterFunc(writer);
    return writer.toString();
  }

  /**
   * Gets a writer with no child indentation text.
   * @internal
   */
  _getWriter() {
    return this._context.createWriter();
  }

  /**
   * Gets or creates a node from the internal cache.
   * @internal
   */
  _getNodeFromCompilerNode<LocalCompilerNodeType extends ts.Node = ts.Node>(
    compilerNode: LocalCompilerNodeType,
  ): CompilerNodeToWrappedType<LocalCompilerNodeType> {
    const sourceFile = this._sourceFile;
    if ((compilerNode as ts.Node) === sourceFile.#compilerNode)
      return sourceFile as unknown as CompilerNodeToWrappedType<LocalCompilerNodeType>;
    return this._context.compilerFactory.getNodeFromCompilerNode(compilerNode, sourceFile);
  }

  /**
   * Gets or creates a node from the internal cache, if it exists.
   * @internal
   */
  _getNodeFromCompilerNodeIfExists<LocalCompilerNodeType extends ts.Node = ts.Node>(
    compilerNode: LocalCompilerNodeType | undefined,
  ): CompilerNodeToWrappedType<LocalCompilerNodeType> | undefined {
    return compilerNode == null ? undefined : this._getNodeFromCompilerNode<LocalCompilerNodeType>(compilerNode);
  }

  /**
   * Ensures that the binder has bound the node before.
   * @internal
   */
  protected _ensureBound() {
    if ((this.compilerNode as any).symbol != null)
      return;
    this.getSymbol(); // binds the node
  }

  // the optional `readonly _?: never` on the method when `T` already matches the shape keeps
  // TypeScript from narrowing the false branch to `never` while preserving assignability
  /**
   * Gets if the node has an expression.
   * @param node - Node to check.
   */
  static hasExpression<T extends compiler.Node>(
    node: T,
  ): node is [T] extends [{ getExpression(): compiler.Expression }]
    ? T & { getExpression: { (): compiler.Expression; readonly _?: never } }
    : { getExpression(): compiler.Expression } & T
  {
    // this method is manually maintained
    return (node as any).getExpression?.() != null;
  }

  /**
   * Gets if the node has a name.
   * @param node - Node to check.
   */
  static hasName<T extends compiler.Node>(
    node: T,
  ): node is T & ([T] extends [{ getName(): string; getNameNode(): compiler.Node }]
    ? { getName: { (): string; readonly _?: never }; getNameNode(): compiler.Node }
    : { getName(): string; getNameNode(): compiler.Node })
  {
    // this method is manually maintained
    return typeof (node as any).getName?.() === "string";
  }

  /**
   * Gets if the node has a body.
   * @param node - Node to check.
   */
  static hasBody<T extends compiler.Node>(
    node: T,
  ): node is [T] extends [{ getBody(): compiler.Node }]
    ? T & { getBody: { (): compiler.Node; readonly _?: never } }
    : { getBody(): compiler.Node } & T
  {
    // this method is manually maintained
    return (node as any).getBody?.() != null;
  }

  /**
   * Gets if the node has a structure.
   * @param node - Node to check.
   */
  static hasStructure<T extends compiler.Node>(
    node: T,
  ): node is T & ([T] extends [{ getStructure(): Structures }]
    ? { getStructure: { (): Structures; readonly _?: never } }
    : { getStructure(): Structures })
  {
    // automatically generated: run `deno task code-generate` to update
    switch (node?.getKind()) {
      case SyntaxKind.BindingElement:
      case SyntaxKind.CallSignature:
      case SyntaxKind.CaseClause:
      case SyntaxKind.ClassDeclaration:
      case SyntaxKind.ClassStaticBlockDeclaration:
      case SyntaxKind.Constructor:
      case SyntaxKind.ConstructSignature:
      case SyntaxKind.Decorator:
      case SyntaxKind.DefaultClause:
      case SyntaxKind.EnumDeclaration:
      case SyntaxKind.EnumMember:
      case SyntaxKind.ExportAssignment:
      case SyntaxKind.ExportDeclaration:
      case SyntaxKind.ExportSpecifier:
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.GetAccessor:
      case SyntaxKind.ImportAttribute:
      case SyntaxKind.ImportDeclaration:
      case SyntaxKind.ImportEqualsDeclaration:
      case SyntaxKind.ImportSpecifier:
      case SyntaxKind.IndexSignature:
      case SyntaxKind.InterfaceDeclaration:
      case SyntaxKind.JSDoc:
      case SyntaxKind.JSDocAugmentsTag:
      case SyntaxKind.JSDocCallbackTag:
      case SyntaxKind.JSDocDeprecatedTag:
      case SyntaxKind.JSDocImplementsTag:
      case SyntaxKind.JSDocImportTag:
      case SyntaxKind.JSDocOverloadTag:
      case SyntaxKind.JSDocOverrideTag:
      case SyntaxKind.JSDocParameterTag:
      case SyntaxKind.JSDocPrivateTag:
      case SyntaxKind.JSDocPropertyTag:
      case SyntaxKind.JSDocProtectedTag:
      case SyntaxKind.JSDocPublicTag:
      case SyntaxKind.JSDocReadonlyTag:
      case SyntaxKind.JSDocReturnTag:
      case SyntaxKind.JSDocSatisfiesTag:
      case SyntaxKind.JSDocSeeTag:
      case SyntaxKind.JSDocTemplateTag:
      case SyntaxKind.JSDocThisTag:
      case SyntaxKind.JSDocThrowsTag:
      case SyntaxKind.JSDocTypedefTag:
      case SyntaxKind.JSDocTypeTag:
      case SyntaxKind.JSDocUnknownTag:
      case SyntaxKind.JsxAttribute:
      case SyntaxKind.JsxElement:
      case SyntaxKind.JsxFragment:
      case SyntaxKind.JsxSelfClosingElement:
      case SyntaxKind.JsxSpreadAttribute:
      case SyntaxKind.MethodDeclaration:
      case SyntaxKind.MethodSignature:
      case SyntaxKind.ModuleDeclaration:
      case SyntaxKind.Parameter:
      case SyntaxKind.PropertyAssignment:
      case SyntaxKind.PropertyDeclaration:
      case SyntaxKind.PropertySignature:
      case SyntaxKind.SetAccessor:
      case SyntaxKind.ShorthandPropertyAssignment:
      case SyntaxKind.SourceFile:
      case SyntaxKind.SpreadAssignment:
      case SyntaxKind.TypeAliasDeclaration:
      case SyntaxKind.TypeParameter:
      case SyntaxKind.VariableDeclaration:
      case SyntaxKind.VariableStatement:
        return true;
      default:
        return false;
    }
  }

  /** Creates a type guard for syntax kinds. */
  static is<TKind extends keyof KindToNodeMappings>(kind: TKind): (node: compiler.Node | undefined) => node is KindToNodeMappings[TKind] {
    return (node: compiler.Node | undefined): node is KindToNodeMappings[TKind] => {
      return node != null && node.compilerNode.kind === kind;
    };
  }

  /** Gets if the provided value is a Node. */
  static isNode(value: unknown): value is compiler.Node {
    return value != null && (value as any).compilerNode != null;
  }

  /** Gets if the provided node is a comment node. */
  static isCommentNode(node: compiler.Node | undefined): node is compiler.CommentStatement | compiler.CommentClassElement | compiler.CommentTypeElement | compiler.CommentObjectLiteralElement | compiler.CommentEnumMember {
    const kind = node?.getKind();
    return kind === SyntaxKind.SingleLineCommentTrivia || kind === SyntaxKind.MultiLineCommentTrivia;
  }

  /** Gets if the provided node is a CommentStatement. */
  static isCommentStatement(node: compiler.Node | undefined): node is compiler.CommentStatement {
    return (node?.compilerNode as compiler.CompilerCommentStatement)?._commentKind === compiler.CommentNodeKind.Statement;
  }

  /** Gets if the provided node is a CommentClassElement. */
  static isCommentClassElement(node: compiler.Node | undefined): node is compiler.CommentClassElement {
    return (node?.compilerNode as compiler.CompilerCommentClassElement)?._commentKind === compiler.CommentNodeKind.ClassElement;
  }

  /** Gets if the provided value is a CommentTypeElement. */
  static isCommentTypeElement(node: compiler.Node | undefined): node is compiler.CommentTypeElement {
    return (node?.compilerNode as compiler.CompilerCommentTypeElement)?._commentKind === compiler.CommentNodeKind.TypeElement;
  }

  /** Gets if the provided node is a CommentObjectLiteralElement. */
  static isCommentObjectLiteralElement(node: compiler.Node | undefined): node is compiler.CommentObjectLiteralElement {
    return (node?.compilerNode as compiler.CompilerCommentObjectLiteralElement)?._commentKind === compiler.CommentNodeKind.ObjectLiteralElement;
  }

  /** Gets if the provided node is a CommentEnumMember. */
  static isCommentEnumMember(node: compiler.Node | undefined): node is compiler.CommentEnumMember {
    return (node?.compilerNode as compiler.CompilerCommentEnumMember)?._commentKind == compiler.CommentNodeKind.EnumMember;
  }

  /** Gets if the node is an AbstractableNode. */
  static isAbstractable<T extends compiler.Node>(node: T | undefined): node is compiler.AbstractableNode & compiler.AbstractableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.ClassDeclaration:
      case SyntaxKind.ClassExpression:
      case SyntaxKind.ConstructorType:
      case SyntaxKind.GetAccessor:
      case SyntaxKind.MethodDeclaration:
      case SyntaxKind.PropertyDeclaration:
      case SyntaxKind.SetAccessor:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is an AmbientableNode. */
  static isAmbientable<T extends compiler.Node>(node: T | undefined): node is compiler.AmbientableNode & compiler.AmbientableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.ClassDeclaration:
      case SyntaxKind.EnumDeclaration:
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.InterfaceDeclaration:
      case SyntaxKind.ModuleDeclaration:
      case SyntaxKind.PropertyDeclaration:
      case SyntaxKind.TypeAliasDeclaration:
      case SyntaxKind.VariableStatement:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is an AnyKeyword. */
  static readonly isAnyKeyword: (node: compiler.Node | undefined) => node is compiler.Expression = createKindGuard(SyntaxKind.AnyKeyword);

  /** Gets if the node is an ArgumentedNode. */
  static isArgumented<T extends compiler.Node>(node: T | undefined): node is compiler.ArgumentedNode & compiler.ArgumentedNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.CallExpression:
      case SyntaxKind.NewExpression:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is an ArrayBindingPattern. */
  static readonly isArrayBindingPattern: (node: compiler.Node | undefined) => node is compiler.ArrayBindingPattern = createKindGuard(SyntaxKind.ArrayBindingPattern);
  /** Gets if the node is an ArrayLiteralExpression. */
  static readonly isArrayLiteralExpression: (node: compiler.Node | undefined) => node is compiler.ArrayLiteralExpression = createKindGuard(SyntaxKind.ArrayLiteralExpression);

  /** Gets if the node is an ArrayTypeNode. */
  static isArrayTypeNode(node: compiler.Node | undefined): node is compiler.ArrayTypeNode {
    return node?.getKind() === SyntaxKind.ArrayType;
  }

  /** Gets if the node is an ArrowFunction. */
  static readonly isArrowFunction: (node: compiler.Node | undefined) => node is compiler.ArrowFunction = createKindGuard(SyntaxKind.ArrowFunction);
  /** Gets if the node is an AsExpression. */
  static readonly isAsExpression: (node: compiler.Node | undefined) => node is compiler.AsExpression = createKindGuard(SyntaxKind.AsExpression);

  /** Gets if the node is an AsyncableNode. */
  static isAsyncable<T extends compiler.Node>(node: T | undefined): node is compiler.AsyncableNode & compiler.AsyncableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.ArrowFunction:
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.FunctionExpression:
      case SyntaxKind.MethodDeclaration:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is an AwaitableNode. */
  static isAwaitable<T extends compiler.Node>(node: T | undefined): node is compiler.AwaitableNode & compiler.AwaitableNodeExtensionType & T {
    return node?.getKind() === SyntaxKind.ForOfStatement;
  }

  /** Gets if the node is an AwaitExpression. */
  static readonly isAwaitExpression: (node: compiler.Node | undefined) => node is compiler.AwaitExpression = createKindGuard(SyntaxKind.AwaitExpression);
  /** Gets if the node is a BigIntKeyword. */
  static readonly isBigIntKeyword: (node: compiler.Node | undefined) => node is compiler.Node<ts.Token<SyntaxKind.BigIntKeyword>> = createKindGuard(SyntaxKind.BigIntKeyword);
  /** Gets if the node is a BigIntLiteral. */
  static readonly isBigIntLiteral: (node: compiler.Node | undefined) => node is compiler.BigIntLiteral = createKindGuard(SyntaxKind.BigIntLiteral);
  /** Gets if the node is a BinaryExpression. */
  static readonly isBinaryExpression: (node: compiler.Node | undefined) => node is compiler.BinaryExpression = createKindGuard(SyntaxKind.BinaryExpression);
  /** Gets if the node is a BindingElement. */
  static readonly isBindingElement: (node: compiler.Node | undefined) => node is compiler.BindingElement = createKindGuard(SyntaxKind.BindingElement);

  /** Gets if the node is a BindingNamedNode. */
  static isBindingNamed<T extends compiler.Node>(node: T | undefined): node is compiler.BindingNamedNode & compiler.BindingNamedNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.BindingElement:
      case SyntaxKind.Parameter:
      case SyntaxKind.VariableDeclaration:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a Block. */
  static readonly isBlock: (node: compiler.Node | undefined) => node is compiler.Block = createKindGuard(SyntaxKind.Block);

  /** Gets if the node is a BodiedNode. */
  static isBodied<T extends compiler.Node>(node: T | undefined): node is compiler.BodiedNode & compiler.BodiedNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.ArrowFunction:
      case SyntaxKind.ClassStaticBlockDeclaration:
      case SyntaxKind.FunctionExpression:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a BodyableNode. */
  static isBodyable<T extends compiler.Node>(node: T | undefined): node is compiler.BodyableNode & compiler.BodyableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.Constructor:
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.GetAccessor:
      case SyntaxKind.MethodDeclaration:
      case SyntaxKind.ModuleDeclaration:
      case SyntaxKind.SetAccessor:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a BooleanKeyword. */
  static readonly isBooleanKeyword: (node: compiler.Node | undefined) => node is compiler.Expression = createKindGuard(SyntaxKind.BooleanKeyword);
  /** Gets if the node is a BreakStatement. */
  static readonly isBreakStatement: (node: compiler.Node | undefined) => node is compiler.BreakStatement = createKindGuard(SyntaxKind.BreakStatement);
  /** Gets if the node is a CallExpression. */
  static readonly isCallExpression: (node: compiler.Node | undefined) => node is compiler.CallExpression = createKindGuard(SyntaxKind.CallExpression);

  /** Gets if the node is a CallSignatureDeclaration. */
  static isCallSignatureDeclaration(node: compiler.Node | undefined): node is compiler.CallSignatureDeclaration {
    return node?.getKind() === SyntaxKind.CallSignature;
  }

  /** Gets if the node is a CaseBlock. */
  static readonly isCaseBlock: (node: compiler.Node | undefined) => node is compiler.CaseBlock = createKindGuard(SyntaxKind.CaseBlock);
  /** Gets if the node is a CaseClause. */
  static readonly isCaseClause: (node: compiler.Node | undefined) => node is compiler.CaseClause = createKindGuard(SyntaxKind.CaseClause);
  /** Gets if the node is a CatchClause. */
  static readonly isCatchClause: (node: compiler.Node | undefined) => node is compiler.CatchClause = createKindGuard(SyntaxKind.CatchClause);

  /** Gets if the node is a ChildOrderableNode. */
  static isChildOrderable<T extends compiler.Node>(node: T | undefined): node is compiler.ChildOrderableNode & compiler.ChildOrderableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.BindingElement:
      case SyntaxKind.Block:
      case SyntaxKind.BreakStatement:
      case SyntaxKind.CallSignature:
      case SyntaxKind.ClassDeclaration:
      case SyntaxKind.ClassStaticBlockDeclaration:
      case SyntaxKind.Constructor:
      case SyntaxKind.ConstructSignature:
      case SyntaxKind.ContinueStatement:
      case SyntaxKind.DebuggerStatement:
      case SyntaxKind.DoStatement:
      case SyntaxKind.EmptyStatement:
      case SyntaxKind.EnumDeclaration:
      case SyntaxKind.EnumMember:
      case SyntaxKind.ExportAssignment:
      case SyntaxKind.ExportDeclaration:
      case SyntaxKind.ExportSpecifier:
      case SyntaxKind.ExpressionStatement:
      case SyntaxKind.ExpressionWithTypeArguments:
      case SyntaxKind.ForInStatement:
      case SyntaxKind.ForOfStatement:
      case SyntaxKind.ForStatement:
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.GetAccessor:
      case SyntaxKind.IfStatement:
      case SyntaxKind.ImportAttribute:
      case SyntaxKind.ImportDeclaration:
      case SyntaxKind.ImportEqualsDeclaration:
      case SyntaxKind.ImportSpecifier:
      case SyntaxKind.IndexSignature:
      case SyntaxKind.InterfaceDeclaration:
      case SyntaxKind.LabeledStatement:
      case SyntaxKind.MethodDeclaration:
      case SyntaxKind.MethodSignature:
      case SyntaxKind.ModuleBlock:
      case SyntaxKind.ModuleDeclaration:
      case SyntaxKind.NamespaceExportDeclaration:
      case SyntaxKind.NotEmittedStatement:
      case SyntaxKind.OmittedExpression:
      case SyntaxKind.Parameter:
      case SyntaxKind.PropertyAssignment:
      case SyntaxKind.PropertyDeclaration:
      case SyntaxKind.PropertySignature:
      case SyntaxKind.ReturnStatement:
      case SyntaxKind.SetAccessor:
      case SyntaxKind.ShorthandPropertyAssignment:
      case SyntaxKind.SpreadAssignment:
      case SyntaxKind.SwitchStatement:
      case SyntaxKind.ThrowStatement:
      case SyntaxKind.TryStatement:
      case SyntaxKind.TypeAliasDeclaration:
      case SyntaxKind.TypeParameter:
      case SyntaxKind.TypeReference:
      case SyntaxKind.VariableDeclaration:
      case SyntaxKind.VariableStatement:
      case SyntaxKind.WhileStatement:
      case SyntaxKind.WithStatement:
        return true;
      default:
        return Node.isCommentNode(node);
    }
  }

  /** Gets if the node is a ClassDeclaration. */
  static readonly isClassDeclaration: (node: compiler.Node | undefined) => node is compiler.ClassDeclaration = createKindGuard(SyntaxKind.ClassDeclaration);
  /** Gets if the node is a ClassExpression. */
  static readonly isClassExpression: (node: compiler.Node | undefined) => node is compiler.ClassExpression = createKindGuard(SyntaxKind.ClassExpression);

  /** Gets if the node is a ClassLikeDeclarationBase. */
  static isClassLikeDeclarationBase<T extends compiler.Node>(node: T | undefined): node is compiler.ClassLikeDeclarationBase & compiler.ClassLikeDeclarationBaseExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.ClassDeclaration:
      case SyntaxKind.ClassExpression:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a ClassStaticBlockDeclaration. */
  static readonly isClassStaticBlockDeclaration: (node: compiler.Node | undefined) => node is compiler.ClassStaticBlockDeclaration = createKindGuard(SyntaxKind.ClassStaticBlockDeclaration);
  /** Gets if the node is a ComputedPropertyName. */
  static readonly isComputedPropertyName: (node: compiler.Node | undefined) => node is compiler.ComputedPropertyName = createKindGuard(SyntaxKind.ComputedPropertyName);
  /** Gets if the node is a ConditionalExpression. */
  static readonly isConditionalExpression: (node: compiler.Node | undefined) => node is compiler.ConditionalExpression = createKindGuard(SyntaxKind.ConditionalExpression);

  /** Gets if the node is a ConditionalTypeNode. */
  static isConditionalTypeNode(node: compiler.Node | undefined): node is compiler.ConditionalTypeNode {
    return node?.getKind() === SyntaxKind.ConditionalType;
  }

  /** Gets if the node is a ConstructorDeclaration. */
  static isConstructorDeclaration(node: compiler.Node | undefined): node is compiler.ConstructorDeclaration {
    return node?.getKind() === SyntaxKind.Constructor;
  }

  /** Gets if the node is a ConstructorTypeNode. */
  static isConstructorTypeNode(node: compiler.Node | undefined): node is compiler.ConstructorTypeNode {
    return node?.getKind() === SyntaxKind.ConstructorType;
  }

  /** Gets if the node is a ConstructSignatureDeclaration. */
  static isConstructSignatureDeclaration(node: compiler.Node | undefined): node is compiler.ConstructSignatureDeclaration {
    return node?.getKind() === SyntaxKind.ConstructSignature;
  }

  /** Gets if the node is a ContinueStatement. */
  static readonly isContinueStatement: (node: compiler.Node | undefined) => node is compiler.ContinueStatement = createKindGuard(SyntaxKind.ContinueStatement);
  /** Gets if the node is a DebuggerStatement. */
  static readonly isDebuggerStatement: (node: compiler.Node | undefined) => node is compiler.DebuggerStatement = createKindGuard(SyntaxKind.DebuggerStatement);

  /** Gets if the node is a DecoratableNode. */
  static isDecoratable<T extends compiler.Node>(node: T | undefined): node is compiler.DecoratableNode & compiler.DecoratableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.ClassDeclaration:
      case SyntaxKind.ClassExpression:
      case SyntaxKind.GetAccessor:
      case SyntaxKind.MethodDeclaration:
      case SyntaxKind.Parameter:
      case SyntaxKind.PropertyDeclaration:
      case SyntaxKind.SetAccessor:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a Decorator. */
  static readonly isDecorator: (node: compiler.Node | undefined) => node is compiler.Decorator = createKindGuard(SyntaxKind.Decorator);
  /** Gets if the node is a DefaultClause. */
  static readonly isDefaultClause: (node: compiler.Node | undefined) => node is compiler.DefaultClause = createKindGuard(SyntaxKind.DefaultClause);
  /** Gets if the node is a DeleteExpression. */
  static readonly isDeleteExpression: (node: compiler.Node | undefined) => node is compiler.DeleteExpression = createKindGuard(SyntaxKind.DeleteExpression);
  /** Gets if the node is a DoStatement. */
  static readonly isDoStatement: (node: compiler.Node | undefined) => node is compiler.DoStatement = createKindGuard(SyntaxKind.DoStatement);

  /** Gets if the node is a DotDotDotTokenableNode. */
  static isDotDotDotTokenable<T extends compiler.Node>(node: T | undefined): node is compiler.DotDotDotTokenableNode & compiler.DotDotDotTokenableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.BindingElement:
      case SyntaxKind.JsxExpression:
      case SyntaxKind.NamedTupleMember:
      case SyntaxKind.Parameter:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is an ElementAccessExpression. */
  static readonly isElementAccessExpression: (node: compiler.Node | undefined) => node is compiler.ElementAccessExpression = createKindGuard(SyntaxKind.ElementAccessExpression);
  /** Gets if the node is an EmptyStatement. */
  static readonly isEmptyStatement: (node: compiler.Node | undefined) => node is compiler.EmptyStatement = createKindGuard(SyntaxKind.EmptyStatement);
  /** Gets if the node is an EnumDeclaration. */
  static readonly isEnumDeclaration: (node: compiler.Node | undefined) => node is compiler.EnumDeclaration = createKindGuard(SyntaxKind.EnumDeclaration);
  /** Gets if the node is an EnumMember. */
  static readonly isEnumMember: (node: compiler.Node | undefined) => node is compiler.EnumMember = createKindGuard(SyntaxKind.EnumMember);

  /** Gets if the node is an ExclamationTokenableNode. */
  static isExclamationTokenable<T extends compiler.Node>(node: T | undefined): node is compiler.ExclamationTokenableNode & compiler.ExclamationTokenableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.PropertyDeclaration:
      case SyntaxKind.VariableDeclaration:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is an ExportableNode. */
  static isExportable<T extends compiler.Node>(node: T | undefined): node is compiler.ExportableNode & compiler.ExportableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.ClassDeclaration:
      case SyntaxKind.EnumDeclaration:
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.ImportEqualsDeclaration:
      case SyntaxKind.InterfaceDeclaration:
      case SyntaxKind.ModuleDeclaration:
      case SyntaxKind.TypeAliasDeclaration:
      case SyntaxKind.VariableStatement:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is an ExportAssignment. */
  static readonly isExportAssignment: (node: compiler.Node | undefined) => node is compiler.ExportAssignment = createKindGuard(SyntaxKind.ExportAssignment);
  /** Gets if the node is an ExportDeclaration. */
  static readonly isExportDeclaration: (node: compiler.Node | undefined) => node is compiler.ExportDeclaration = createKindGuard(SyntaxKind.ExportDeclaration);

  /** Gets if the node is an ExportGetableNode. */
  static isExportGetable<T extends compiler.Node>(node: T | undefined): node is compiler.ExportGetableNode & compiler.ExportGetableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.ClassDeclaration:
      case SyntaxKind.EnumDeclaration:
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.ImportEqualsDeclaration:
      case SyntaxKind.InterfaceDeclaration:
      case SyntaxKind.ModuleDeclaration:
      case SyntaxKind.TypeAliasDeclaration:
      case SyntaxKind.VariableDeclaration:
      case SyntaxKind.VariableStatement:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is an ExportSpecifier. */
  static readonly isExportSpecifier: (node: compiler.Node | undefined) => node is compiler.ExportSpecifier = createKindGuard(SyntaxKind.ExportSpecifier);

  /** Gets if the node is an Expression. */
  static isExpression(node: compiler.Node | undefined): node is compiler.Expression {
    switch (node?.getKind()) {
      case SyntaxKind.AnyKeyword:
      case SyntaxKind.BooleanKeyword:
      case SyntaxKind.NumberKeyword:
      case SyntaxKind.ObjectKeyword:
      case SyntaxKind.StringKeyword:
      case SyntaxKind.SymbolKeyword:
      case SyntaxKind.UndefinedKeyword:
      case SyntaxKind.SyntheticExpression:
      case SyntaxKind.ArrayLiteralExpression:
      case SyntaxKind.ArrowFunction:
      case SyntaxKind.AsExpression:
      case SyntaxKind.AwaitExpression:
      case SyntaxKind.BigIntLiteral:
      case SyntaxKind.BinaryExpression:
      case SyntaxKind.CallExpression:
      case SyntaxKind.ClassExpression:
      case SyntaxKind.ConditionalExpression:
      case SyntaxKind.DeleteExpression:
      case SyntaxKind.ElementAccessExpression:
      case SyntaxKind.ExpressionWithTypeArguments:
      case SyntaxKind.FalseKeyword:
      case SyntaxKind.FunctionExpression:
      case SyntaxKind.Identifier:
      case SyntaxKind.ImportKeyword:
      case SyntaxKind.JsxClosingFragment:
      case SyntaxKind.JsxElement:
      case SyntaxKind.JsxExpression:
      case SyntaxKind.JsxFragment:
      case SyntaxKind.JsxOpeningElement:
      case SyntaxKind.JsxOpeningFragment:
      case SyntaxKind.JsxSelfClosingElement:
      case SyntaxKind.MetaProperty:
      case SyntaxKind.NewExpression:
      case SyntaxKind.NonNullExpression:
      case SyntaxKind.NoSubstitutionTemplateLiteral:
      case SyntaxKind.NullKeyword:
      case SyntaxKind.NumericLiteral:
      case SyntaxKind.ObjectLiteralExpression:
      case SyntaxKind.OmittedExpression:
      case SyntaxKind.ParenthesizedExpression:
      case SyntaxKind.PartiallyEmittedExpression:
      case SyntaxKind.PostfixUnaryExpression:
      case SyntaxKind.PrefixUnaryExpression:
      case SyntaxKind.PropertyAccessExpression:
      case SyntaxKind.RegularExpressionLiteral:
      case SyntaxKind.SatisfiesExpression:
      case SyntaxKind.SpreadElement:
      case SyntaxKind.StringLiteral:
      case SyntaxKind.SuperKeyword:
      case SyntaxKind.TaggedTemplateExpression:
      case SyntaxKind.TemplateExpression:
      case SyntaxKind.ThisKeyword:
      case SyntaxKind.TrueKeyword:
      case SyntaxKind.TypeAssertionExpression:
      case SyntaxKind.TypeOfExpression:
      case SyntaxKind.VoidExpression:
      case SyntaxKind.YieldExpression:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is an ExpressionableNode. */
  static isExpressionable<T extends compiler.Node>(node: T | undefined): node is compiler.ExpressionableNode & compiler.ExpressionableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.ExternalModuleReference:
      case SyntaxKind.JsxExpression:
      case SyntaxKind.ReturnStatement:
      case SyntaxKind.YieldExpression:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is an ExpressionedNode. */
  static isExpressioned<T extends compiler.Node>(node: T | undefined): node is compiler.ExpressionedNode & compiler.ExpressionedNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.AsExpression:
      case SyntaxKind.CaseClause:
      case SyntaxKind.ComputedPropertyName:
      case SyntaxKind.DoStatement:
      case SyntaxKind.ExportAssignment:
      case SyntaxKind.ExpressionStatement:
      case SyntaxKind.ForInStatement:
      case SyntaxKind.ForOfStatement:
      case SyntaxKind.IfStatement:
      case SyntaxKind.JsxSpreadAttribute:
      case SyntaxKind.NonNullExpression:
      case SyntaxKind.ParenthesizedExpression:
      case SyntaxKind.PartiallyEmittedExpression:
      case SyntaxKind.SatisfiesExpression:
      case SyntaxKind.SpreadAssignment:
      case SyntaxKind.SpreadElement:
      case SyntaxKind.SwitchStatement:
      case SyntaxKind.TemplateSpan:
      case SyntaxKind.ThrowStatement:
      case SyntaxKind.WhileStatement:
      case SyntaxKind.WithStatement:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is an ExpressionStatement. */
  static readonly isExpressionStatement: (node: compiler.Node | undefined) => node is compiler.ExpressionStatement = createKindGuard(SyntaxKind.ExpressionStatement);
  /** Gets if the node is an ExpressionWithTypeArguments. */
  static readonly isExpressionWithTypeArguments: (node: compiler.Node | undefined) => node is compiler.ExpressionWithTypeArguments = createKindGuard(SyntaxKind.ExpressionWithTypeArguments);

  /** Gets if the node is an ExtendsClauseableNode. */
  static isExtendsClauseable<T extends compiler.Node>(node: T | undefined): node is compiler.ExtendsClauseableNode & compiler.ExtendsClauseableNodeExtensionType & T {
    return node?.getKind() === SyntaxKind.InterfaceDeclaration;
  }

  /** Gets if the node is an ExternalModuleReference. */
  static readonly isExternalModuleReference: (node: compiler.Node | undefined) => node is compiler.ExternalModuleReference = createKindGuard(SyntaxKind.ExternalModuleReference);

  /** Gets if the node is a FalseLiteral. */
  static isFalseLiteral(node: compiler.Node | undefined): node is compiler.FalseLiteral {
    return node?.getKind() === SyntaxKind.FalseKeyword;
  }

  /** Gets if the node is a ForInStatement. */
  static readonly isForInStatement: (node: compiler.Node | undefined) => node is compiler.ForInStatement = createKindGuard(SyntaxKind.ForInStatement);
  /** Gets if the node is a ForOfStatement. */
  static readonly isForOfStatement: (node: compiler.Node | undefined) => node is compiler.ForOfStatement = createKindGuard(SyntaxKind.ForOfStatement);
  /** Gets if the node is a ForStatement. */
  static readonly isForStatement: (node: compiler.Node | undefined) => node is compiler.ForStatement = createKindGuard(SyntaxKind.ForStatement);
  /** Gets if the node is a FunctionDeclaration. */
  static readonly isFunctionDeclaration: (node: compiler.Node | undefined) => node is compiler.FunctionDeclaration = createKindGuard(SyntaxKind.FunctionDeclaration);
  /** Gets if the node is a FunctionExpression. */
  static readonly isFunctionExpression: (node: compiler.Node | undefined) => node is compiler.FunctionExpression = createKindGuard(SyntaxKind.FunctionExpression);

  /** Gets if the node is a FunctionLikeDeclaration. */
  static isFunctionLikeDeclaration<T extends compiler.Node>(node: T | undefined): node is compiler.FunctionLikeDeclaration & compiler.FunctionLikeDeclarationExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.ArrowFunction:
      case SyntaxKind.Constructor:
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.GetAccessor:
      case SyntaxKind.MethodDeclaration:
      case SyntaxKind.SetAccessor:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a FunctionTypeNode. */
  static isFunctionTypeNode(node: compiler.Node | undefined): node is compiler.FunctionTypeNode {
    return node?.getKind() === SyntaxKind.FunctionType;
  }

  /** Gets if the node is a GeneratorableNode. */
  static isGeneratorable<T extends compiler.Node>(node: T | undefined): node is compiler.GeneratorableNode & compiler.GeneratorableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.FunctionExpression:
      case SyntaxKind.MethodDeclaration:
      case SyntaxKind.YieldExpression:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a GetAccessorDeclaration. */
  static isGetAccessorDeclaration(node: compiler.Node | undefined): node is compiler.GetAccessorDeclaration {
    return node?.getKind() === SyntaxKind.GetAccessor;
  }

  /** Gets if the node is a HeritageClause. */
  static readonly isHeritageClause: (node: compiler.Node | undefined) => node is compiler.HeritageClause = createKindGuard(SyntaxKind.HeritageClause);

  /** Gets if the node is a HeritageClauseableNode. */
  static isHeritageClauseable<T extends compiler.Node>(node: T | undefined): node is compiler.HeritageClauseableNode & compiler.HeritageClauseableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.ClassDeclaration:
      case SyntaxKind.ClassExpression:
      case SyntaxKind.InterfaceDeclaration:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a Identifier. */
  static readonly isIdentifier: (node: compiler.Node | undefined) => node is compiler.Identifier = createKindGuard(SyntaxKind.Identifier);
  /** Gets if the node is a IfStatement. */
  static readonly isIfStatement: (node: compiler.Node | undefined) => node is compiler.IfStatement = createKindGuard(SyntaxKind.IfStatement);

  /** Gets if the node is a ImplementsClauseableNode. */
  static isImplementsClauseable<T extends compiler.Node>(node: T | undefined): node is compiler.ImplementsClauseableNode & compiler.ImplementsClauseableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.ClassDeclaration:
      case SyntaxKind.ClassExpression:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a ImportAttribute. */
  static readonly isImportAttribute: (node: compiler.Node | undefined) => node is compiler.ImportAttribute = createKindGuard(SyntaxKind.ImportAttribute);

  /** Gets if the node is a ImportAttributeNamedNode. */
  static isImportAttributeNamed<T extends compiler.Node>(node: T | undefined): node is compiler.ImportAttributeNamedNode & compiler.ImportAttributeNamedNodeExtensionType & T {
    return node?.getKind() === SyntaxKind.ImportAttribute;
  }

  /** Gets if the node is a ImportAttributes. */
  static readonly isImportAttributes: (node: compiler.Node | undefined) => node is compiler.ImportAttributes = createKindGuard(SyntaxKind.ImportAttributes);
  /** Gets if the node is a ImportClause. */
  static readonly isImportClause: (node: compiler.Node | undefined) => node is compiler.ImportClause = createKindGuard(SyntaxKind.ImportClause);
  /** Gets if the node is a ImportDeclaration. */
  static readonly isImportDeclaration: (node: compiler.Node | undefined) => node is compiler.ImportDeclaration = createKindGuard(SyntaxKind.ImportDeclaration);
  /** Gets if the node is a ImportEqualsDeclaration. */
  static readonly isImportEqualsDeclaration: (node: compiler.Node | undefined) => node is compiler.ImportEqualsDeclaration = createKindGuard(SyntaxKind.ImportEqualsDeclaration);

  /** Gets if the node is a ImportExpression. */
  static isImportExpression(node: compiler.Node | undefined): node is compiler.ImportExpression {
    return node?.getKind() === SyntaxKind.ImportKeyword;
  }

  /** Gets if the node is a ImportSpecifier. */
  static readonly isImportSpecifier: (node: compiler.Node | undefined) => node is compiler.ImportSpecifier = createKindGuard(SyntaxKind.ImportSpecifier);

  /** Gets if the node is a ImportTypeNode. */
  static isImportTypeNode(node: compiler.Node | undefined): node is compiler.ImportTypeNode {
    return node?.getKind() === SyntaxKind.ImportType;
  }

  /** Gets if the node is a IndexedAccessTypeNode. */
  static isIndexedAccessTypeNode(node: compiler.Node | undefined): node is compiler.IndexedAccessTypeNode {
    return node?.getKind() === SyntaxKind.IndexedAccessType;
  }

  /** Gets if the node is a IndexSignatureDeclaration. */
  static isIndexSignatureDeclaration(node: compiler.Node | undefined): node is compiler.IndexSignatureDeclaration {
    return node?.getKind() === SyntaxKind.IndexSignature;
  }

  /** Gets if the node is a InferKeyword. */
  static readonly isInferKeyword: (node: compiler.Node | undefined) => node is compiler.Node<ts.Token<SyntaxKind.InferKeyword>> = createKindGuard(SyntaxKind.InferKeyword);

  /** Gets if the node is a InferTypeNode. */
  static isInferTypeNode(node: compiler.Node | undefined): node is compiler.InferTypeNode {
    return node?.getKind() === SyntaxKind.InferType;
  }

  /** Gets if the node is a InitializerExpressionableNode. */
  static isInitializerExpressionable<T extends compiler.Node>(node: T | undefined): node is compiler.InitializerExpressionableNode & compiler.InitializerExpressionableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.BindingElement:
      case SyntaxKind.EnumMember:
      case SyntaxKind.Parameter:
      case SyntaxKind.PropertyDeclaration:
      case SyntaxKind.PropertySignature:
      case SyntaxKind.VariableDeclaration:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a InitializerExpressionGetableNode. */
  static isInitializerExpressionGetable<T extends compiler.Node>(node: T | undefined): node is compiler.InitializerExpressionGetableNode & compiler.InitializerExpressionGetableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.BindingElement:
      case SyntaxKind.EnumMember:
      case SyntaxKind.Parameter:
      case SyntaxKind.PropertyAssignment:
      case SyntaxKind.PropertyDeclaration:
      case SyntaxKind.PropertySignature:
      case SyntaxKind.ShorthandPropertyAssignment:
      case SyntaxKind.VariableDeclaration:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a InterfaceDeclaration. */
  static readonly isInterfaceDeclaration: (node: compiler.Node | undefined) => node is compiler.InterfaceDeclaration = createKindGuard(SyntaxKind.InterfaceDeclaration);

  /** Gets if the node is a IntersectionTypeNode. */
  static isIntersectionTypeNode(node: compiler.Node | undefined): node is compiler.IntersectionTypeNode {
    return node?.getKind() === SyntaxKind.IntersectionType;
  }

  /** Gets if the node is a IntrinsicKeyword. */
  static readonly isIntrinsicKeyword: (node: compiler.Node | undefined) => node is compiler.Node<ts.Token<SyntaxKind.IntrinsicKeyword>> = createKindGuard(SyntaxKind.IntrinsicKeyword);

  /** Gets if the node is a IterationStatement. */
  static isIterationStatement(node: compiler.Node | undefined): node is compiler.IterationStatement {
    switch (node?.getKind()) {
      case SyntaxKind.DoStatement:
      case SyntaxKind.ForInStatement:
      case SyntaxKind.ForOfStatement:
      case SyntaxKind.ForStatement:
      case SyntaxKind.WhileStatement:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a JSDoc. */
  static readonly isJSDoc: (node: compiler.Node | undefined) => node is compiler.JSDoc = createKindGuard(SyntaxKind.JSDoc);

  /** Gets if the node is a JSDocableNode. */
  static isJSDocable<T extends compiler.Node>(node: T | undefined): node is compiler.JSDocableNode & compiler.JSDocableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.ArrowFunction:
      case SyntaxKind.Block:
      case SyntaxKind.BreakStatement:
      case SyntaxKind.CallSignature:
      case SyntaxKind.CaseClause:
      case SyntaxKind.ClassDeclaration:
      case SyntaxKind.ClassExpression:
      case SyntaxKind.ClassStaticBlockDeclaration:
      case SyntaxKind.Constructor:
      case SyntaxKind.ConstructorType:
      case SyntaxKind.ConstructSignature:
      case SyntaxKind.ContinueStatement:
      case SyntaxKind.DebuggerStatement:
      case SyntaxKind.DoStatement:
      case SyntaxKind.EmptyStatement:
      case SyntaxKind.EnumDeclaration:
      case SyntaxKind.EnumMember:
      case SyntaxKind.ExportAssignment:
      case SyntaxKind.ExportDeclaration:
      case SyntaxKind.ExportSpecifier:
      case SyntaxKind.ExpressionStatement:
      case SyntaxKind.ForInStatement:
      case SyntaxKind.ForOfStatement:
      case SyntaxKind.ForStatement:
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.FunctionExpression:
      case SyntaxKind.FunctionType:
      case SyntaxKind.GetAccessor:
      case SyntaxKind.IfStatement:
      case SyntaxKind.ImportDeclaration:
      case SyntaxKind.ImportEqualsDeclaration:
      case SyntaxKind.IndexSignature:
      case SyntaxKind.InterfaceDeclaration:
      case SyntaxKind.LabeledStatement:
      case SyntaxKind.MethodDeclaration:
      case SyntaxKind.MethodSignature:
      case SyntaxKind.ModuleDeclaration:
      case SyntaxKind.NamedTupleMember:
      case SyntaxKind.NamespaceExportDeclaration:
      case SyntaxKind.Parameter:
      case SyntaxKind.ParenthesizedExpression:
      case SyntaxKind.PropertyAssignment:
      case SyntaxKind.PropertyDeclaration:
      case SyntaxKind.PropertySignature:
      case SyntaxKind.ReturnStatement:
      case SyntaxKind.SetAccessor:
      case SyntaxKind.ShorthandPropertyAssignment:
      case SyntaxKind.SpreadAssignment:
      case SyntaxKind.SwitchStatement:
      case SyntaxKind.ThrowStatement:
      case SyntaxKind.TryStatement:
      case SyntaxKind.TypeAliasDeclaration:
      case SyntaxKind.VariableDeclaration:
      case SyntaxKind.VariableStatement:
      case SyntaxKind.WhileStatement:
      case SyntaxKind.WithStatement:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a JSDocAllType. */
  static readonly isJSDocAllType: (node: compiler.Node | undefined) => node is compiler.JSDocAllType = createKindGuard(SyntaxKind.JSDocAllType);
  /** Gets if the node is a JSDocAugmentsTag. */
  static readonly isJSDocAugmentsTag: (node: compiler.Node | undefined) => node is compiler.JSDocAugmentsTag = createKindGuard(SyntaxKind.JSDocAugmentsTag);
  /** Gets if the node is a JSDocCallbackTag. */
  static readonly isJSDocCallbackTag: (node: compiler.Node | undefined) => node is compiler.JSDocCallbackTag = createKindGuard(SyntaxKind.JSDocCallbackTag);
  /** Gets if the node is a JSDocDeprecatedTag. */
  static readonly isJSDocDeprecatedTag: (node: compiler.Node | undefined) => node is compiler.JSDocDeprecatedTag = createKindGuard(SyntaxKind.JSDocDeprecatedTag);
  /** Gets if the node is a JSDocImplementsTag. */
  static readonly isJSDocImplementsTag: (node: compiler.Node | undefined) => node is compiler.JSDocImplementsTag = createKindGuard(SyntaxKind.JSDocImplementsTag);
  /** Gets if the node is a JSDocImportTag. */
  static readonly isJSDocImportTag: (node: compiler.Node | undefined) => node is compiler.JSDocImportTag = createKindGuard(SyntaxKind.JSDocImportTag);
  /** Gets if the node is a JSDocLink. */
  static readonly isJSDocLink: (node: compiler.Node | undefined) => node is compiler.JSDocLink = createKindGuard(SyntaxKind.JSDocLink);
  /** Gets if the node is a JSDocLinkCode. */
  static readonly isJSDocLinkCode: (node: compiler.Node | undefined) => node is compiler.JSDocLinkCode = createKindGuard(SyntaxKind.JSDocLinkCode);
  /** Gets if the node is a JSDocLinkPlain. */
  static readonly isJSDocLinkPlain: (node: compiler.Node | undefined) => node is compiler.JSDocLinkPlain = createKindGuard(SyntaxKind.JSDocLinkPlain);
  /** Gets if the node is a JSDocNameReference. */
  static readonly isJSDocNameReference: (node: compiler.Node | undefined) => node is compiler.JSDocNameReference = createKindGuard(SyntaxKind.JSDocNameReference);
  /** Gets if the node is a JSDocNonNullableType. */
  static readonly isJSDocNonNullableType: (node: compiler.Node | undefined) => node is compiler.JSDocNonNullableType = createKindGuard(SyntaxKind.JSDocNonNullableType);
  /** Gets if the node is a JSDocNullableType. */
  static readonly isJSDocNullableType: (node: compiler.Node | undefined) => node is compiler.JSDocNullableType = createKindGuard(SyntaxKind.JSDocNullableType);
  /** Gets if the node is a JSDocOptionalType. */
  static readonly isJSDocOptionalType: (node: compiler.Node | undefined) => node is compiler.JSDocOptionalType = createKindGuard(SyntaxKind.JSDocOptionalType);
  /** Gets if the node is a JSDocOverloadTag. */
  static readonly isJSDocOverloadTag: (node: compiler.Node | undefined) => node is compiler.JSDocOverloadTag = createKindGuard(SyntaxKind.JSDocOverloadTag);
  /** Gets if the node is a JSDocOverrideTag. */
  static readonly isJSDocOverrideTag: (node: compiler.Node | undefined) => node is compiler.JSDocOverrideTag = createKindGuard(SyntaxKind.JSDocOverrideTag);
  /** Gets if the node is a JSDocParameterTag. */
  static readonly isJSDocParameterTag: (node: compiler.Node | undefined) => node is compiler.JSDocParameterTag = createKindGuard(SyntaxKind.JSDocParameterTag);
  /** Gets if the node is a JSDocPrivateTag. */
  static readonly isJSDocPrivateTag: (node: compiler.Node | undefined) => node is compiler.JSDocPrivateTag = createKindGuard(SyntaxKind.JSDocPrivateTag);

  /** Gets if the node is a JSDocPropertyLikeTag. */
  static isJSDocPropertyLikeTag<T extends compiler.Node>(node: T | undefined): node is compiler.JSDocPropertyLikeTag & compiler.JSDocPropertyLikeTagExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.JSDocParameterTag:
      case SyntaxKind.JSDocPropertyTag:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a JSDocPropertyTag. */
  static readonly isJSDocPropertyTag: (node: compiler.Node | undefined) => node is compiler.JSDocPropertyTag = createKindGuard(SyntaxKind.JSDocPropertyTag);
  /** Gets if the node is a JSDocProtectedTag. */
  static readonly isJSDocProtectedTag: (node: compiler.Node | undefined) => node is compiler.JSDocProtectedTag = createKindGuard(SyntaxKind.JSDocProtectedTag);
  /** Gets if the node is a JSDocPublicTag. */
  static readonly isJSDocPublicTag: (node: compiler.Node | undefined) => node is compiler.JSDocPublicTag = createKindGuard(SyntaxKind.JSDocPublicTag);
  /** Gets if the node is a JSDocReadonlyTag. */
  static readonly isJSDocReadonlyTag: (node: compiler.Node | undefined) => node is compiler.JSDocReadonlyTag = createKindGuard(SyntaxKind.JSDocReadonlyTag);
  /** Gets if the node is a JSDocReturnTag. */
  static readonly isJSDocReturnTag: (node: compiler.Node | undefined) => node is compiler.JSDocReturnTag = createKindGuard(SyntaxKind.JSDocReturnTag);
  /** Gets if the node is a JSDocSatisfiesTag. */
  static readonly isJSDocSatisfiesTag: (node: compiler.Node | undefined) => node is compiler.JSDocSatisfiesTag = createKindGuard(SyntaxKind.JSDocSatisfiesTag);
  /** Gets if the node is a JSDocSeeTag. */
  static readonly isJSDocSeeTag: (node: compiler.Node | undefined) => node is compiler.JSDocSeeTag = createKindGuard(SyntaxKind.JSDocSeeTag);
  /** Gets if the node is a JSDocSignature. */
  static readonly isJSDocSignature: (node: compiler.Node | undefined) => node is compiler.JSDocSignature = createKindGuard(SyntaxKind.JSDocSignature);

  /** Gets if the node is a JSDocTag. */
  static isJSDocTag(node: compiler.Node | undefined): node is compiler.JSDocTag {
    switch (node?.getKind()) {
      case SyntaxKind.JSDocAugmentsTag:
      case SyntaxKind.JSDocCallbackTag:
      case SyntaxKind.JSDocDeprecatedTag:
      case SyntaxKind.JSDocImplementsTag:
      case SyntaxKind.JSDocImportTag:
      case SyntaxKind.JSDocOverloadTag:
      case SyntaxKind.JSDocOverrideTag:
      case SyntaxKind.JSDocParameterTag:
      case SyntaxKind.JSDocPrivateTag:
      case SyntaxKind.JSDocPropertyTag:
      case SyntaxKind.JSDocProtectedTag:
      case SyntaxKind.JSDocPublicTag:
      case SyntaxKind.JSDocReadonlyTag:
      case SyntaxKind.JSDocReturnTag:
      case SyntaxKind.JSDocSatisfiesTag:
      case SyntaxKind.JSDocSeeTag:
      case SyntaxKind.JSDocTemplateTag:
      case SyntaxKind.JSDocThisTag:
      case SyntaxKind.JSDocThrowsTag:
      case SyntaxKind.JSDocTypedefTag:
      case SyntaxKind.JSDocTypeTag:
      case SyntaxKind.JSDocUnknownTag:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a JSDocTemplateTag. */
  static readonly isJSDocTemplateTag: (node: compiler.Node | undefined) => node is compiler.JSDocTemplateTag = createKindGuard(SyntaxKind.JSDocTemplateTag);
  /** Gets if the node is a JSDocText. */
  static readonly isJSDocText: (node: compiler.Node | undefined) => node is compiler.JSDocText = createKindGuard(SyntaxKind.JSDocText);
  /** Gets if the node is a JSDocThisTag. */
  static readonly isJSDocThisTag: (node: compiler.Node | undefined) => node is compiler.JSDocThisTag = createKindGuard(SyntaxKind.JSDocThisTag);
  /** Gets if the node is a JSDocThrowsTag. */
  static readonly isJSDocThrowsTag: (node: compiler.Node | undefined) => node is compiler.JSDocThrowsTag = createKindGuard(SyntaxKind.JSDocThrowsTag);

  /** Gets if the node is a JSDocType. */
  static isJSDocType(node: compiler.Node | undefined): node is compiler.JSDocType {
    switch (node?.getKind()) {
      case SyntaxKind.JSDocAllType:
      case SyntaxKind.JSDocNonNullableType:
      case SyntaxKind.JSDocNullableType:
      case SyntaxKind.JSDocOptionalType:
      case SyntaxKind.JSDocSignature:
      case SyntaxKind.JSDocTypeLiteral:
      case SyntaxKind.JSDocVariadicType:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a JSDocTypedefTag. */
  static readonly isJSDocTypedefTag: (node: compiler.Node | undefined) => node is compiler.JSDocTypedefTag = createKindGuard(SyntaxKind.JSDocTypedefTag);
  /** Gets if the node is a JSDocTypeExpression. */
  static readonly isJSDocTypeExpression: (node: compiler.Node | undefined) => node is compiler.JSDocTypeExpression = createKindGuard(SyntaxKind.JSDocTypeExpression);

  /** Gets if the node is a JSDocTypeExpressionableTag. */
  static isJSDocTypeExpressionableTag<T extends compiler.Node>(node: T | undefined): node is compiler.JSDocTypeExpressionableTag & compiler.JSDocTypeExpressionableTagExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.JSDocReturnTag:
      case SyntaxKind.JSDocSatisfiesTag:
      case SyntaxKind.JSDocThisTag:
      case SyntaxKind.JSDocThrowsTag:
      case SyntaxKind.JSDocTypeTag:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a JSDocTypeLiteral. */
  static readonly isJSDocTypeLiteral: (node: compiler.Node | undefined) => node is compiler.JSDocTypeLiteral = createKindGuard(SyntaxKind.JSDocTypeLiteral);

  /** Gets if the node is a JSDocTypeParameteredTag. */
  static isJSDocTypeParameteredTag<T extends compiler.Node>(node: T | undefined): node is compiler.JSDocTypeParameteredTag & compiler.JSDocTypeParameteredTagExtensionType & T {
    return node?.getKind() === SyntaxKind.JSDocTemplateTag;
  }

  /** Gets if the node is a JSDocTypeTag. */
  static readonly isJSDocTypeTag: (node: compiler.Node | undefined) => node is compiler.JSDocTypeTag = createKindGuard(SyntaxKind.JSDocTypeTag);

  /** Gets if the node is a JSDocUnknownTag. */
  static isJSDocUnknownTag(node: compiler.Node | undefined): node is compiler.JSDocUnknownTag {
    return node?.getKind() === SyntaxKind.JSDocUnknownTag;
  }

  /** Gets if the node is a JSDocVariadicType. */
  static readonly isJSDocVariadicType: (node: compiler.Node | undefined) => node is compiler.JSDocVariadicType = createKindGuard(SyntaxKind.JSDocVariadicType);
  /** Gets if the node is a JsxAttribute. */
  static readonly isJsxAttribute: (node: compiler.Node | undefined) => node is compiler.JsxAttribute = createKindGuard(SyntaxKind.JsxAttribute);

  /** Gets if the node is a JsxAttributedNode. */
  static isJsxAttributed<T extends compiler.Node>(node: T | undefined): node is compiler.JsxAttributedNode & compiler.JsxAttributedNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.JsxOpeningElement:
      case SyntaxKind.JsxSelfClosingElement:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a JsxAttributes. */
  static readonly isJsxAttributes: (node: compiler.Node | undefined) => node is compiler.Node<ts.JsxAttributes> = createKindGuard(SyntaxKind.JsxAttributes);
  /** Gets if the node is a JsxClosingElement. */
  static readonly isJsxClosingElement: (node: compiler.Node | undefined) => node is compiler.JsxClosingElement = createKindGuard(SyntaxKind.JsxClosingElement);
  /** Gets if the node is a JsxClosingFragment. */
  static readonly isJsxClosingFragment: (node: compiler.Node | undefined) => node is compiler.JsxClosingFragment = createKindGuard(SyntaxKind.JsxClosingFragment);
  /** Gets if the node is a JsxElement. */
  static readonly isJsxElement: (node: compiler.Node | undefined) => node is compiler.JsxElement = createKindGuard(SyntaxKind.JsxElement);
  /** Gets if the node is a JsxExpression. */
  static readonly isJsxExpression: (node: compiler.Node | undefined) => node is compiler.JsxExpression = createKindGuard(SyntaxKind.JsxExpression);
  /** Gets if the node is a JsxFragment. */
  static readonly isJsxFragment: (node: compiler.Node | undefined) => node is compiler.JsxFragment = createKindGuard(SyntaxKind.JsxFragment);
  /** Gets if the node is a JsxNamespacedName. */
  static readonly isJsxNamespacedName: (node: compiler.Node | undefined) => node is compiler.JsxNamespacedName = createKindGuard(SyntaxKind.JsxNamespacedName);
  /** Gets if the node is a JsxOpeningElement. */
  static readonly isJsxOpeningElement: (node: compiler.Node | undefined) => node is compiler.JsxOpeningElement = createKindGuard(SyntaxKind.JsxOpeningElement);
  /** Gets if the node is a JsxOpeningFragment. */
  static readonly isJsxOpeningFragment: (node: compiler.Node | undefined) => node is compiler.JsxOpeningFragment = createKindGuard(SyntaxKind.JsxOpeningFragment);
  /** Gets if the node is a JsxSelfClosingElement. */
  static readonly isJsxSelfClosingElement: (node: compiler.Node | undefined) => node is compiler.JsxSelfClosingElement = createKindGuard(SyntaxKind.JsxSelfClosingElement);
  /** Gets if the node is a JsxSpreadAttribute. */
  static readonly isJsxSpreadAttribute: (node: compiler.Node | undefined) => node is compiler.JsxSpreadAttribute = createKindGuard(SyntaxKind.JsxSpreadAttribute);

  /** Gets if the node is a JsxTagNamedNode. */
  static isJsxTagNamed<T extends compiler.Node>(node: T | undefined): node is compiler.JsxTagNamedNode & compiler.JsxTagNamedNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.JsxClosingElement:
      case SyntaxKind.JsxOpeningElement:
      case SyntaxKind.JsxSelfClosingElement:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a JsxText. */
  static readonly isJsxText: (node: compiler.Node | undefined) => node is compiler.JsxText = createKindGuard(SyntaxKind.JsxText);
  /** Gets if the node is a LabeledStatement. */
  static readonly isLabeledStatement: (node: compiler.Node | undefined) => node is compiler.LabeledStatement = createKindGuard(SyntaxKind.LabeledStatement);

  /** Gets if the node is a LeftHandSideExpression. */
  static isLeftHandSideExpression(node: compiler.Node | undefined): node is compiler.LeftHandSideExpression {
    switch (node?.getKind()) {
      case SyntaxKind.ArrayLiteralExpression:
      case SyntaxKind.BigIntLiteral:
      case SyntaxKind.CallExpression:
      case SyntaxKind.ClassExpression:
      case SyntaxKind.ElementAccessExpression:
      case SyntaxKind.ExpressionWithTypeArguments:
      case SyntaxKind.FalseKeyword:
      case SyntaxKind.FunctionExpression:
      case SyntaxKind.Identifier:
      case SyntaxKind.ImportKeyword:
      case SyntaxKind.JsxElement:
      case SyntaxKind.JsxFragment:
      case SyntaxKind.JsxSelfClosingElement:
      case SyntaxKind.MetaProperty:
      case SyntaxKind.NewExpression:
      case SyntaxKind.NonNullExpression:
      case SyntaxKind.NoSubstitutionTemplateLiteral:
      case SyntaxKind.NullKeyword:
      case SyntaxKind.NumericLiteral:
      case SyntaxKind.ObjectLiteralExpression:
      case SyntaxKind.PropertyAccessExpression:
      case SyntaxKind.RegularExpressionLiteral:
      case SyntaxKind.StringLiteral:
      case SyntaxKind.SuperKeyword:
      case SyntaxKind.TaggedTemplateExpression:
      case SyntaxKind.TemplateExpression:
      case SyntaxKind.ThisKeyword:
      case SyntaxKind.TrueKeyword:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a LeftHandSideExpressionedNode. */
  static isLeftHandSideExpressioned<T extends compiler.Node>(node: T | undefined): node is compiler.LeftHandSideExpressionedNode & compiler.LeftHandSideExpressionedNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.CallExpression:
      case SyntaxKind.Decorator:
      case SyntaxKind.ElementAccessExpression:
      case SyntaxKind.ExpressionWithTypeArguments:
      case SyntaxKind.NewExpression:
      case SyntaxKind.PropertyAccessExpression:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a LiteralExpression. */
  static isLiteralExpression(node: compiler.Node | undefined): node is compiler.LiteralExpression {
    switch (node?.getKind()) {
      case SyntaxKind.BigIntLiteral:
      case SyntaxKind.NoSubstitutionTemplateLiteral:
      case SyntaxKind.NumericLiteral:
      case SyntaxKind.RegularExpressionLiteral:
      case SyntaxKind.StringLiteral:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a LiteralLikeNode. */
  static isLiteralLike<T extends compiler.Node>(node: T | undefined): node is compiler.LiteralLikeNode & compiler.LiteralLikeNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.BigIntLiteral:
      case SyntaxKind.JsxText:
      case SyntaxKind.NoSubstitutionTemplateLiteral:
      case SyntaxKind.NumericLiteral:
      case SyntaxKind.RegularExpressionLiteral:
      case SyntaxKind.StringLiteral:
      case SyntaxKind.TemplateHead:
      case SyntaxKind.TemplateMiddle:
      case SyntaxKind.TemplateTail:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a LiteralTypeNode. */
  static isLiteralTypeNode(node: compiler.Node | undefined): node is compiler.LiteralTypeNode {
    return node?.getKind() === SyntaxKind.LiteralType;
  }

  /** Gets if the node is a MappedTypeNode. */
  static isMappedTypeNode(node: compiler.Node | undefined): node is compiler.MappedTypeNode {
    return node?.getKind() === SyntaxKind.MappedType;
  }

  /** Gets if the node is a MemberExpression. */
  static isMemberExpression(node: compiler.Node | undefined): node is compiler.MemberExpression {
    switch (node?.getKind()) {
      case SyntaxKind.ArrayLiteralExpression:
      case SyntaxKind.BigIntLiteral:
      case SyntaxKind.ClassExpression:
      case SyntaxKind.ElementAccessExpression:
      case SyntaxKind.ExpressionWithTypeArguments:
      case SyntaxKind.FalseKeyword:
      case SyntaxKind.FunctionExpression:
      case SyntaxKind.Identifier:
      case SyntaxKind.ImportKeyword:
      case SyntaxKind.JsxElement:
      case SyntaxKind.JsxFragment:
      case SyntaxKind.JsxSelfClosingElement:
      case SyntaxKind.MetaProperty:
      case SyntaxKind.NewExpression:
      case SyntaxKind.NoSubstitutionTemplateLiteral:
      case SyntaxKind.NullKeyword:
      case SyntaxKind.NumericLiteral:
      case SyntaxKind.ObjectLiteralExpression:
      case SyntaxKind.PropertyAccessExpression:
      case SyntaxKind.RegularExpressionLiteral:
      case SyntaxKind.StringLiteral:
      case SyntaxKind.SuperKeyword:
      case SyntaxKind.TaggedTemplateExpression:
      case SyntaxKind.TemplateExpression:
      case SyntaxKind.ThisKeyword:
      case SyntaxKind.TrueKeyword:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a MemberNamedNode. */
  static isMemberNamed<T extends compiler.Node>(node: T | undefined): node is compiler.MemberNamedNode & compiler.MemberNamedNodeExtensionType & T {
    return node?.getKind() === SyntaxKind.PropertyAccessExpression;
  }

  /** Gets if the node is a MetaProperty. */
  static readonly isMetaProperty: (node: compiler.Node | undefined) => node is compiler.MetaProperty = createKindGuard(SyntaxKind.MetaProperty);
  /** Gets if the node is a MethodDeclaration. */
  static readonly isMethodDeclaration: (node: compiler.Node | undefined) => node is compiler.MethodDeclaration = createKindGuard(SyntaxKind.MethodDeclaration);
  /** Gets if the node is a MethodSignature. */
  static readonly isMethodSignature: (node: compiler.Node | undefined) => node is compiler.MethodSignature = createKindGuard(SyntaxKind.MethodSignature);
  /** Gets if the node is a MissingDeclaration. */
  static readonly isMissingDeclaration: (node: compiler.Node | undefined) => node is compiler.Node<ts.MissingDeclaration> = createKindGuard(SyntaxKind.MissingDeclaration);

  /** Gets if the node is a ModifierableNode. */
  static isModifierable<T extends compiler.Node>(node: T | undefined): node is compiler.ModifierableNode & compiler.ModifierableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.ArrowFunction:
      case SyntaxKind.ClassDeclaration:
      case SyntaxKind.ClassExpression:
      case SyntaxKind.Constructor:
      case SyntaxKind.ConstructorType:
      case SyntaxKind.EnumDeclaration:
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.FunctionExpression:
      case SyntaxKind.GetAccessor:
      case SyntaxKind.ImportEqualsDeclaration:
      case SyntaxKind.IndexSignature:
      case SyntaxKind.InterfaceDeclaration:
      case SyntaxKind.MethodDeclaration:
      case SyntaxKind.ModuleDeclaration:
      case SyntaxKind.Parameter:
      case SyntaxKind.PropertyDeclaration:
      case SyntaxKind.PropertySignature:
      case SyntaxKind.SetAccessor:
      case SyntaxKind.TypeAliasDeclaration:
      case SyntaxKind.TypeParameter:
      case SyntaxKind.VariableDeclarationList:
      case SyntaxKind.VariableStatement:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a ModuleBlock. */
  static readonly isModuleBlock: (node: compiler.Node | undefined) => node is compiler.ModuleBlock = createKindGuard(SyntaxKind.ModuleBlock);

  /** Gets if the node is a ModuleChildableNode. */
  static isModuleChildable<T extends compiler.Node>(node: T | undefined): node is compiler.ModuleChildableNode & compiler.ModuleChildableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.ClassDeclaration:
      case SyntaxKind.EnumDeclaration:
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.InterfaceDeclaration:
      case SyntaxKind.ModuleDeclaration:
      case SyntaxKind.VariableStatement:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a ModuleDeclaration. */
  static readonly isModuleDeclaration: (node: compiler.Node | undefined) => node is compiler.ModuleDeclaration = createKindGuard(SyntaxKind.ModuleDeclaration);

  /** Gets if the node is a ModuledNode. */
  static isModuled<T extends compiler.Node>(node: T | undefined): node is compiler.ModuledNode & compiler.ModuledNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.ModuleDeclaration:
      case SyntaxKind.SourceFile:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a ModuleNamedNode. */
  static isModuleNamed<T extends compiler.Node>(node: T | undefined): node is compiler.ModuleNamedNode & compiler.ModuleNamedNodeExtensionType & T {
    return node?.getKind() === SyntaxKind.ModuleDeclaration;
  }

  /** Gets if the node is a NameableNode. */
  static isNameable<T extends compiler.Node>(node: T | undefined): node is compiler.NameableNode & compiler.NameableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.ClassDeclaration:
      case SyntaxKind.ClassExpression:
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.FunctionExpression:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a NamedExports. */
  static readonly isNamedExports: (node: compiler.Node | undefined) => node is compiler.NamedExports = createKindGuard(SyntaxKind.NamedExports);
  /** Gets if the node is a NamedImports. */
  static readonly isNamedImports: (node: compiler.Node | undefined) => node is compiler.NamedImports = createKindGuard(SyntaxKind.NamedImports);

  /** Gets if the node is a NamedNode. */
  static isNamed<T extends compiler.Node>(node: T | undefined): node is compiler.NamedNode & compiler.NamedNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.EnumDeclaration:
      case SyntaxKind.ImportEqualsDeclaration:
      case SyntaxKind.InterfaceDeclaration:
      case SyntaxKind.MetaProperty:
      case SyntaxKind.NamedTupleMember:
      case SyntaxKind.NamespaceExportDeclaration:
      case SyntaxKind.ShorthandPropertyAssignment:
      case SyntaxKind.TypeAliasDeclaration:
      case SyntaxKind.TypeParameter:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a NamedTupleMember. */
  static readonly isNamedTupleMember: (node: compiler.Node | undefined) => node is compiler.NamedTupleMember = createKindGuard(SyntaxKind.NamedTupleMember);
  /** Gets if the node is a NamespaceExport. */
  static readonly isNamespaceExport: (node: compiler.Node | undefined) => node is compiler.NamespaceExport = createKindGuard(SyntaxKind.NamespaceExport);
  /** Gets if the node is a NamespaceExportDeclaration. */
  static readonly isNamespaceExportDeclaration: (node: compiler.Node | undefined) => node is compiler.NamespaceExportDeclaration = createKindGuard(
    SyntaxKind.NamespaceExportDeclaration,
  );
  /** Gets if the node is a NamespaceImport. */
  static readonly isNamespaceImport: (node: compiler.Node | undefined) => node is compiler.NamespaceImport = createKindGuard(SyntaxKind.NamespaceImport);
  /** Gets if the node is a NeverKeyword. */
  static readonly isNeverKeyword: (node: compiler.Node | undefined) => node is compiler.Node<ts.Token<SyntaxKind.NeverKeyword>> = createKindGuard(SyntaxKind.NeverKeyword);
  /** Gets if the node is a NewExpression. */
  static readonly isNewExpression: (node: compiler.Node | undefined) => node is compiler.NewExpression = createKindGuard(SyntaxKind.NewExpression);

  /** Gets if the node is a NodeWithTypeArguments. */
  static isNodeWithTypeArguments(node: compiler.Node | undefined): node is compiler.NodeWithTypeArguments {
    switch (node?.getKind()) {
      case SyntaxKind.ExpressionWithTypeArguments:
      case SyntaxKind.ImportType:
      case SyntaxKind.TypeQuery:
      case SyntaxKind.TypeReference:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a NonNullExpression. */
  static readonly isNonNullExpression: (node: compiler.Node | undefined) => node is compiler.NonNullExpression = createKindGuard(SyntaxKind.NonNullExpression);
  /** Gets if the node is a NoSubstitutionTemplateLiteral. */
  static readonly isNoSubstitutionTemplateLiteral: (node: compiler.Node | undefined) => node is compiler.NoSubstitutionTemplateLiteral = createKindGuard(SyntaxKind.NoSubstitutionTemplateLiteral);
  /** Gets if the node is a NotEmittedStatement. */
  static readonly isNotEmittedStatement: (node: compiler.Node | undefined) => node is compiler.NotEmittedStatement = createKindGuard(SyntaxKind.NotEmittedStatement);
  /** Gets if the node is a NotEmittedTypeElement. */
  static readonly isNotEmittedTypeElement: (node: compiler.Node | undefined) => node is compiler.TypeElement<ts.NotEmittedTypeElement> = createKindGuard(SyntaxKind.NotEmittedTypeElement);

  /** Gets if the node is a NullLiteral. */
  static isNullLiteral(node: compiler.Node | undefined): node is compiler.NullLiteral {
    return node?.getKind() === SyntaxKind.NullKeyword;
  }

  /** Gets if the node is a NumberKeyword. */
  static readonly isNumberKeyword: (node: compiler.Node | undefined) => node is compiler.Expression = createKindGuard(SyntaxKind.NumberKeyword);
  /** Gets if the node is a NumericLiteral. */
  static readonly isNumericLiteral: (node: compiler.Node | undefined) => node is compiler.NumericLiteral = createKindGuard(SyntaxKind.NumericLiteral);
  /** Gets if the node is a ObjectBindingPattern. */
  static readonly isObjectBindingPattern: (node: compiler.Node | undefined) => node is compiler.ObjectBindingPattern = createKindGuard(SyntaxKind.ObjectBindingPattern);
  /** Gets if the node is a ObjectKeyword. */
  static readonly isObjectKeyword: (node: compiler.Node | undefined) => node is compiler.Expression = createKindGuard(SyntaxKind.ObjectKeyword);
  /** Gets if the node is a ObjectLiteralExpression. */
  static readonly isObjectLiteralExpression: (node: compiler.Node | undefined) => node is compiler.ObjectLiteralExpression = createKindGuard(SyntaxKind.ObjectLiteralExpression);
  /** Gets if the node is a OmittedExpression. */
  static readonly isOmittedExpression: (node: compiler.Node | undefined) => node is compiler.OmittedExpression = createKindGuard(SyntaxKind.OmittedExpression);

  /** Gets if the node is a OptionalTypeNode. */
  static isOptionalTypeNode(node: compiler.Node | undefined): node is compiler.OptionalTypeNode {
    return node?.getKind() === SyntaxKind.OptionalType;
  }

  /** Gets if the node is a OverloadableNode. */
  static isOverloadable<T extends compiler.Node>(node: T | undefined): node is compiler.OverloadableNode & compiler.OverloadableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.Constructor:
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.MethodDeclaration:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a OverrideableNode. */
  static isOverrideable<T extends compiler.Node>(node: T | undefined): node is compiler.OverrideableNode & compiler.OverrideableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.GetAccessor:
      case SyntaxKind.MethodDeclaration:
      case SyntaxKind.Parameter:
      case SyntaxKind.PropertyDeclaration:
      case SyntaxKind.SetAccessor:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a ParameterDeclaration. */
  static isParameterDeclaration(node: compiler.Node | undefined): node is compiler.ParameterDeclaration {
    return node?.getKind() === SyntaxKind.Parameter;
  }

  /** Gets if the node is a ParameteredNode. */
  static isParametered<T extends compiler.Node>(node: T | undefined): node is compiler.ParameteredNode & compiler.ParameteredNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.ArrowFunction:
      case SyntaxKind.CallSignature:
      case SyntaxKind.Constructor:
      case SyntaxKind.ConstructorType:
      case SyntaxKind.ConstructSignature:
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.FunctionExpression:
      case SyntaxKind.FunctionType:
      case SyntaxKind.GetAccessor:
      case SyntaxKind.MethodDeclaration:
      case SyntaxKind.MethodSignature:
      case SyntaxKind.SetAccessor:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a ParenthesizedExpression. */
  static readonly isParenthesizedExpression: (node: compiler.Node | undefined) => node is compiler.ParenthesizedExpression = createKindGuard(SyntaxKind.ParenthesizedExpression);

  /** Gets if the node is a ParenthesizedTypeNode. */
  static isParenthesizedTypeNode(node: compiler.Node | undefined): node is compiler.ParenthesizedTypeNode {
    return node?.getKind() === SyntaxKind.ParenthesizedType;
  }

  /** Gets if the node is a PartiallyEmittedExpression. */
  static readonly isPartiallyEmittedExpression: (node: compiler.Node | undefined) => node is compiler.PartiallyEmittedExpression = createKindGuard(SyntaxKind.PartiallyEmittedExpression);
  /** Gets if the node is a PostfixUnaryExpression. */
  static readonly isPostfixUnaryExpression: (node: compiler.Node | undefined) => node is compiler.PostfixUnaryExpression = createKindGuard(SyntaxKind.PostfixUnaryExpression);
  /** Gets if the node is a PrefixUnaryExpression. */
  static readonly isPrefixUnaryExpression: (node: compiler.Node | undefined) => node is compiler.PrefixUnaryExpression = createKindGuard(SyntaxKind.PrefixUnaryExpression);

  /** Gets if the node is a PrimaryExpression. */
  static isPrimaryExpression(node: compiler.Node | undefined): node is compiler.PrimaryExpression {
    switch (node?.getKind()) {
      case SyntaxKind.ArrayLiteralExpression:
      case SyntaxKind.BigIntLiteral:
      case SyntaxKind.ClassExpression:
      case SyntaxKind.FalseKeyword:
      case SyntaxKind.FunctionExpression:
      case SyntaxKind.Identifier:
      case SyntaxKind.ImportKeyword:
      case SyntaxKind.JsxElement:
      case SyntaxKind.JsxFragment:
      case SyntaxKind.JsxSelfClosingElement:
      case SyntaxKind.MetaProperty:
      case SyntaxKind.NewExpression:
      case SyntaxKind.NoSubstitutionTemplateLiteral:
      case SyntaxKind.NullKeyword:
      case SyntaxKind.NumericLiteral:
      case SyntaxKind.ObjectLiteralExpression:
      case SyntaxKind.RegularExpressionLiteral:
      case SyntaxKind.StringLiteral:
      case SyntaxKind.SuperKeyword:
      case SyntaxKind.TemplateExpression:
      case SyntaxKind.ThisKeyword:
      case SyntaxKind.TrueKeyword:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a PrivateIdentifier. */
  static readonly isPrivateIdentifier: (node: compiler.Node | undefined) => node is compiler.PrivateIdentifier = createKindGuard(SyntaxKind.PrivateIdentifier);
  /** Gets if the node is a PropertyAccessExpression. */
  static readonly isPropertyAccessExpression: (node: compiler.Node | undefined) => node is compiler.PropertyAccessExpression = createKindGuard(SyntaxKind.PropertyAccessExpression);
  /** Gets if the node is a PropertyAssignment. */
  static readonly isPropertyAssignment: (node: compiler.Node | undefined) => node is compiler.PropertyAssignment = createKindGuard(SyntaxKind.PropertyAssignment);
  /** Gets if the node is a PropertyDeclaration. */
  static readonly isPropertyDeclaration: (node: compiler.Node | undefined) => node is compiler.PropertyDeclaration = createKindGuard(SyntaxKind.PropertyDeclaration);

  /** Gets if the node is a PropertyNamedNode. */
  static isPropertyNamed<T extends compiler.Node>(node: T | undefined): node is compiler.PropertyNamedNode & compiler.PropertyNamedNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.EnumMember:
      case SyntaxKind.GetAccessor:
      case SyntaxKind.MethodDeclaration:
      case SyntaxKind.MethodSignature:
      case SyntaxKind.PropertyAssignment:
      case SyntaxKind.PropertyDeclaration:
      case SyntaxKind.PropertySignature:
      case SyntaxKind.SetAccessor:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a PropertySignature. */
  static readonly isPropertySignature: (node: compiler.Node | undefined) => node is compiler.PropertySignature = createKindGuard(SyntaxKind.PropertySignature);
  /** Gets if the node is a QualifiedName. */
  static readonly isQualifiedName: (node: compiler.Node | undefined) => node is compiler.QualifiedName = createKindGuard(SyntaxKind.QualifiedName);

  /** Gets if the node is a QuestionDotTokenableNode. */
  static isQuestionDotTokenable<T extends compiler.Node>(node: T | undefined): node is compiler.QuestionDotTokenableNode & compiler.QuestionDotTokenableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.CallExpression:
      case SyntaxKind.ElementAccessExpression:
      case SyntaxKind.PropertyAccessExpression:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a QuestionTokenableNode. */
  static isQuestionTokenable<T extends compiler.Node>(node: T | undefined): node is compiler.QuestionTokenableNode & compiler.QuestionTokenableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.MethodDeclaration:
      case SyntaxKind.MethodSignature:
      case SyntaxKind.NamedTupleMember:
      case SyntaxKind.Parameter:
      case SyntaxKind.PropertyAssignment:
      case SyntaxKind.PropertyDeclaration:
      case SyntaxKind.PropertySignature:
      case SyntaxKind.ShorthandPropertyAssignment:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a ReadonlyableNode. */
  static isReadonlyable<T extends compiler.Node>(node: T | undefined): node is compiler.ReadonlyableNode & compiler.ReadonlyableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.IndexSignature:
      case SyntaxKind.Parameter:
      case SyntaxKind.PropertyDeclaration:
      case SyntaxKind.PropertySignature:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a ReferenceFindableNode. */
  static isReferenceFindable<T extends compiler.Node>(node: T | undefined): node is compiler.ReferenceFindableNode & compiler.ReferenceFindableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.BindingElement:
      case SyntaxKind.ClassDeclaration:
      case SyntaxKind.ClassExpression:
      case SyntaxKind.Constructor:
      case SyntaxKind.EnumDeclaration:
      case SyntaxKind.EnumMember:
      case SyntaxKind.ExportAssignment:
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.FunctionExpression:
      case SyntaxKind.GetAccessor:
      case SyntaxKind.Identifier:
      case SyntaxKind.ImportAttribute:
      case SyntaxKind.ImportEqualsDeclaration:
      case SyntaxKind.InterfaceDeclaration:
      case SyntaxKind.MetaProperty:
      case SyntaxKind.MethodDeclaration:
      case SyntaxKind.MethodSignature:
      case SyntaxKind.ModuleDeclaration:
      case SyntaxKind.NamedTupleMember:
      case SyntaxKind.NamespaceExportDeclaration:
      case SyntaxKind.Parameter:
      case SyntaxKind.PrivateIdentifier:
      case SyntaxKind.PropertyAccessExpression:
      case SyntaxKind.PropertyAssignment:
      case SyntaxKind.PropertyDeclaration:
      case SyntaxKind.PropertySignature:
      case SyntaxKind.SetAccessor:
      case SyntaxKind.ShorthandPropertyAssignment:
      case SyntaxKind.TypeAliasDeclaration:
      case SyntaxKind.TypeParameter:
      case SyntaxKind.VariableDeclaration:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a RegularExpressionLiteral. */
  static readonly isRegularExpressionLiteral: (node: compiler.Node | undefined) => node is compiler.RegularExpressionLiteral = createKindGuard(SyntaxKind.RegularExpressionLiteral);

  /** Gets if the node is a RenameableNode. */
  static isRenameable<T extends compiler.Node>(node: T | undefined): node is compiler.RenameableNode & compiler.RenameableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.BindingElement:
      case SyntaxKind.ClassDeclaration:
      case SyntaxKind.ClassExpression:
      case SyntaxKind.EnumDeclaration:
      case SyntaxKind.EnumMember:
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.FunctionExpression:
      case SyntaxKind.GetAccessor:
      case SyntaxKind.Identifier:
      case SyntaxKind.ImportAttribute:
      case SyntaxKind.ImportEqualsDeclaration:
      case SyntaxKind.InterfaceDeclaration:
      case SyntaxKind.MetaProperty:
      case SyntaxKind.MethodDeclaration:
      case SyntaxKind.MethodSignature:
      case SyntaxKind.ModuleDeclaration:
      case SyntaxKind.NamedTupleMember:
      case SyntaxKind.NamespaceExport:
      case SyntaxKind.NamespaceExportDeclaration:
      case SyntaxKind.NamespaceImport:
      case SyntaxKind.Parameter:
      case SyntaxKind.PrivateIdentifier:
      case SyntaxKind.PropertyAccessExpression:
      case SyntaxKind.PropertyAssignment:
      case SyntaxKind.PropertyDeclaration:
      case SyntaxKind.PropertySignature:
      case SyntaxKind.SetAccessor:
      case SyntaxKind.ShorthandPropertyAssignment:
      case SyntaxKind.TypeAliasDeclaration:
      case SyntaxKind.TypeParameter:
      case SyntaxKind.VariableDeclaration:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a RestTypeNode. */
  static isRestTypeNode(node: compiler.Node | undefined): node is compiler.RestTypeNode {
    return node?.getKind() === SyntaxKind.RestType;
  }

  /** Gets if the node is a ReturnStatement. */
  static readonly isReturnStatement: (node: compiler.Node | undefined) => node is compiler.ReturnStatement = createKindGuard(SyntaxKind.ReturnStatement);

  /** Gets if the node is a ReturnTypedNode. */
  static isReturnTyped<T extends compiler.Node>(node: T | undefined): node is compiler.ReturnTypedNode & compiler.ReturnTypedNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.ArrowFunction:
      case SyntaxKind.CallSignature:
      case SyntaxKind.Constructor:
      case SyntaxKind.ConstructorType:
      case SyntaxKind.ConstructSignature:
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.FunctionExpression:
      case SyntaxKind.FunctionType:
      case SyntaxKind.GetAccessor:
      case SyntaxKind.IndexSignature:
      case SyntaxKind.MethodDeclaration:
      case SyntaxKind.MethodSignature:
      case SyntaxKind.SetAccessor:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a SatisfiesExpression. */
  static readonly isSatisfiesExpression: (node: compiler.Node | undefined) => node is compiler.SatisfiesExpression = createKindGuard(SyntaxKind.SatisfiesExpression);

  /** Gets if the node is a ScopeableNode. */
  static isScopeable<T extends compiler.Node>(node: T | undefined): node is compiler.ScopeableNode & compiler.ScopeableNodeExtensionType & T {
    return node?.getKind() === SyntaxKind.Parameter;
  }

  /** Gets if the node is a ScopedNode. */
  static isScoped<T extends compiler.Node>(node: T | undefined): node is compiler.ScopedNode & compiler.ScopedNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.Constructor:
      case SyntaxKind.GetAccessor:
      case SyntaxKind.MethodDeclaration:
      case SyntaxKind.PropertyDeclaration:
      case SyntaxKind.SetAccessor:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a SemicolonClassElement. */
  static readonly isSemicolonClassElement: (node: compiler.Node | undefined) => node is compiler.ClassElement<ts.SemicolonClassElement> = createKindGuard(SyntaxKind.SemicolonClassElement);
  /** Gets if the node is a SemicolonToken. */
  static readonly isSemicolonToken: (node: compiler.Node | undefined) => node is compiler.Node<ts.Token<SyntaxKind.SemicolonToken>> = createKindGuard(SyntaxKind.SemicolonToken);

  /** Gets if the node is a SetAccessorDeclaration. */
  static isSetAccessorDeclaration(node: compiler.Node | undefined): node is compiler.SetAccessorDeclaration {
    return node?.getKind() === SyntaxKind.SetAccessor;
  }

  /** Gets if the node is a ShorthandPropertyAssignment. */
  static readonly isShorthandPropertyAssignment: (node: compiler.Node | undefined) => node is compiler.ShorthandPropertyAssignment = createKindGuard(SyntaxKind.ShorthandPropertyAssignment);

  /** Gets if the node is a SignaturedDeclaration. */
  static isSignaturedDeclaration<T extends compiler.Node>(node: T | undefined): node is compiler.SignaturedDeclaration & compiler.SignaturedDeclarationExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.ArrowFunction:
      case SyntaxKind.CallSignature:
      case SyntaxKind.Constructor:
      case SyntaxKind.ConstructorType:
      case SyntaxKind.ConstructSignature:
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.FunctionExpression:
      case SyntaxKind.FunctionType:
      case SyntaxKind.GetAccessor:
      case SyntaxKind.MethodDeclaration:
      case SyntaxKind.MethodSignature:
      case SyntaxKind.SetAccessor:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a SourceFile. */
  static readonly isSourceFile: (node: compiler.Node | undefined) => node is compiler.SourceFile = createKindGuard(SyntaxKind.SourceFile);
  /** Gets if the node is a SpreadAssignment. */
  static readonly isSpreadAssignment: (node: compiler.Node | undefined) => node is compiler.SpreadAssignment = createKindGuard(SyntaxKind.SpreadAssignment);
  /** Gets if the node is a SpreadElement. */
  static readonly isSpreadElement: (node: compiler.Node | undefined) => node is compiler.SpreadElement = createKindGuard(SyntaxKind.SpreadElement);

  /** Gets if the node is a Statement. */
  static isStatement(node: compiler.Node | undefined): node is compiler.Statement {
    switch (node?.getKind()) {
      case SyntaxKind.Block:
      case SyntaxKind.BreakStatement:
      case SyntaxKind.ClassDeclaration:
      case SyntaxKind.ContinueStatement:
      case SyntaxKind.DebuggerStatement:
      case SyntaxKind.DoStatement:
      case SyntaxKind.EmptyStatement:
      case SyntaxKind.EnumDeclaration:
      case SyntaxKind.ExportAssignment:
      case SyntaxKind.ExportDeclaration:
      case SyntaxKind.ExpressionStatement:
      case SyntaxKind.ForInStatement:
      case SyntaxKind.ForOfStatement:
      case SyntaxKind.ForStatement:
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.IfStatement:
      case SyntaxKind.ImportDeclaration:
      case SyntaxKind.ImportEqualsDeclaration:
      case SyntaxKind.InterfaceDeclaration:
      case SyntaxKind.LabeledStatement:
      case SyntaxKind.ModuleBlock:
      case SyntaxKind.ModuleDeclaration:
      case SyntaxKind.NamespaceExportDeclaration:
      case SyntaxKind.NotEmittedStatement:
      case SyntaxKind.ReturnStatement:
      case SyntaxKind.SwitchStatement:
      case SyntaxKind.ThrowStatement:
      case SyntaxKind.TryStatement:
      case SyntaxKind.TypeAliasDeclaration:
      case SyntaxKind.VariableStatement:
      case SyntaxKind.WhileStatement:
      case SyntaxKind.WithStatement:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a StatementedNode. */
  static isStatemented<T extends compiler.Node>(node: T | undefined): node is compiler.StatementedNode & compiler.StatementedNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.ArrowFunction:
      case SyntaxKind.Block:
      case SyntaxKind.CaseClause:
      case SyntaxKind.ClassStaticBlockDeclaration:
      case SyntaxKind.Constructor:
      case SyntaxKind.DefaultClause:
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.FunctionExpression:
      case SyntaxKind.GetAccessor:
      case SyntaxKind.MethodDeclaration:
      case SyntaxKind.ModuleBlock:
      case SyntaxKind.ModuleDeclaration:
      case SyntaxKind.SetAccessor:
      case SyntaxKind.SourceFile:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a StaticableNode. */
  static isStaticable<T extends compiler.Node>(node: T | undefined): node is compiler.StaticableNode & compiler.StaticableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.GetAccessor:
      case SyntaxKind.IndexSignature:
      case SyntaxKind.MethodDeclaration:
      case SyntaxKind.PropertyDeclaration:
      case SyntaxKind.SetAccessor:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a StringKeyword. */
  static readonly isStringKeyword: (node: compiler.Node | undefined) => node is compiler.Expression = createKindGuard(SyntaxKind.StringKeyword);
  /** Gets if the node is a StringLiteral. */
  static readonly isStringLiteral: (node: compiler.Node | undefined) => node is compiler.StringLiteral = createKindGuard(SyntaxKind.StringLiteral);

  /** Gets if the node is a SuperExpression. */
  static isSuperExpression(node: compiler.Node | undefined): node is compiler.SuperExpression {
    return node?.getKind() === SyntaxKind.SuperKeyword;
  }

  /** Gets if the node is a SwitchStatement. */
  static readonly isSwitchStatement: (node: compiler.Node | undefined) => node is compiler.SwitchStatement = createKindGuard(SyntaxKind.SwitchStatement);
  /** Gets if the node is a SymbolKeyword. */
  static readonly isSymbolKeyword: (node: compiler.Node | undefined) => node is compiler.Expression = createKindGuard(SyntaxKind.SymbolKeyword);
  /** Gets if the node is a SyntaxList. */
  static readonly isSyntaxList: (node: compiler.Node | undefined) => node is compiler.SyntaxList = createKindGuard(SyntaxKind.SyntaxList);
  /** Gets if the node is a SyntheticExpression. */
  static readonly isSyntheticExpression: (node: compiler.Node | undefined) => node is compiler.Expression<ts.SyntheticExpression> = createKindGuard(SyntaxKind.SyntheticExpression);
  /** Gets if the node is a TaggedTemplateExpression. */
  static readonly isTaggedTemplateExpression: (node: compiler.Node | undefined) => node is compiler.TaggedTemplateExpression = createKindGuard(SyntaxKind.TaggedTemplateExpression);
  /** Gets if the node is a TemplateExpression. */
  static readonly isTemplateExpression: (node: compiler.Node | undefined) => node is compiler.TemplateExpression = createKindGuard(SyntaxKind.TemplateExpression);
  /** Gets if the node is a TemplateHead. */
  static readonly isTemplateHead: (node: compiler.Node | undefined) => node is compiler.TemplateHead = createKindGuard(SyntaxKind.TemplateHead);

  /** Gets if the node is a TemplateLiteralTypeNode. */
  static isTemplateLiteralTypeNode(node: compiler.Node | undefined): node is compiler.TemplateLiteralTypeNode {
    return node?.getKind() === SyntaxKind.TemplateLiteralType;
  }

  /** Gets if the node is a TemplateLiteralTypeSpan. */
  static readonly isTemplateLiteralTypeSpan: (node: compiler.Node | undefined) => node is compiler.TemplateLiteralTypeSpan = createKindGuard(
    SyntaxKind.TemplateLiteralTypeSpan,
  );
  /** Gets if the node is a TemplateMiddle. */
  static readonly isTemplateMiddle: (node: compiler.Node | undefined) => node is compiler.TemplateMiddle = createKindGuard(SyntaxKind.TemplateMiddle);
  /** Gets if the node is a TemplateSpan. */
  static readonly isTemplateSpan: (node: compiler.Node | undefined) => node is compiler.TemplateSpan = createKindGuard(SyntaxKind.TemplateSpan);
  /** Gets if the node is a TemplateTail. */
  static readonly isTemplateTail: (node: compiler.Node | undefined) => node is compiler.TemplateTail = createKindGuard(SyntaxKind.TemplateTail);

  /** Gets if the node is a TextInsertableNode. */
  static isTextInsertable<T extends compiler.Node>(node: T | undefined): node is compiler.TextInsertableNode & compiler.TextInsertableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.ArrowFunction:
      case SyntaxKind.Block:
      case SyntaxKind.CaseBlock:
      case SyntaxKind.CaseClause:
      case SyntaxKind.ClassDeclaration:
      case SyntaxKind.ClassExpression:
      case SyntaxKind.ClassStaticBlockDeclaration:
      case SyntaxKind.Constructor:
      case SyntaxKind.DefaultClause:
      case SyntaxKind.EnumDeclaration:
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.FunctionExpression:
      case SyntaxKind.GetAccessor:
      case SyntaxKind.InterfaceDeclaration:
      case SyntaxKind.MethodDeclaration:
      case SyntaxKind.ModuleDeclaration:
      case SyntaxKind.SetAccessor:
      case SyntaxKind.SourceFile:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a ThisExpression. */
  static isThisExpression(node: compiler.Node | undefined): node is compiler.ThisExpression {
    return node?.getKind() === SyntaxKind.ThisKeyword;
  }

  /** Gets if the node is a ThisTypeNode. */
  static isThisTypeNode(node: compiler.Node | undefined): node is compiler.ThisTypeNode {
    return node?.getKind() === SyntaxKind.ThisType;
  }

  /** Gets if the node is a ThrowStatement. */
  static readonly isThrowStatement: (node: compiler.Node | undefined) => node is compiler.ThrowStatement = createKindGuard(SyntaxKind.ThrowStatement);

  /** Gets if the node is a TrueLiteral. */
  static isTrueLiteral(node: compiler.Node | undefined): node is compiler.TrueLiteral {
    return node?.getKind() === SyntaxKind.TrueKeyword;
  }

  /** Gets if the node is a TryStatement. */
  static readonly isTryStatement: (node: compiler.Node | undefined) => node is compiler.TryStatement = createKindGuard(SyntaxKind.TryStatement);

  /** Gets if the node is a TupleTypeNode. */
  static isTupleTypeNode(node: compiler.Node | undefined): node is compiler.TupleTypeNode {
    return node?.getKind() === SyntaxKind.TupleType;
  }

  /** Gets if the node is a TypeAliasDeclaration. */
  static readonly isTypeAliasDeclaration: (node: compiler.Node | undefined) => node is compiler.TypeAliasDeclaration = createKindGuard(SyntaxKind.TypeAliasDeclaration);

  /** Gets if the node is a TypeArgumentedNode. */
  static isTypeArgumented<T extends compiler.Node>(node: T | undefined): node is compiler.TypeArgumentedNode & compiler.TypeArgumentedNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.CallExpression:
      case SyntaxKind.ExpressionWithTypeArguments:
      case SyntaxKind.ImportType:
      case SyntaxKind.JsxOpeningElement:
      case SyntaxKind.JsxSelfClosingElement:
      case SyntaxKind.NewExpression:
      case SyntaxKind.TaggedTemplateExpression:
      case SyntaxKind.TypeQuery:
      case SyntaxKind.TypeReference:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a TypeAssertion. */
  static isTypeAssertion(node: compiler.Node | undefined): node is compiler.TypeAssertion {
    return node?.getKind() === SyntaxKind.TypeAssertionExpression;
  }

  /** Gets if the node is a TypedNode. */
  static isTyped<T extends compiler.Node>(node: T | undefined): node is compiler.TypedNode & compiler.TypedNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.AsExpression:
      case SyntaxKind.NamedTupleMember:
      case SyntaxKind.Parameter:
      case SyntaxKind.PropertyDeclaration:
      case SyntaxKind.PropertySignature:
      case SyntaxKind.SatisfiesExpression:
      case SyntaxKind.TypeAliasDeclaration:
      case SyntaxKind.TypeAssertionExpression:
      case SyntaxKind.VariableDeclaration:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a TypeElement. */
  static isTypeElement(node: compiler.Node | undefined): node is compiler.TypeElement {
    switch (node?.getKind()) {
      case SyntaxKind.NotEmittedTypeElement:
      case SyntaxKind.CallSignature:
      case SyntaxKind.ConstructSignature:
      case SyntaxKind.IndexSignature:
      case SyntaxKind.MethodSignature:
      case SyntaxKind.PropertySignature:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a TypeElementMemberedNode. */
  static isTypeElementMembered<T extends compiler.Node>(node: T | undefined): node is compiler.TypeElementMemberedNode & compiler.TypeElementMemberedNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.InterfaceDeclaration:
      case SyntaxKind.TypeLiteral:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a TypeLiteralNode. */
  static isTypeLiteral(node: compiler.Node | undefined): node is compiler.TypeLiteralNode {
    return node?.getKind() === SyntaxKind.TypeLiteral;
  }

  /** Gets if the node is a TypeNode. */
  static isTypeNode(node: compiler.Node | undefined): node is compiler.TypeNode {
    switch (node?.getKind()) {
      case SyntaxKind.ArrayType:
      case SyntaxKind.ConditionalType:
      case SyntaxKind.ConstructorType:
      case SyntaxKind.ExpressionWithTypeArguments:
      case SyntaxKind.FunctionType:
      case SyntaxKind.ImportType:
      case SyntaxKind.IndexedAccessType:
      case SyntaxKind.InferType:
      case SyntaxKind.IntersectionType:
      case SyntaxKind.JSDocAllType:
      case SyntaxKind.JSDocNonNullableType:
      case SyntaxKind.JSDocNullableType:
      case SyntaxKind.JSDocOptionalType:
      case SyntaxKind.JSDocSignature:
      case SyntaxKind.JSDocTypeExpression:
      case SyntaxKind.JSDocTypeLiteral:
      case SyntaxKind.JSDocVariadicType:
      case SyntaxKind.LiteralType:
      case SyntaxKind.MappedType:
      case SyntaxKind.NamedTupleMember:
      case SyntaxKind.OptionalType:
      case SyntaxKind.ParenthesizedType:
      case SyntaxKind.RestType:
      case SyntaxKind.TemplateLiteralType:
      case SyntaxKind.TemplateLiteralTypeSpan:
      case SyntaxKind.ThisType:
      case SyntaxKind.TupleType:
      case SyntaxKind.TypeLiteral:
      case SyntaxKind.TypeOperator:
      case SyntaxKind.TypePredicate:
      case SyntaxKind.TypeQuery:
      case SyntaxKind.TypeReference:
      case SyntaxKind.UnionType:
        return true;
      default:
        return node != null && ts.isTypeNode(node.compilerNode) && node.compilerNode.parent?.kind !== SyntaxKind.VoidExpression;
    }
  }

  /** Gets if the node is a TypeOfExpression. */
  static readonly isTypeOfExpression: (node: compiler.Node | undefined) => node is compiler.TypeOfExpression = createKindGuard(SyntaxKind.TypeOfExpression);

  /** Gets if the node is a TypeOperatorTypeNode. */
  static isTypeOperatorTypeNode(node: compiler.Node | undefined): node is compiler.TypeOperatorTypeNode {
    return node?.getKind() === SyntaxKind.TypeOperator;
  }

  /** Gets if the node is a TypeParameterDeclaration. */
  static isTypeParameterDeclaration(node: compiler.Node | undefined): node is compiler.TypeParameterDeclaration {
    return node?.getKind() === SyntaxKind.TypeParameter;
  }

  /** Gets if the node is a TypeParameteredNode. */
  static isTypeParametered<T extends compiler.Node>(node: T | undefined): node is compiler.TypeParameteredNode & compiler.TypeParameteredNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.ArrowFunction:
      case SyntaxKind.CallSignature:
      case SyntaxKind.ClassDeclaration:
      case SyntaxKind.ClassExpression:
      case SyntaxKind.Constructor:
      case SyntaxKind.ConstructorType:
      case SyntaxKind.ConstructSignature:
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.FunctionExpression:
      case SyntaxKind.FunctionType:
      case SyntaxKind.GetAccessor:
      case SyntaxKind.InterfaceDeclaration:
      case SyntaxKind.MethodDeclaration:
      case SyntaxKind.MethodSignature:
      case SyntaxKind.SetAccessor:
      case SyntaxKind.TypeAliasDeclaration:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a TypePredicateNode. */
  static isTypePredicate(node: compiler.Node | undefined): node is compiler.TypePredicateNode {
    return node?.getKind() === SyntaxKind.TypePredicate;
  }

  /** Gets if the node is a TypeQueryNode. */
  static isTypeQuery(node: compiler.Node | undefined): node is compiler.TypeQueryNode {
    return node?.getKind() === SyntaxKind.TypeQuery;
  }

  /** Gets if the node is a TypeReferenceNode. */
  static isTypeReference(node: compiler.Node | undefined): node is compiler.TypeReferenceNode {
    return node?.getKind() === SyntaxKind.TypeReference;
  }

  /** Gets if the node is a UnaryExpression. */
  static isUnaryExpression(node: compiler.Node | undefined): node is compiler.UnaryExpression {
    switch (node?.getKind()) {
      case SyntaxKind.ArrayLiteralExpression:
      case SyntaxKind.AwaitExpression:
      case SyntaxKind.BigIntLiteral:
      case SyntaxKind.CallExpression:
      case SyntaxKind.ClassExpression:
      case SyntaxKind.DeleteExpression:
      case SyntaxKind.ElementAccessExpression:
      case SyntaxKind.ExpressionWithTypeArguments:
      case SyntaxKind.FalseKeyword:
      case SyntaxKind.FunctionExpression:
      case SyntaxKind.Identifier:
      case SyntaxKind.ImportKeyword:
      case SyntaxKind.JsxElement:
      case SyntaxKind.JsxFragment:
      case SyntaxKind.JsxSelfClosingElement:
      case SyntaxKind.MetaProperty:
      case SyntaxKind.NewExpression:
      case SyntaxKind.NonNullExpression:
      case SyntaxKind.NoSubstitutionTemplateLiteral:
      case SyntaxKind.NullKeyword:
      case SyntaxKind.NumericLiteral:
      case SyntaxKind.ObjectLiteralExpression:
      case SyntaxKind.PostfixUnaryExpression:
      case SyntaxKind.PrefixUnaryExpression:
      case SyntaxKind.PropertyAccessExpression:
      case SyntaxKind.RegularExpressionLiteral:
      case SyntaxKind.StringLiteral:
      case SyntaxKind.SuperKeyword:
      case SyntaxKind.TaggedTemplateExpression:
      case SyntaxKind.TemplateExpression:
      case SyntaxKind.ThisKeyword:
      case SyntaxKind.TrueKeyword:
      case SyntaxKind.TypeAssertionExpression:
      case SyntaxKind.TypeOfExpression:
      case SyntaxKind.VoidExpression:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a UnaryExpressionedNode. */
  static isUnaryExpressioned<T extends compiler.Node>(node: T | undefined): node is compiler.UnaryExpressionedNode & compiler.UnaryExpressionedNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.AwaitExpression:
      case SyntaxKind.DeleteExpression:
      case SyntaxKind.TypeAssertionExpression:
      case SyntaxKind.TypeOfExpression:
      case SyntaxKind.VoidExpression:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a UndefinedKeyword. */
  static readonly isUndefinedKeyword: (node: compiler.Node | undefined) => node is compiler.Expression = createKindGuard(SyntaxKind.UndefinedKeyword);

  /** Gets if the node is a UnionTypeNode. */
  static isUnionTypeNode(node: compiler.Node | undefined): node is compiler.UnionTypeNode {
    return node?.getKind() === SyntaxKind.UnionType;
  }

  /** Gets if the node is a UnknownKeyword. */
  static readonly isUnknownKeyword: (node: compiler.Node | undefined) => node is compiler.Node<ts.Token<SyntaxKind.UnknownKeyword>> = createKindGuard(SyntaxKind.UnknownKeyword);

  /** Gets if the node is a UnwrappableNode. */
  static isUnwrappable<T extends compiler.Node>(node: T | undefined): node is compiler.UnwrappableNode & compiler.UnwrappableNodeExtensionType & T {
    switch (node?.getKind()) {
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.ModuleDeclaration:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a UpdateExpression. */
  static isUpdateExpression(node: compiler.Node | undefined): node is compiler.UpdateExpression {
    switch (node?.getKind()) {
      case SyntaxKind.ArrayLiteralExpression:
      case SyntaxKind.BigIntLiteral:
      case SyntaxKind.CallExpression:
      case SyntaxKind.ClassExpression:
      case SyntaxKind.ElementAccessExpression:
      case SyntaxKind.ExpressionWithTypeArguments:
      case SyntaxKind.FalseKeyword:
      case SyntaxKind.FunctionExpression:
      case SyntaxKind.Identifier:
      case SyntaxKind.ImportKeyword:
      case SyntaxKind.JsxElement:
      case SyntaxKind.JsxFragment:
      case SyntaxKind.JsxSelfClosingElement:
      case SyntaxKind.MetaProperty:
      case SyntaxKind.NewExpression:
      case SyntaxKind.NonNullExpression:
      case SyntaxKind.NoSubstitutionTemplateLiteral:
      case SyntaxKind.NullKeyword:
      case SyntaxKind.NumericLiteral:
      case SyntaxKind.ObjectLiteralExpression:
      case SyntaxKind.PropertyAccessExpression:
      case SyntaxKind.RegularExpressionLiteral:
      case SyntaxKind.StringLiteral:
      case SyntaxKind.SuperKeyword:
      case SyntaxKind.TaggedTemplateExpression:
      case SyntaxKind.TemplateExpression:
      case SyntaxKind.ThisKeyword:
      case SyntaxKind.TrueKeyword:
        return true;
      default:
        return false;
    }
  }

  /** Gets if the node is a VariableDeclaration. */
  static readonly isVariableDeclaration: (node: compiler.Node | undefined) => node is compiler.VariableDeclaration = createKindGuard(SyntaxKind.VariableDeclaration);
  /** Gets if the node is a VariableDeclarationList. */
  static readonly isVariableDeclarationList: (node: compiler.Node | undefined) => node is compiler.VariableDeclarationList = createKindGuard(SyntaxKind.VariableDeclarationList);
  /** Gets if the node is a VariableStatement. */
  static readonly isVariableStatement: (node: compiler.Node | undefined) => node is compiler.VariableStatement = createKindGuard(SyntaxKind.VariableStatement);
  /** Gets if the node is a VoidExpression. */
  static readonly isVoidExpression: (node: compiler.Node | undefined) => node is compiler.VoidExpression = createKindGuard(SyntaxKind.VoidExpression);
  /** Gets if the node is a VoidKeyword. */
  static readonly isVoidKeyword: (node: compiler.Node | undefined) => node is compiler.Node<ts.Token<SyntaxKind.VoidKeyword>> = createKindGuard(SyntaxKind.VoidKeyword);
  /** Gets if the node is a WhileStatement. */
  static readonly isWhileStatement: (node: compiler.Node | undefined) => node is compiler.WhileStatement = createKindGuard(SyntaxKind.WhileStatement);
  /** Gets if the node is a WithStatement. */
  static readonly isWithStatement: (node: compiler.Node | undefined) => node is compiler.WithStatement = createKindGuard(SyntaxKind.WithStatement);
  /** Gets if the node is a YieldExpression. */
  static readonly isYieldExpression: (node: compiler.Node | undefined) => node is compiler.YieldExpression = createKindGuard(SyntaxKind.YieldExpression);
}

function throwInvalidOperation(message: string | (() => string) | undefined, defaultMessage: string, node: Node): never {
  throw new errors.InvalidOperationError(typeof message === "function" ? message() : (message ?? defaultMessage), node);
}

function clearTextRanges(textRanges: ReadonlyArray<TextRange>) {
  for (let i = 0; i < textRanges.length; i++)
    textRanges[i]._forget();
}

function forgetCachedChildrenOfSyntaxList(
  syntaxList: ts.Node,
  sourceFile: ts.SourceFile,
  compilerFactory: ProjectContext["compilerFactory"],
) {
  const children = ExtendedParser.getCompilerChildren(syntaxList, sourceFile);
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    const existing = compilerFactory.getExistingNodeFromCompilerNode(child);
    if (existing != null)
      existing.forget();
    else if (child.kind === SyntaxKind.SyntaxList)
      forgetCachedChildrenOfSyntaxList(child, sourceFile, compilerFactory);
  }
}

function filterForgottenNodes(nodes: Node[]) {
  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i].wasForgotten()) {
      const filtered: Node[] = [];
      for (let j = 0; j < i; j++)
        filtered.push(nodes[j]);
      for (let j = i + 1; j < nodes.length; j++) {
        if (!nodes[j].wasForgotten())
          filtered.push(nodes[j]);
      }
      return filtered;
    }
  }
  return nodes;
}

function isCompilerNodeProperty(value: any): value is ts.Node {
  return typeof value.kind === "number" && typeof value.pos === "number" && typeof value.end === "number";
}

function isNotSpaceOrTab(char: number) {
  return char !== CharCodes.SPACE && char !== CharCodes.TAB;
}

type NodeWithJsDoc = ts.Node & { jsDoc?: ts.NodeArray<ts.JSDoc> };

const lineStartsCache = new WeakMap<ts.SourceFile, number[]>();

function getLineNumberAtPos(sourceFile: ts.SourceFile, pos: number): number {
  const text = sourceFile.text;
  if (pos < 0 || pos > text.length)
    return StringUtils.getLineNumberAtPos(text, pos);

  const lineStarts = getNewLineLineStarts(sourceFile);
  let low = 0;
  let high = lineStarts.length - 1;
  while (low <= high) {
    const mid = (low + high) >>> 1;
    if (lineStarts[mid] <= pos)
      low = mid + 1;
    else
      high = mid - 1;
  }
  return high + 1;
}

function getNewLineLineStarts(sourceFile: ts.SourceFile): number[] {
  let lineStarts = lineStartsCache.get(sourceFile);
  if (lineStarts == null) {
    const text = sourceFile.text;
    lineStarts = [0];
    let index = text.indexOf("\n");
    while (index !== -1) {
      lineStarts.push(index + 1);
      index = text.indexOf("\n", index + 1);
    }
    lineStartsCache.set(sourceFile, lineStarts);
  }
  return lineStarts;
}

function collectIdentifierDescendants(
  root: ts.Node,
  sourceFile: ts.SourceFile,
  compilerFactory: ProjectContext["compilerFactory"],
  sourceFileNode: SourceFile,
  out: Node[],
) {
  const visit = (node: ts.Node) => {
    if (node.kind === SyntaxKind.Identifier) {
      out.push(compilerFactory.getNodeFromCompilerNode(node, sourceFileNode));
      return;
    }
    if (node.kind >= SyntaxKind.FirstNode) {
      const jsDocs = (node as NodeWithJsDoc).jsDoc;
      if (jsDocs != null) {
        for (let i = 0; i < jsDocs.length; i++)
          visit(jsDocs[i]);
      }
      node.forEachChild(visit);
    } else if (node.kind === SyntaxKind.EndOfFile) {
      const jsDocs = (node as NodeWithJsDoc).jsDoc;
      if (jsDocs != null) {
        for (let i = 0; i < jsDocs.length; i++)
          visit(jsDocs[i]);
      }
    }
  };

  if (root.kind === SyntaxKind.SyntaxList) {
    const children = ExtendedParser.getCompilerChildren(root, sourceFile);
    for (let i = 0; i < children.length; i++)
      visit(children[i]);
  } else if (root.kind >= SyntaxKind.FirstNode) {
    const jsDocs = (root as NodeWithJsDoc).jsDoc;
    if (jsDocs != null) {
      for (let i = 0; i < jsDocs.length; i++)
        visit(jsDocs[i]);
    }
    root.forEachChild(visit);
  } else if (root.kind === SyntaxKind.EndOfFile) {
    const jsDocs = (root as NodeWithJsDoc).jsDoc;
    if (jsDocs != null) {
      for (let i = 0; i < jsDocs.length; i++)
        visit(jsDocs[i]);
    }
  }
}

function canUseFastDescendantSearchWithJsDoc(kind: SyntaxKind) {
  // synthetic token scanning never emits Identifiers or JSDoc nodes, so forEachChild + jsDoc visits all of them
  return kind === SyntaxKind.Identifier
    || (kind >= SyntaxKind.FirstJSDocNode && kind <= SyntaxKind.LastJSDocNode);
}

function indexOfCompilerChild(children: readonly ts.Node[], target: ts.Node): number {
  const len = children.length;
  if (len <= 16)
    return children.indexOf(target);

  const targetEnd = target.end;
  let low = 0;
  let high = len;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (children[mid].end < targetEnd)
      low = mid + 1;
    else
      high = mid;
  }

  for (let i = low; i < len && children[i].end === targetEnd; i++) {
    if (children[i] === target)
      return i;
  }
  return -1;
}

function getCompilerChildAtPosInRange(node: ts.Node, pos: number, sourceFile: ts.SourceFile): ts.Node | undefined {
  const children = ExtendedParser.getCompilerChildren(node, sourceFile);
  const len = children.length;
  if (len <= 8) {
    for (let i = 0; i < len; i++) {
      const child = children[i];
      if (pos >= child.pos && pos < child.end)
        return child;
    }
    return undefined;
  }

  let low = 0;
  let high = len;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (children[mid].end <= pos)
      low = mid + 1;
    else
      high = mid;
  }

  for (let i = low; i < len; i++) {
    const child = children[i];
    if (pos >= child.pos && pos < child.end)
      return child;
    // comments and JSDoc nodes exclude leading whitespace from .pos even though the following node's .pos includes it
    if (
      child.pos > pos
      && child.kind !== SyntaxKind.JSDoc
      && child.kind !== SyntaxKind.SingleLineCommentTrivia
      && child.kind !== SyntaxKind.MultiLineCommentTrivia
    ) {
      break;
    }
  }

  return undefined;
}

function getTrailingTriviaEndForCompilerNode(node: ts.Node, fullText: string) {
  const parent = node.parent;
  const end = node.end;
  if (parent == null || parent.end === end)
    return end;

  const trailingComments = node.kind === SyntaxKind.SourceFile ? undefined : ts.getTrailingCommentRanges(fullText, end);
  const searchStart = trailingComments != null && trailingComments.length > 0 ? trailingComments[trailingComments.length - 1].end : end;
  return getNextMatchingPos(fullText, searchStart, isNotSpaceOrTab);
}

function isBodyableOrBodiedKind(kind: SyntaxKind) {
  switch (kind) {
    case SyntaxKind.ArrowFunction:
    case SyntaxKind.ClassStaticBlockDeclaration:
    case SyntaxKind.FunctionExpression:
    case SyntaxKind.Constructor:
    case SyntaxKind.FunctionDeclaration:
    case SyntaxKind.GetAccessor:
    case SyntaxKind.MethodDeclaration:
    case SyntaxKind.ModuleDeclaration:
    case SyntaxKind.SetAccessor:
      return true;
    default:
      return false;
  }
}

function getCompilerChildSyntaxList(thisNode: ts.Node, sourceFile: ts.SourceFile): ts.SyntaxList | undefined {
  const initialKind = thisNode.kind;
  const initialIsBodyableOrBodied = isBodyableOrBodiedKind(initialKind);
  let node = thisNode;
  if (initialIsBodyableOrBodied) {
    do {
      const bodyNode = (node as ts.Node & { body?: ts.Node }).body;
      if (bodyNode == null)
        return undefined;
      if (node.kind === SyntaxKind.ArrowFunction && bodyNode.kind !== SyntaxKind.Block)
        return undefined;
      node = bodyNode;
    } while (isBodyableOrBodiedKind(node.kind) && (node as ts.Block).statements == null);
  }

  if (
    node.kind === SyntaxKind.SourceFile
    || initialIsBodyableOrBodied
    || initialKind === SyntaxKind.CaseBlock
    || initialKind === SyntaxKind.CaseClause
    || initialKind === SyntaxKind.DefaultClause
    || initialKind === SyntaxKind.JsxElement
    || initialKind === SyntaxKind.JsxFragment
    || initialKind === SyntaxKind.UnionType
    || initialKind === SyntaxKind.IntersectionType
  ) {
    const children = ExtendedParser.getCompilerChildren(node, sourceFile);
    for (let i = 0; i < children.length; i++) {
      if (children[i].kind === SyntaxKind.SyntaxList)
        return children[i] as ts.SyntaxList;
    }
    return undefined;
  }

  let passedBrace = false;
  const children = ExtendedParser.getCompilerChildren(node, sourceFile);
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (!passedBrace)
      passedBrace = child.kind === SyntaxKind.OpenBraceToken;
    else if (child.kind === SyntaxKind.SyntaxList)
      return child as ts.SyntaxList;
  }

  return undefined;
}

function getReplaceWithTextWriter(node: Node) {
  // these nodes start inside a template literal without an opening backtick, so
  // the writer can't tell that indenting their newlines would change the string
  switch (node.getKind()) {
    case SyntaxKind.TemplateSpan:
    case SyntaxKind.TemplateLiteralTypeSpan:
    case SyntaxKind.TemplateMiddle:
    case SyntaxKind.TemplateTail:
      return node._getWriter();
    default:
      return node._getWriterWithQueuedIndentation();
  }
}

function insertWhiteSpaceTextAtPos(node: Node, insertPos: number, textOrWriterFunction: string | WriterFunction, methodName: string) {
  const parent = Node.isSourceFile(node) ? node.getChildSyntaxListOrThrow() : node.getParentSyntaxList() || node.getParentOrThrow();
  // do not queue indentation so caller-specified whitespace after newlines is preserved verbatim
  const newText = getTextFromStringOrWriter(node._getWriter(), textOrWriterFunction);

  if (!/^[\s\r\n]*$/.test(newText))
    throw new errors.InvalidOperationError(`Cannot insert non-whitespace into ${methodName}.`);

  insertIntoParentTextRange({
    parent,
    insertPos,
    newText,
  });
}

function* getCompilerForEachDescendantsIterator(node: ts.Node, order: TreeOrder = TreeOrder.Pre): IterableIterator<ts.Node> {
  if (node.kind < SyntaxKind.FirstNode)
    return;

  switch (order) {
    case TreeOrder.Pre:
      for (const child of getForEachChildren()) {
        yield child;
        if (child.kind >= SyntaxKind.FirstNode)
          yield* getCompilerForEachDescendantsIterator(child, order);
      }
      break;
    case TreeOrder.Post:
      for (const child of getForEachChildren()) {
        if (child.kind >= SyntaxKind.FirstNode)
          yield* getCompilerForEachDescendantsIterator(child, order);
        yield child;
      }
      break;
    default:
      errors.throwNotImplementedForNeverValueError(order);
  }

  function getForEachChildren() {
    const children: ts.Node[] = [];
    node.forEachChild(child => {
      children.push(child);
    });
    return children;
  }
}

/**
 * Creates a type guard for a syntax kind.
 *
 * This lives outside the class so the guards `Node` declares as static members
 * can be built without naming `Node` itself. A static initializer that reads its
 * own class forces the emitter to route the reference through a class alias it
 * only assigns after the body has run, which pins the emit target below the one
 * where `#private` fields are native — and those become a `WeakMap` entry per
 * field per node when they are not.
 */
function createKindGuard<TKind extends keyof KindToNodeMappings>(
  kind: TKind,
): (node: compiler.Node | undefined) => node is KindToNodeMappings[TKind] {
  return (node: compiler.Node | undefined): node is KindToNodeMappings[TKind] => {
    return node?.getKind() == kind;
  };
}

function* getCompilerDescendantsIterator(node: ts.Node, sourceFile: ts.SourceFile, order: TreeOrder = TreeOrder.Pre): IterableIterator<ts.Node> {
  if (node.kind < SyntaxKind.FirstNode && node.kind !== SyntaxKind.EndOfFile)
    return;

  switch (order) {
    case TreeOrder.Pre:
      for (const child of ExtendedParser.getCompilerChildren(node, sourceFile)) {
        yield child;
        if (child.kind >= SyntaxKind.FirstNode || child.kind === SyntaxKind.EndOfFile)
          yield* getCompilerDescendantsIterator(child, sourceFile, order);
      }
      break;
    case TreeOrder.Post:
      for (const child of ExtendedParser.getCompilerChildren(node, sourceFile)) {
        if (child.kind >= SyntaxKind.FirstNode || child.kind === SyntaxKind.EndOfFile)
          yield* getCompilerDescendantsIterator(child, sourceFile, order);
        yield child;
      }
      break;
    default:
      errors.throwNotImplementedForNeverValueError(order);
  }
}

function useParseTreeSearchForChildrenOfKind(thisNode: Node, searchingKind: SyntaxKind) {
  if (useParseTreeSearchForKind(thisNode, searchingKind))
    return true;

  // literal tokens appear inside syntax lists (ex. array elements, call arguments, jsx children)
  // so search via forEachChild, except on syntax lists and jsdoc nodes where getChildren() is needed
  const thisKind = thisNode.compilerNode.kind;
  return isLiteralTokenKind(searchingKind)
    && thisKind !== SyntaxKind.SyntaxList
    && !(thisKind >= SyntaxKind.FirstJSDocNode && thisKind <= SyntaxKind.LastJSDocNode);
}

function isLiteralTokenKind(kind: SyntaxKind) {
  return (kind >= SyntaxKind.FirstLiteralToken && kind <= SyntaxKind.LastLiteralToken)
    || kind === SyntaxKind.TrueKeyword
    || kind === SyntaxKind.FalseKeyword
    || kind === SyntaxKind.NullKeyword;
}

/**
 * Tells the calling code if it's safe to search for the specified kind
 * using only the ast (`node.forEachChild(...)`... much faster) instead
 * of having to parse all the tokens via `node.getChildren()`.
 */
function useParseTreeSearchForKind(thisNodeOrSyntaxKind: Node | SyntaxKind, searchingKind: SyntaxKind) {
  return searchingKind >= SyntaxKind.FirstNode && searchingKind < SyntaxKind.FirstJSDocNode
    && getThisKind() !== SyntaxKind.SyntaxList;

  function getThisKind() {
    if (typeof thisNodeOrSyntaxKind === "number")
      return thisNodeOrSyntaxKind;
    return thisNodeOrSyntaxKind.compilerNode.kind;
  }
}

function transformWithFactories<NodeType extends ts.Node>(
  targetNode: Node<NodeType>,
  transformers: ReadonlyArray<NodeTransformerFactory<NodeType>>,
): Node {
  const compilerNode = targetNode.compilerNode;
  if (transformers.length === 0)
    return targetNode;

  const compilerFactory = targetNode._context.compilerFactory;
  const emitter = compilerFactory.documentRegistry.printer;
  const compilerSourceFile = targetNode._sourceFile.compilerNode;
  const isSourceFile = targetNode.getKind() === ts.SyntaxKind.SourceFile;
  const rangeStart = isSourceFile ? 0 : getTransformNodeStart(compilerNode, compilerSourceFile);
  const rangeEnd = targetNode.getEnd();
  const newLineKind = targetNode._context.manipulationSettings.getNewLineKind();

  const outcome = ts.runWithEmitContext(() => {
    const context = ts.createTransformationContext(targetNode._context.compilerOptions.get());
    const initialOnSubstituteNode = context.onSubstituteNode;
    const initialOnEmitNode = context.onEmitNode;

    const initialized = transformers.map(factory => wrapTransformerFactory(factory)(context));
    let transformedNode: ts.Node = compilerNode;
    for (const transformer of initialized)
      transformedNode = transformer(transformedNode);

    if (!isCompilerNode(transformedNode))
      throw new errors.InvalidOperationError("Expected the transformer to return a node.");

    const hasSubstituteHook = context.onSubstituteNode !== initialOnSubstituteNode;
    const hasEmitNodeHook = context.onEmitNode !== initialOnEmitNode;
    const hasEmitHooks = hasSubstituteHook || hasEmitNodeHook;
    const hasEmitAnnotations = ts.getActiveEmitAnnotationCount() > 0;
    if (transformedNode === compilerNode && !hasEmitAnnotations && !hasEmitHooks)
      return undefined;

    const hookPrintResult = printRootWithEmitHooks(
      emitter,
      transformedNode,
      compilerSourceFile,
      rangeStart,
      rangeEnd,
      newLineKind,
      context,
      hasSubstituteHook,
      hasEmitNodeHook,
    );

    if (transformedNode === compilerNode && !hasEmitAnnotations) {
      if (!hookPrintResult.didSubstitute && (!hasEmitNodeHook || !hookPrintResult.didTriggerEmitNode))
        return undefined;
      if (!hookPrintResult.didSubstitute && hasEmitNodeHook && hookPrintResult.didTriggerEmitNode) {
        if (!hookPrintResult.emitHookAddedAnnotations || hookPrintResult.newText === compilerSourceFile.text.substring(rangeStart, rangeEnd))
          return undefined;
        return { newText: hookPrintResult.newText, effectiveRootNode: hookPrintResult.effectiveRootNode, checkBaselineEquality: true };
      }
    }

    return { newText: hookPrintResult.newText, effectiveRootNode: hookPrintResult.effectiveRootNode, checkBaselineEquality: false };
  });

  if (outcome == null)
    return targetNode;

  if (outcome.checkBaselineEquality && matchesHooklessBaselinePrint(emitter, outcome.newText, compilerNode, compilerSourceFile, rangeStart, rangeEnd, newLineKind))
    return targetNode;

  return applyFullRootTransformReplacement(targetNode, compilerNode, outcome.effectiveRootNode, isSourceFile, rangeStart, rangeEnd, outcome.newText);
}

function transformWithCallback(
  targetNode: Node,
  visitNode: (traversal: TransformTraversalControl) => ts.Node | readonly ts.Node[] | TransformRemoveResult,
): Node {
  const compilerFactory = targetNode._context.compilerFactory;
  const emitter = compilerFactory.documentRegistry.printer;
  const newLineKind = targetNode._context.manipulationSettings.getNewLineKind();
  const newLineText = targetNode._context.manipulationSettings.getNewLineKindAsString();
  interface Transformation {
    start: number;
    end: number;
    removalParent?: ts.Node;
    removalContentStart?: number;
    removalContentEnd?: number;
    getText: () => string;
  }
  interface ForgetTarget {
    compilerNode: ts.Node;
    forgetSelf: boolean;
  }
  interface VisitContext {
    originalNode: ts.Node;
    hasStructuralChildChange: boolean;
    hasDelimiterlessChildCountChange: boolean;
    hasMultiNodeListChild: boolean;
  }
  const transformations: Transformation[] = [];
  const forgetTargets: ForgetTarget[] = [];
  const compilerSourceFile = targetNode._sourceFile.compilerNode;
  const fileText = compilerSourceFile.text;
  const compilerNode = targetNode.compilerNode;
  const isSourceFile = targetNode.getKind() === ts.SyntaxKind.SourceFile;
  const rangeStart = isSourceFile ? 0 : getTransformNodeStart(compilerNode, compilerSourceFile);
  const rangeEnd = targetNode.getEnd();

  const outcome = ts.runWithEmitContext(() => {
    const context = ts.createTransformationContext(targetNode._context.compilerOptions.get());
    const initialOnSubstituteNode = context.onSubstituteNode;
    const initialOnEmitNode = context.onEmitNode;
    let currentOnSubstituteNode = initialOnSubstituteNode;
    let currentOnEmitNode = initialOnEmitNode;
    let canModifyHooks = false;

    context.onSubstituteNode = (hint, node) => currentOnSubstituteNode(hint, node);
    context.onEmitNode = (hint, node, emitCallback) => currentOnEmitNode(hint, node, emitCallback);

    const callbackContext: ts.TransformationContext = Object.create(context, {
      onSubstituteNode: {
        enumerable: true,
        configurable: true,
        get: () => currentOnSubstituteNode,
        set: value => {
          if (!canModifyHooks)
            throw new errors.InvalidOperationError("Cannot modify transformation hooks after transformation has completed.");
          if (typeof value !== "function")
            throw new errors.InvalidOperationError("Expected onSubstituteNode to be a function.");
          currentOnSubstituteNode = value;
        },
      },
      onEmitNode: {
        enumerable: true,
        configurable: true,
        get: () => currentOnEmitNode,
        set: value => {
          if (!canModifyHooks)
            throw new errors.InvalidOperationError("Cannot modify transformation hooks after transformation has completed.");
          if (typeof value !== "function")
            throw new errors.InvalidOperationError("Expected onEmitNode to be a function.");
          currentOnEmitNode = value;
        },
      },
    });

    let transformedRoot: ts.Node;
    canModifyHooks = true;
    try {
      transformedRoot = (innerVisit(compilerNode, callbackContext, undefined) ?? compilerNode) as ts.Node;
    } finally {
      canModifyHooks = false;
    }

    const hasSubstituteHook = currentOnSubstituteNode !== initialOnSubstituteNode;
    const hasEmitNodeHook = currentOnEmitNode !== initialOnEmitNode;
    const hasEmitHooks = hasSubstituteHook || hasEmitNodeHook;

    if (transformations.length === 0 && !hasEmitHooks)
      return undefined;

    if (hasEmitHooks) {
      if (transformations.length === 0) {
        const hookPrintResult = printRootWithEmitHooks(
          emitter,
          transformedRoot,
          compilerSourceFile,
          rangeStart,
          rangeEnd,
          newLineKind,
          context,
          hasSubstituteHook,
          hasEmitNodeHook,
        );
        if (!hookPrintResult.didSubstitute && (!hasEmitNodeHook || !hookPrintResult.didTriggerEmitNode))
          return undefined;
        if (!hookPrintResult.didSubstitute && hasEmitNodeHook && hookPrintResult.didTriggerEmitNode) {
          if (!hookPrintResult.emitHookAddedAnnotations || hookPrintResult.newText === fileText.substring(rangeStart, rangeEnd))
            return undefined;
          return {
            newText: hookPrintResult.newText,
            effectiveRootNode: hookPrintResult.effectiveRootNode,
            useFullRootReplacement: true,
            checkBaselineEquality: true,
          };
        }
        return {
          newText: hookPrintResult.newText,
          effectiveRootNode: hookPrintResult.effectiveRootNode,
          useFullRootReplacement: true,
          checkBaselineEquality: false,
        };
      }

      let surgicalText: string | undefined;
      let baselineFullText: string | undefined;
      if (hasEmitNodeHook) {
        // capture surgical and hookless prints before onEmitNode can mutate emit annotations
        surgicalText = getTransformedText([rangeStart, rangeEnd]);
        baselineFullText = printTransformedCompilerNode(emitter, compilerSourceFile, transformedRoot, rangeStart, rangeEnd, newLineKind);
      }

      const hookPrintResult = printRootWithEmitHooks(
        emitter,
        transformedRoot,
        compilerSourceFile,
        rangeStart,
        rangeEnd,
        newLineKind,
        context,
        hasSubstituteHook,
        hasEmitNodeHook,
      );
      const hooksChangedOutput = hookPrintResult.didSubstitute
        || (hasEmitNodeHook && hookPrintResult.didTriggerEmitNode && hookPrintResult.newText !== baselineFullText);

      if (hooksChangedOutput) {
        return {
          newText: hookPrintResult.newText,
          effectiveRootNode: hookPrintResult.effectiveRootNode,
          useFullRootReplacement: true,
          checkBaselineEquality: false,
        };
      }

      return {
        newText: surgicalText ?? getTransformedText([rangeStart, rangeEnd]),
        effectiveRootNode: compilerNode,
        useFullRootReplacement: false,
        checkBaselineEquality: false,
      };
    }

    return {
      newText: getTransformedText([rangeStart, rangeEnd]),
      effectiveRootNode: compilerNode,
      useFullRootReplacement: false,
      checkBaselineEquality: false,
    };
  });

  if (outcome == null)
    return targetNode;

  if (outcome.checkBaselineEquality && matchesHooklessBaselinePrint(emitter, outcome.newText, compilerNode, compilerSourceFile, rangeStart, rangeEnd, newLineKind))
    return targetNode;

  if (outcome.useFullRootReplacement)
    return applyFullRootTransformReplacement(targetNode, compilerNode, outcome.effectiveRootNode, isSourceFile, rangeStart, rangeEnd, outcome.newText);

  const newText = outcome.newText;

  if (isSourceFile) {
    applyForgetTargets();

    replaceSourceFileTextStraight({
      sourceFile: targetNode._sourceFile,
      newText,
    });

    return targetNode;
  } else {
    const parent = targetNode.getParentSyntaxList() || targetNode.getParentOrThrow();
    const childIndex = targetNode.getChildIndex();
    const wasCommentNode = Node.isCommentNode(targetNode);

    applyForgetTargets();

    insertIntoParentTextRange({
      parent,
      insertPos: rangeStart,
      newText,
      replacing: {
        textLength: rangeEnd - rangeStart,
      },
    });

    return getTransformedChildNode(parent, childIndex, rangeStart, rangeStart + newText.length, wasCommentNode);
  }

  function innerVisit(
    node: ts.Node,
    context: ts.TransformationContext,
    parentContext: VisitContext | undefined,
  ): ts.Node | readonly ts.Node[] | undefined {
    const originalNode = node;
    // capture ranges before visiting children because tsgo updateX creates new nodes
    const start = getTransformNodeStart(originalNode, compilerSourceFile);
    const end = originalNode.end;
    const initialTransformationCount = transformations.length;
    const initialForgetCount = forgetTargets.length;
    const initialAnnotatedCount = ts.getActiveEmitAnnotationCount();
    let childAnnotatedDelta = 0;
    let currentNode = node;
    const visitContext: VisitContext = {
      originalNode,
      hasStructuralChildChange: false,
      hasDelimiterlessChildCountChange: false,
      hasMultiNodeListChild: false,
    };
    const traversal: TransformTraversalControl = {
      factory: context.factory,
      context,
      visitChildren() {
        const beforeVisitChildren = ts.getActiveEmitAnnotationCount();
        currentNode = ts.visitEachChild(currentNode, child => innerVisit(child, context, visitContext), context);
        if (visitContext.hasMultiNodeListChild)
          flattenVisitedNodeArrays(currentNode);
        childAnnotatedDelta += ts.getActiveEmitAnnotationCount() - beforeVisitChildren;
        return currentNode;
      },
      remove() {
        return transformRemoveResult;
      },
      currentNode: node,
    };
    const resultNode = visitNode(traversal);
    if (resultNode == null) {
      throw new errors.InvalidOperationError(
        "Expected the transform callback to return a node, an array of nodes, or traversal.remove().",
      );
    }
    const hasDirectEmitAnnotations = (ts.getActiveEmitAnnotationCount() - initialAnnotatedCount) > childAnnotatedDelta;
    handleTransformation(
      originalNode,
      currentNode,
      resultNode,
      start,
      end,
      initialTransformationCount,
      initialForgetCount,
      hasDirectEmitAnnotations,
      visitContext,
      parentContext,
    );
    if (parentContext == null) {
      if (isTransformRemoveResult(resultNode))
        return undefined;
      return ArrayUtils.isReadonlyArray(resultNode) ? resultNode[0] : resultNode;
    }
    if (isTransformRemoveResult(resultNode) || ArrayUtils.isReadonlyArray(resultNode)) {
      const resultNodes = isTransformRemoveResult(resultNode) ? [] : resultNode;
      if (resultNodes.length === 1)
        return resultNodes[0];
      return adaptChildListResult(parentContext, originalNode, resultNodes);
    }
    return resultNode;
  }

  function handleTransformation(
    originalNode: ts.Node,
    oldNode: ts.Node,
    resultNode: ts.Node | readonly ts.Node[] | TransformRemoveResult,
    start: number,
    end: number,
    initialTransformationCount: number,
    initialForgetCount: number,
    hasDirectEmitAnnotations: boolean,
    visitContext: VisitContext,
    parentContext: VisitContext | undefined,
  ) {
    if (isTransformRemoveResult(resultNode) || ArrayUtils.isReadonlyArray(resultNode)) {
      if (ArrayUtils.isReadonlyArray(resultNode) && resultNode.some(n => n == null || isTransformRemoveResult(n)))
        throw new errors.InvalidOperationError("Expected the transform callback array to only contain nodes.");

      const resultNodes = isTransformRemoveResult(resultNode) ? [] : resultNode;
      if (resultNodes.length === 1) {
        handleSingleNodeTransformation(
          originalNode,
          oldNode,
          resultNodes[0],
          start,
          end,
          initialTransformationCount,
          initialForgetCount,
          hasDirectEmitAnnotations,
          visitContext,
        );
        return;
      }

      if (parentContext == null) {
        if (resultNodes.length === 0)
          throw new errors.InvalidOperationError("Cannot remove the root node being transformed. Transform an ancestor node instead.");
        throw new errors.InvalidOperationError("Cannot replace the root node being transformed with multiple nodes. Transform an ancestor node instead.");
      }

      transformations.length = initialTransformationCount;
      forgetTargets.length = initialForgetCount;

      if (isDelimiterlessListChild(parentContext.originalNode, originalNode)) {
        parentContext.hasDelimiterlessChildCountChange = true;
        if (resultNodes.length === 0)
          addDelimiterlessListRemoval(originalNode, parentContext.originalNode);
        else
          addDelimiterlessListMultiNodeReplacement(originalNode, resultNodes, parentContext.originalNode);
      } else {
        parentContext.hasStructuralChildChange = true;
      }
      return;
    }

    handleSingleNodeTransformation(
      originalNode,
      oldNode,
      resultNode,
      start,
      end,
      initialTransformationCount,
      initialForgetCount,
      hasDirectEmitAnnotations,
      visitContext,
    );
  }

  function handleSingleNodeTransformation(
    originalNode: ts.Node,
    oldNode: ts.Node,
    newNode: ts.Node,
    start: number,
    end: number,
    initialTransformationCount: number,
    initialForgetCount: number,
    hasDirectEmitAnnotations: boolean,
    visitContext: VisitContext,
  ) {
    if (!visitContext.hasStructuralChildChange && !hasDirectEmitAnnotations && oldNode === newNode && !hasEmitAnnotations(newNode)) {
      if (visitContext.hasDelimiterlessChildCountChange)
        forgetTargets.push({ compilerNode: originalNode, forgetSelf: false });
      return;
    }

    transformations.length = initialTransformationCount;
    forgetTargets.length = initialForgetCount;

    clampPreviousTransformationEnd(start);
    transformations.push({
      start,
      end,
      getText: () => printTransformedCompilerNode(emitter, compilerSourceFile, newNode, start, end, newLineKind),
    });

    // It's very difficult and expensive to tell about changes that could have happened to the descendants
    // via updating properties. For this reason, descendant nodes will always be forgotten.
    forgetTargets.push({
      compilerNode: originalNode,
      forgetSelf: shouldForgetTransformedNode(originalNode, newNode),
    });
  }

  function addDelimiterlessListRemoval(originalNode: ts.Node, parentNode: ts.Node) {
    if (ts.isJsxElement(parentNode) || ts.isJsxFragment(parentNode)) {
      addJsxChildRemoval(originalNode, parentNode);
      return;
    }

    const nodeStart = getTransformNodeStart(originalNode, compilerSourceFile);
    const nodeEnd = originalNode.end;
    let spanStart = nodeStart;
    while (transformations.length > 0) {
      const lastTransform = transformations[transformations.length - 1];
      if (
        lastTransform.removalParent !== parentNode
        || !canMergeDelimiterlessRemoval(fileText, lastTransform.start, lastTransform.end, spanStart, nodeEnd, rangeStart, rangeEnd)
      ) {
        break;
      }
      spanStart = lastTransform.start;
      transformations.pop();
    }

    const prevTransformEnd = transformations.length > 0 ? transformations[transformations.length - 1].end : rangeStart;
    const minStart = Math.max(rangeStart, prevTransformEnd);
    const [removalStart, removalEnd] = getDelimiterlessRemovalRange(fileText, spanStart, nodeEnd, minStart, rangeStart, rangeEnd);

    transformations.push({
      start: removalStart,
      end: removalEnd,
      removalParent: parentNode,
      getText: () => "",
    });
  }

  function addJsxChildRemoval(originalNode: ts.Node, parentNode: ts.JsxElement | ts.JsxFragment) {
    const syntaxListStart = parentNode.children.pos;
    const syntaxListEnd = parentNode.children.end;

    if (ts.isJsxText(originalNode)) {
      const contentRange = getJsxTextContentRange(fileText, originalNode.pos, originalNode.end);
      if (contentRange == null) {
        clampPreviousTransformationEnd(originalNode.pos);
        transformations.push({
          start: originalNode.pos,
          end: originalNode.end,
          getText: () => "",
        });
        return;
      }
      addJsxContentRemoval(contentRange[0], contentRange[1], parentNode, syntaxListStart, syntaxListEnd);
      return;
    }

    const nodeStart = getTransformNodeStart(originalNode, compilerSourceFile);
    addJsxContentRemoval(nodeStart, originalNode.end, parentNode, syntaxListStart, syntaxListEnd);
  }

  function addJsxContentRemoval(
    nodeStart: number,
    nodeEnd: number,
    parentNode: ts.JsxElement | ts.JsxFragment,
    syntaxListStart: number,
    syntaxListEnd: number,
  ) {
    let spanStart = nodeStart;
    while (transformations.length > 0) {
      const lastTransform = transformations[transformations.length - 1];
      if (
        lastTransform.removalParent !== parentNode
        || lastTransform.removalContentStart == null
        || lastTransform.removalContentEnd == null
        || !canMergeDelimiterlessRemoval(
          fileText,
          lastTransform.removalContentStart,
          lastTransform.removalContentEnd,
          spanStart,
          nodeEnd,
          syntaxListStart,
          syntaxListEnd,
        )
      ) {
        break;
      }
      spanStart = lastTransform.removalContentStart;
      transformations.pop();
    }

    const prevTransformEnd = transformations.length > 0 ? transformations[transformations.length - 1].end : syntaxListStart;
    const minStart = Math.max(syntaxListStart, prevTransformEnd);
    const [removalStart, removalEnd] = getJsxChildRemovalRange(fileText, spanStart, nodeEnd, minStart, syntaxListStart, syntaxListEnd);

    transformations.push({
      start: removalStart,
      end: removalEnd,
      removalParent: parentNode,
      removalContentStart: spanStart,
      removalContentEnd: nodeEnd,
      getText: () => "",
    });
  }

  function addDelimiterlessListMultiNodeReplacement(originalNode: ts.Node, resultNodes: readonly ts.Node[], parentNode: ts.Node) {
    const start = getTransformNodeStart(originalNode, compilerSourceFile);
    const end = originalNode.end;
    const isJsxParent = ts.isJsxElement(parentNode) || ts.isJsxFragment(parentNode);

    let separator: string;
    if (isJsxParent && resultNodes.some(ts.isJsxText)) {
      separator = "";
    } else {
      const horizStart = skipHorizontalWhitespaceBackwards(fileText, start, rangeStart);
      const isAloneBeforeOnLine = horizStart === rangeStart || getPosBeforeNewLine(fileText, horizStart, rangeStart) != null;
      const horizEnd = skipHorizontalWhitespaceForwards(fileText, end, rangeEnd);
      const isAloneAfterOnLine = horizEnd === rangeEnd
        || getPosAfterNewLine(fileText, horizEnd, rangeEnd) != null
        || (!isJsxParent && fileText.startsWith("//", horizEnd));
      if (isAloneBeforeOnLine && isAloneAfterOnLine)
        separator = newLineText + fileText.substring(horizStart, start);
      else
        separator = isJsxParent ? "" : " ";
    }

    clampPreviousTransformationEnd(start);
    transformations.push({
      start,
      end,
      getText: () => resultNodes.map(n => printTransformedCompilerNode(emitter, compilerSourceFile, n, start, end, newLineKind)).join(separator),
    });
  }

  function clampPreviousTransformationEnd(start: number) {
    if (transformations.length > 0 && transformations[transformations.length - 1].end > start)
      transformations[transformations.length - 1].end = start;
  }

  function applyForgetTargets() {
    for (const target of forgetTargets) {
      const wrappedNode = compilerFactory.getExistingNodeFromCompilerNode(target.compilerNode);
      if (wrappedNode == null)
        continue;
      if (target.forgetSelf)
        wrappedNode.forget();
      else
        wrappedNode.forgetDescendants();
    }
  }

  function getTransformedText(replaceRange: [number, number]) {
    let finalText = "";
    let lastPos = replaceRange[0];

    for (const transform of transformations) {
      finalText += fileText.substring(lastPos, transform.start);
      finalText += transform.getText();
      lastPos = transform.end;
    }

    finalText += fileText.substring(lastPos, replaceRange[1]);
    return finalText;
  }
}

interface RootEmitHookPrintResult {
  newText: string;
  effectiveRootNode: ts.Node;
  didSubstitute: boolean;
  didTriggerEmitNode: boolean;
  emitHookAddedAnnotations: boolean;
}

function printRootWithEmitHooks(
  emitter: { printNode(node: ts.Node, options?: ts.PrintNodeOptions): string },
  transformedNode: ts.Node,
  compilerSourceFile: ts.SourceFile,
  rangeStart: number,
  rangeEnd: number,
  newLineKind: ts.NewLineKind,
  context: ts.TransformationContext,
  hasSubstituteHook: boolean,
  hasEmitNodeHook: boolean,
): RootEmitHookPrintResult {
  let effectiveRootNode = transformedNode;
  let didSubstitute = false;
  const applySubstitutions = (node: ts.Node, isRoot: boolean): ts.Node => {
    let current = node;
    if (context.isSubstitutionEnabled(current) && (ts.getEmitFlags(current) & ts.EmitFlags.NoSubstitution) === 0) {
      const substituted = context.onSubstituteNode(ts.EmitHint.Unspecified, current);
      if (substituted !== current) {
        didSubstitute = true;
        current = substituted;
        if (isRoot)
          effectiveRootNode = substituted;
      }
    }
    return ts.visitEachChild(current, child => applySubstitutions(child, false), context);
  };

  const substitutedRoot = hasSubstituteHook ? applySubstitutions(transformedNode, true) : transformedNode;

  let didTriggerEmitNode = false;
  const annotationsBeforeEmitHooks = ts.getActiveEmitAnnotationCount();
  if (hasEmitNodeHook) {
    const visitEmitNode = (node: ts.Node) => {
      if (context.isEmitNotificationEnabled(node) && (ts.getEmitFlags(node) & ts.EmitFlags.NoEmitNotifications) === 0) {
        didTriggerEmitNode = true;
        context.onEmitNode(ts.EmitHint.Unspecified, node, (_hint, emitted) => {
          emitted.forEachChild(child => {
            visitEmitNode(child);
          });
        });
      } else {
        node.forEachChild(child => {
          visitEmitNode(child);
        });
      }
    };
    visitEmitNode(substitutedRoot);
  }
  const emitHookAddedAnnotations = ts.getActiveEmitAnnotationCount() > annotationsBeforeEmitHooks;

  const newText = printTransformedCompilerNode(emitter, compilerSourceFile, substitutedRoot, rangeStart, rangeEnd, newLineKind);
  return { newText, effectiveRootNode, didSubstitute, didTriggerEmitNode, emitHookAddedAnnotations };
}

function matchesHooklessBaselinePrint(
  emitter: { printNode(node: ts.Node, options?: ts.PrintNodeOptions): string },
  newText: string,
  compilerNode: ts.Node,
  compilerSourceFile: ts.SourceFile,
  rangeStart: number,
  rangeEnd: number,
  newLineKind: ts.NewLineKind,
): boolean {
  // an onEmitNode hook fired without changing the AST; compare against a hookless print
  // so no-op hooks do not reformat files whose style differs from the compiler printer
  const baselineText = ts.runWithEmitContext(() =>
    printTransformedCompilerNode(emitter, compilerSourceFile, compilerNode, rangeStart, rangeEnd, newLineKind)
  );
  return newText === baselineText;
}

function applyFullRootTransformReplacement(
  targetNode: Node,
  compilerNode: ts.Node,
  effectiveRootNode: ts.Node,
  isSourceFile: boolean,
  rangeStart: number,
  rangeEnd: number,
  newText: string,
): Node {
  if (isSourceFile) {
    targetNode.forgetDescendants();
    replaceSourceFileTextStraight({
      sourceFile: targetNode._sourceFile,
      newText,
    });
    return targetNode;
  }

  if (effectiveRootNode.kind === ts.SyntaxKind.NotEmittedStatement)
    throw new errors.InvalidOperationError("Cannot remove the root node being transformed. Transform an ancestor node instead.");

  const parent = targetNode.getParentSyntaxList() || targetNode.getParentOrThrow();
  const childIndex = targetNode.getChildIndex();
  const wasCommentNode = Node.isCommentNode(targetNode);

  if (shouldForgetTransformedNode(compilerNode, effectiveRootNode))
    targetNode.forget();
  else
    targetNode.forgetDescendants();

  insertIntoParentTextRange({
    parent,
    insertPos: rangeStart,
    newText,
    replacing: {
      textLength: rangeEnd - rangeStart,
    },
  });

  return getTransformedChildNode(parent, childIndex, rangeStart, rangeStart + newText.length, wasCommentNode);
}

function isCompilerNode(value: unknown): value is ts.Node {
  return value != null && typeof value === "object" && !Array.isArray(value) && typeof (value as ts.Node).kind === "number";
}

function wrapTransformerFactory(factory: NodeTransformerFactory<any>): ts.TransformerFactory<ts.Node> {
  if (typeof factory !== "function")
    throw new errors.InvalidOperationError("Expected each transformer factory to be a function.");

  return context => {
    const transformer = factory(context);
    if (typeof transformer === "function") {
      return node => {
        const result = transformer(node);
        if (!isCompilerNode(result))
          throw new errors.InvalidOperationError("Expected the transformer to return a node.");
        return result;
      };
    }
    if (transformer != null && typeof transformer.transformSourceFile === "function") {
      return node => {
        if (!ts.isSourceFile(node))
          throw new errors.InvalidOperationError("Cannot apply a CustomTransformerFactory to a non-SourceFile node.");
        const result = transformer.transformSourceFile(node);
        if (!isCompilerNode(result))
          throw new errors.InvalidOperationError("Expected the transformer to return a node.");
        return result;
      };
    }
    throw new errors.InvalidOperationError(
      "Expected the transformer factory to return a transformer function or CustomTransformer.",
    );
  };
}

function createEmitStateSaver() {
  const savedEmitStates: (() => void)[] = [];
  const saveEmitState = (target: ts.Node) => {
    const prevFlags = ts.getEmitFlags(target);
    savedEmitStates.push(() => {
      ts.setEmitFlags(target, prevFlags);
    });
  };
  const restoreEmitStates = () => {
    for (let i = savedEmitStates.length - 1; i >= 0; i--)
      savedEmitStates[i]();
  };
  return { saveEmitState, restoreEmitStates };
}

function suppressOuterCommentsForRange(
  node: ts.Node,
  compilerSourceFile: ts.SourceFile,
  replaceStart: number,
  replaceEnd: number,
  saveEmitState: (target: ts.Node) => void,
) {
  const nodeSourceFile = getSourceFileOfCompilerNode(node) ?? compilerSourceFile;
  if (node.kind === ts.SyntaxKind.SourceFile || nodeSourceFile !== compilerSourceFile)
    return { suppressLeading: false, suppressTrailing: false };

  // non-jsdoc leading comments before replaceStart and trailing comments after replaceEnd
  // remain in the surrounding file text, so suppress re-emitting them from the printer
  const suppressLeading = node.pos >= 0 && node.pos <= replaceStart;
  const suppressTrailing = node.end >= 0 && node.end >= replaceEnd;
  if (!suppressLeading && !suppressTrailing)
    return { suppressLeading: false, suppressTrailing: false };

  const suppressFlags = (suppressLeading ? ts.EmitFlags.NoLeadingComments : ts.EmitFlags.None)
    | (suppressTrailing ? ts.EmitFlags.NoTrailingComments : ts.EmitFlags.None);
  saveEmitState(node);
  ts.setEmitFlags(node, ts.getEmitFlags(node) | suppressFlags);

  if (suppressLeading)
    suppressMatchingLeadingComments(node, node.pos, saveEmitState);
  if (suppressTrailing)
    suppressMatchingTrailingComments(node, node.end, saveEmitState);

  return { suppressLeading, suppressTrailing };
}

function printTransformedCompilerNode(
  emitter: { printNode(node: ts.Node, options?: ts.PrintNodeOptions): string },
  compilerSourceFile: ts.SourceFile,
  node: ts.Node,
  replaceStart: number,
  replaceEnd: number,
  newLine: ts.NewLineKind,
) {
  const nodeSourceFile = getSourceFileOfCompilerNode(node) ?? compilerSourceFile;
  const printNode = (target: ts.Node, sf: ts.SourceFile) =>
    emitter.printNode(target, {
      sourceText: sf.text,
      fileName: sf.fileName,
      newLine,
    });

  if (node.kind === ts.SyntaxKind.SourceFile || nodeSourceFile !== compilerSourceFile)
    return printNode(node, nodeSourceFile);

  const localSaver = createEmitStateSaver();
  const jsDocPrefix = getLeadingJsDocPrefix(node, compilerSourceFile, replaceStart);
  const { suppressLeading, suppressTrailing } = suppressOuterCommentsForRange(
    node,
    compilerSourceFile,
    replaceStart,
    replaceEnd,
    localSaver.saveEmitState,
  );
  if (!suppressLeading && !suppressTrailing)
    return printNode(node, nodeSourceFile);

  try {
    return (suppressLeading ? jsDocPrefix : "") + printNode(node, nodeSourceFile);
  } finally {
    localSaver.restoreEmitStates();
  }
}

function getTransformedChildNode(
  parent: Node,
  childIndex: number,
  rangeStart: number,
  rangeEnd: number,
  wasCommentNode: boolean,
) {
  const children = parent._getCompilerChildren();
  const sourceFile = parent._sourceFile.compilerNode;
  if (!wasCommentNode) {
    for (let i = childIndex; i < children.length; i++) {
      const child = children[i];
      if (child.getStart(sourceFile, true) >= rangeEnd)
        break;
      if (!isComment(child) && child.end > rangeStart)
        return parent._getNodeFromCompilerNode(child);
    }
  }
  return parent._getNodeFromCompilerNodeIfExists(children[childIndex])!;
}

function getTransformNodeStart(node: ts.Node, compilerSourceFile: ts.SourceFile) {
  // leading whitespace is part of JsxText's content, and printing a SourceFile emits from pos 0
  if (node.kind === ts.SyntaxKind.JsxText || node.kind === ts.SyntaxKind.SourceFile)
    return node.pos;
  return node.getStart(compilerSourceFile, true);
}

function isTransformRemoveResult(value: unknown): value is TransformRemoveResult {
  return value === transformRemoveResult;
}

function shouldForgetTransformedNode(originalNode: ts.Node, newNode: ts.Node) {
  if (originalNode.kind === ts.SyntaxKind.SourceFile)
    return false;
  // single-member union/intersection types and zero-span templates reparse as different syntax kinds
  return originalNode.kind !== newNode.kind
    || (ts.isUnionTypeNode(newNode) || ts.isIntersectionTypeNode(newNode)) && newNode.types.length < 2
    || ts.isTemplateExpression(newNode) && newNode.templateSpans.length === 0;
}

function hasEmitAnnotations(node: ts.Node) {
  return ts.getEmitFlags(node) !== ts.EmitFlags.None
    || (ts.getSyntheticLeadingComments(node)?.length ?? 0) > 0
    || (ts.getSyntheticTrailingComments(node)?.length ?? 0) > 0;
}

function getSourceFileOfCompilerNode(node: ts.Node) {
  let current: ts.Node | undefined = ts.getOriginalNode(node);
  while (current?.parent != null)
    current = current.parent;
  return current?.kind === SyntaxKind.SourceFile ? current as ts.SourceFile : undefined;
}

function getLeadingJsDocPrefix(node: ts.Node, sourceFile: ts.SourceFile, replaceStart: number) {
  if ((ts.getEmitFlags(node) & ts.EmitFlags.NoLeadingComments) !== 0)
    return "";
  const original = ts.getOriginalNode(node);
  const originalSourceFile = getSourceFileOfCompilerNode(original);
  if (original.pos < 0 || original.end < 0 || (originalSourceFile != null && originalSourceFile !== sourceFile))
    return "";
  const startWithJsDoc = original.getStart(sourceFile, true);
  const startWithoutJsDoc = original.getStart(sourceFile, false);
  if (startWithJsDoc < startWithoutJsDoc)
    return sourceFile.text.substring(startWithJsDoc, startWithoutJsDoc);
  // synthetic nodes given a source range via ts.setTextRange carry no parsed JSDoc array,
  // so recover JSDoc text inside the replaced range directly from the source text
  if (original.pos <= replaceStart && replaceStart < startWithoutJsDoc && sourceFile.text.startsWith("/**", replaceStart))
    return sourceFile.text.substring(replaceStart, startWithoutJsDoc);
  return "";
}

function suppressMatchingLeadingComments(parent: ts.Node, outerPos: number, saveEmitState: (target: ts.Node) => void) {
  ts.forEachChild(parent, child => {
    if (child.pos === outerPos) {
      saveEmitState(child);
      ts.setEmitFlags(child, ts.getEmitFlags(child) | ts.EmitFlags.NoLeadingComments);
      suppressMatchingLeadingComments(child, outerPos, saveEmitState);
    }
  });
}

function suppressMatchingTrailingComments(parent: ts.Node, outerEnd: number, saveEmitState: (target: ts.Node) => void) {
  ts.forEachChild(parent, child => {
    if (child.end === outerEnd) {
      saveEmitState(child);
      ts.setEmitFlags(child, ts.getEmitFlags(child) | ts.EmitFlags.NoTrailingComments);
      suppressMatchingTrailingComments(child, outerEnd, saveEmitState);
    }
  });
}

function flattenVisitedNodeArrays(node: ts.Node) {
  node.forEachChild(
    () => undefined,
    nodes => {
      let hasNestedArray = false;
      for (let i = 0; i < nodes.length; i++) {
        if (Array.isArray(nodes[i])) {
          hasNestedArray = true;
          break;
        }
      }
      if (!hasNestedArray)
        return;
      const flat: ts.Node[] = [];
      for (let i = 0; i < nodes.length; i++) {
        const item = nodes[i] as ts.Node | readonly ts.Node[];
        if (ArrayUtils.isReadonlyArray(item))
          flat.push(...item);
        else
          flat.push(item);
      }
      const mutable = nodes as unknown as ts.Node[];
      mutable.length = 0;
      mutable.push(...flat);
    },
  );
}

function isNodeArrayChild(parent: ts.Node, child: ts.Node) {
  return parent.forEachChild(
    () => undefined,
    nodes => (nodes as readonly ts.Node[]).includes(child) ? true : undefined,
  ) === true;
}

function adaptChildListResult(
  parentContext: { originalNode: ts.Node; hasMultiNodeListChild: boolean },
  originalChild: ts.Node,
  resultNodes: readonly ts.Node[],
): ts.Node | readonly ts.Node[] | undefined {
  const parent = parentContext.originalNode;
  if (isNodeArrayChild(parent, originalChild)) {
    if (resultNodes.length === 0)
      return undefined;
    parentContext.hasMultiNodeListChild = true;
    return resultNodes;
  }

  if (ts.isIfStatement(parent)) {
    if (parent.thenStatement === originalChild) {
      return resultNodes.length === 0
        ? ts.factory.createBlock([], false)
        : ts.factory.createBlock(resultNodes as ts.Statement[], true);
    }
    if (parent.elseStatement === originalChild) {
      return resultNodes.length === 0
        ? undefined
        : ts.factory.createBlock(resultNodes as ts.Statement[], true);
    }
  } else if (isSingleStatementParent(parent) && parent.statement === originalChild) {
    return resultNodes.length === 0
      ? ts.factory.createBlock([], false)
      : ts.factory.createBlock(resultNodes as ts.Statement[], true);
  }

  if (resultNodes.length > 1)
    throw new errors.InvalidOperationError("Cannot replace a single-node child with multiple nodes.");

  if (isOptionalSingleNodeChild(parent, originalChild))
    return undefined;

  throw new errors.InvalidOperationError("Cannot remove a required child node.");
}

function isSingleStatementParent(node: ts.Node): node is
  | ts.DoStatement
  | ts.WhileStatement
  | ts.ForStatement
  | ts.ForInStatement
  | ts.ForOfStatement
  | ts.WithStatement
  | ts.LabeledStatement
{
  switch (node.kind) {
    case SyntaxKind.DoStatement:
    case SyntaxKind.WhileStatement:
    case SyntaxKind.ForStatement:
    case SyntaxKind.ForInStatement:
    case SyntaxKind.ForOfStatement:
    case SyntaxKind.WithStatement:
    case SyntaxKind.LabeledStatement:
      return true;
    default:
      return false;
  }
}

const optionalSingleNodeChildProps: Partial<Record<SyntaxKind, readonly string[]>> = {
  [SyntaxKind.IfStatement]: ["elseStatement"],
  [SyntaxKind.ForStatement]: ["initializer", "condition", "incrementor"],
  [SyntaxKind.ForInStatement]: ["awaitModifier"],
  [SyntaxKind.ForOfStatement]: ["awaitModifier"],
  [SyntaxKind.BreakStatement]: ["label"],
  [SyntaxKind.ContinueStatement]: ["label"],
  [SyntaxKind.ReturnStatement]: ["expression"],
  [SyntaxKind.TryStatement]: ["catchClause", "finallyBlock"],
  [SyntaxKind.CatchClause]: ["variableDeclaration"],
  [SyntaxKind.VariableDeclaration]: ["exclamationToken", "type", "initializer"],
  [SyntaxKind.Parameter]: ["dotDotDotToken", "questionToken", "type", "initializer"],
  [SyntaxKind.BindingElement]: ["dotDotDotToken", "propertyName", "initializer"],
  [SyntaxKind.FunctionDeclaration]: ["asteriskToken", "name", "type", "body"],
  [SyntaxKind.ClassDeclaration]: ["name"],
  [SyntaxKind.ClassExpression]: ["name"],
  [SyntaxKind.EnumMember]: ["initializer"],
  [SyntaxKind.ImportDeclaration]: ["importClause", "attributes"],
  [SyntaxKind.ImportClause]: ["name", "namedBindings"],
  [SyntaxKind.ImportSpecifier]: ["propertyName"],
  [SyntaxKind.ExportDeclaration]: ["exportClause", "moduleSpecifier", "attributes"],
  [SyntaxKind.ExportSpecifier]: ["propertyName"],
  [SyntaxKind.ExportAssignment]: ["type"],
  [SyntaxKind.CallSignature]: ["type"],
  [SyntaxKind.ConstructSignature]: ["type"],
  [SyntaxKind.Constructor]: ["type", "body"],
  [SyntaxKind.GetAccessor]: ["type", "body"],
  [SyntaxKind.SetAccessor]: ["type", "body"],
  [SyntaxKind.IndexSignature]: ["type"],
  [SyntaxKind.MethodSignature]: ["postfixToken", "questionToken", "type"],
  [SyntaxKind.MethodDeclaration]: ["asteriskToken", "postfixToken", "questionToken", "type", "body"],
  [SyntaxKind.PropertySignature]: ["postfixToken", "questionToken", "type", "initializer"],
  [SyntaxKind.PropertyDeclaration]: ["postfixToken", "questionToken", "exclamationToken", "type", "initializer"],
  [SyntaxKind.BinaryExpression]: ["type"],
  [SyntaxKind.YieldExpression]: ["asteriskToken", "expression"],
  [SyntaxKind.ArrowFunction]: ["type"],
  [SyntaxKind.FunctionExpression]: ["asteriskToken", "name", "type"],
  [SyntaxKind.PropertyAccessExpression]: ["questionDotToken"],
  [SyntaxKind.ElementAccessExpression]: ["questionDotToken"],
  [SyntaxKind.CallExpression]: ["questionDotToken"],
  [SyntaxKind.TaggedTemplateExpression]: ["questionDotToken"],
  [SyntaxKind.PropertyAssignment]: ["postfixToken", "type"],
  [SyntaxKind.ShorthandPropertyAssignment]: ["postfixToken", "type", "equalsToken", "objectAssignmentInitializer"],
  [SyntaxKind.TypePredicate]: ["assertsModifier", "type"],
  [SyntaxKind.MappedType]: ["readonlyToken", "nameType", "questionToken", "type"],
  [SyntaxKind.NamedTupleMember]: ["dotDotDotToken", "questionToken"],
  [SyntaxKind.JsxAttribute]: ["initializer"],
  [SyntaxKind.JsxExpression]: ["dotDotDotToken", "expression"],
  [SyntaxKind.ModuleDeclaration]: ["attributes", "body"],
  [SyntaxKind.ImportType]: ["attributes", "qualifier"],
  [SyntaxKind.TypeParameter]: ["constraint", "expression", "defaultType"],
  [SyntaxKind.JSDocTemplateTag]: ["constraint"],
  [SyntaxKind.JSDocReturnTag]: ["typeExpression"],
  [SyntaxKind.JSDocSeeTag]: ["nameExpression"],
  [SyntaxKind.JSDocThrowsTag]: ["typeExpression"],
  [SyntaxKind.JSDocImportTag]: ["importClause", "attributes"],
  [SyntaxKind.JSDocCallbackTag]: ["name"],
  [SyntaxKind.JSDocTypedefTag]: ["typeExpression", "name"],
  [SyntaxKind.JSDocLink]: ["name"],
  [SyntaxKind.JSDocLinkPlain]: ["name"],
  [SyntaxKind.JSDocLinkCode]: ["name"],
  [SyntaxKind.JSDocParameterTag]: ["typeExpression"],
  [SyntaxKind.JSDocPropertyTag]: ["typeExpression"],
};

function isOptionalSingleNodeChild(parent: ts.Node, child: ts.Node) {
  const props = optionalSingleNodeChildProps[parent.kind];
  if (props == null)
    return false;
  const record = parent as unknown as Record<string, unknown>;
  return props.some(prop => record[prop] === child);
}

function isDelimiterlessListChild(parent: ts.Node, child: ts.Node) {
  if (
    ts.isSourceFile(parent)
    || ts.isBlock(parent)
    || ts.isModuleBlock(parent)
    || ts.isCaseClause(parent)
    || ts.isDefaultClause(parent)
  ) {
    return (parent.statements as readonly ts.Node[]).includes(child);
  }
  if (ts.isClassLike(parent) || ts.isInterfaceDeclaration(parent) || ts.isTypeLiteralNode(parent))
    return (parent.members as readonly ts.Node[]).includes(child);
  if (ts.isCaseBlock(parent))
    return (parent.clauses as readonly ts.Node[]).includes(child);
  if (ts.isJsxElement(parent) || ts.isJsxFragment(parent))
    return (parent.children as readonly ts.Node[]).includes(child);
  return false;
}

function canMergeDelimiterlessRemoval(
  text: string,
  prevStart: number,
  prevEnd: number,
  nodeStart: number,
  nodeEnd: number,
  rangeStart: number,
  maxEnd: number,
) {
  if (!isOnlyWhitespaceInRange(text, prevEnd, nodeStart))
    return false;
  // always merge removals on the same line
  if (!hasNewLineBetween(text, prevStart, nodeStart))
    return true;
  // across lines, only merge when the combined span covers whole lines
  const prevHorizStart = skipHorizontalWhitespaceBackwards(text, prevStart, rangeStart);
  const prevStartsAloneOnLine = prevHorizStart === rangeStart || getPosBeforeNewLine(text, prevHorizStart, rangeStart) != null;
  if (!prevStartsAloneOnLine)
    return false;
  const nextHorizEnd = skipHorizontalWhitespaceForwards(text, nodeEnd, maxEnd);
  return nextHorizEnd === maxEnd || getPosAfterNewLine(text, nextHorizEnd, maxEnd) != null;
}

function getDelimiterlessRemovalRange(
  text: string,
  spanStart: number,
  spanEnd: number,
  minStart: number,
  rangeStart: number,
  maxEnd: number,
): [number, number] {
  const horizStart = skipHorizontalWhitespaceBackwards(text, spanStart, minStart);
  const horizEnd = skipHorizontalWhitespaceForwards(text, spanEnd, maxEnd);
  const isAloneBeforeOnLine = horizStart === rangeStart || getPosBeforeNewLine(text, horizStart, rangeStart) != null;
  const afterNewLineEnd = getPosAfterNewLine(text, horizEnd, maxEnd);
  const isAloneAfterOnLine = horizEnd === maxEnd || afterNewLineEnd != null;

  if (isAloneBeforeOnLine && isAloneAfterOnLine) {
    if (afterNewLineEnd != null) {
      let removalStart = horizStart;
      let removalEnd = afterNewLineEnd;
      const followingBlankLineEnd = getFollowingBlankLineEnd(text, removalEnd, maxEnd);
      if (
        followingBlankLineEnd != null
        && (
          removalStart === rangeStart
          || getPrecedingBlankLineStart(text, removalStart, minStart, rangeStart) != null
          || isPrecededByOpeningBraceLine(text, removalStart, rangeStart)
        )
      ) {
        removalEnd = followingBlankLineEnd;
      } else if (followingBlankLineEnd == null && isFollowedByClosingBraceOrEnd(text, removalEnd, maxEnd)) {
        let blankStart = getPrecedingBlankLineStart(text, removalStart, minStart, rangeStart);
        while (blankStart != null) {
          removalStart = blankStart;
          blankStart = getPrecedingBlankLineStart(text, removalStart, minStart, rangeStart);
        }
      }
      return [removalStart, removalEnd];
    }

    // at end of range without trailing newline: consume preceding blank lines and line break
    let removalStart = horizStart;
    let blankStart = getPrecedingBlankLineStart(text, removalStart, minStart, rangeStart);
    while (blankStart != null) {
      removalStart = blankStart;
      blankStart = getPrecedingBlankLineStart(text, removalStart, minStart, rangeStart);
    }
    const beforeNewLine = getPosBeforeNewLine(text, removalStart, minStart);
    if (beforeNewLine != null)
      removalStart = beforeNewLine;
    return [removalStart, horizEnd];
  }

  if (
    horizStart > minStart
    && text.charCodeAt(horizStart - 1) === CharCodes.OPEN_BRACE
    && horizEnd < maxEnd
    && text.charCodeAt(horizEnd) === CharCodes.CLOSE_BRACE
  ) {
    return [horizStart, horizEnd];
  }

  if (isAloneAfterOnLine)
    return [horizStart, horizEnd];

  if (horizEnd > spanEnd && text.charCodeAt(horizEnd) !== CharCodes.CLOSE_BRACE)
    return [spanStart, horizEnd];

  if (horizStart < spanStart)
    return [horizStart, spanEnd];

  return [spanStart, spanEnd];
}

function getJsxTextContentRange(text: string, pos: number, end: number): [number, number] | undefined {
  let contentStart = -1;
  for (let i = pos; i < end; i++) {
    if (!isWhitespaceCharCode(text.charCodeAt(i))) {
      contentStart = i;
      break;
    }
  }
  if (contentStart === -1)
    return undefined;

  let contentEnd = contentStart + 1;
  for (let i = end - 1; i > contentStart; i--) {
    if (!isWhitespaceCharCode(text.charCodeAt(i))) {
      contentEnd = i + 1;
      break;
    }
  }

  return [contentStart, contentEnd];
}

function getJsxChildRemovalRange(
  text: string,
  spanStart: number,
  spanEnd: number,
  minStart: number,
  syntaxListStart: number,
  syntaxListEnd: number,
): [number, number] {
  const leadingSpacesStart = skipHorizontalWhitespaceBackwards(text, spanStart, minStart);
  const trailingSpacesEnd = skipHorizontalWhitespaceForwards(text, spanEnd, syntaxListEnd);

  const precedingNewLineStart = getPosBeforeNewLine(text, leadingSpacesStart, minStart);
  const followingNewLineEnd = getPosAfterNewLine(text, trailingSpacesEnd, syntaxListEnd);

  const isAfterOpeningTag = leadingSpacesStart === syntaxListStart;
  const isBeforeClosingTag = trailingSpacesEnd === syntaxListEnd;

  if (precedingNewLineStart != null) {
    if (followingNewLineEnd != null || isBeforeClosingTag) {
      let removalStart = precedingNewLineStart;
      let removalEnd = trailingSpacesEnd;

      if (followingNewLineEnd != null) {
        const hasContentBefore = !isOnlyWhitespaceInRange(text, syntaxListStart, removalStart);
        const hasContentAfter = !isOnlyWhitespaceInRange(text, followingNewLineEnd, syntaxListEnd);
        if (!hasContentBefore)
          removalEnd = skipJsxBlankLinesForward(text, removalEnd, syntaxListEnd);
        if (!hasContentAfter)
          removalStart = skipJsxBlankLinesBackward(text, removalStart, minStart);
        else if (hasContentBefore && hasJsxBlankLineBefore(text, removalStart, syntaxListStart))
          removalEnd = skipJsxBlankLinesForward(text, removalEnd, syntaxListEnd);
      } else {
        removalStart = skipJsxBlankLinesBackward(text, removalStart, minStart);
      }

      return [removalStart, removalEnd];
    }

    return [spanStart, trailingSpacesEnd];
  }

  if (isAfterOpeningTag) {
    if (followingNewLineEnd != null) {
      const removalEnd = skipJsxBlankLinesForward(text, trailingSpacesEnd, syntaxListEnd);
      return [leadingSpacesStart, removalEnd];
    }

    if (isBeforeClosingTag)
      return [leadingSpacesStart, trailingSpacesEnd];

    return [spanStart, trailingSpacesEnd];
  }

  if (followingNewLineEnd != null)
    return [leadingSpacesStart, trailingSpacesEnd];

  if (isBeforeClosingTag)
    return [leadingSpacesStart, spanEnd];

  if (leadingSpacesStart < spanStart && trailingSpacesEnd > spanEnd)
    return [leadingSpacesStart, spanEnd];

  return [spanStart, spanEnd];
}

function hasJsxBlankLineBefore(text: string, newLinePos: number, minPos: number) {
  const lineStart = skipHorizontalWhitespaceBackwards(text, newLinePos, minPos);
  return getPosBeforeNewLine(text, lineStart, minPos) != null;
}

function skipJsxBlankLinesBackward(text: string, newLinePos: number, minPos: number) {
  let pos = newLinePos;
  while (true) {
    const lineStart = skipHorizontalWhitespaceBackwards(text, pos, minPos);
    const prevNewLineStart = getPosBeforeNewLine(text, lineStart, minPos);
    if (prevNewLineStart == null)
      return pos;
    pos = prevNewLineStart;
  }
}

function skipJsxBlankLinesForward(text: string, newLinePos: number, maxPos: number) {
  let pos = newLinePos;
  while (true) {
    const afterNewLine = getPosAfterNewLine(text, pos, maxPos);
    if (afterNewLine == null)
      return pos;
    const nextNonSpace = skipHorizontalWhitespaceForwards(text, afterNewLine, maxPos);
    if (getPosAfterNewLine(text, nextNonSpace, maxPos) == null)
      return pos;
    pos = nextNonSpace;
  }
}

function isOnlyWhitespaceInRange(text: string, start: number, end: number) {
  for (let i = start; i < end; i++) {
    if (!isWhitespaceCharCode(text.charCodeAt(i)))
      return false;
  }
  return true;
}

function isWhitespaceCharCode(charCode: number) {
  return isHorizontalWhitespace(charCode) || charCode === CharCodes.NEWLINE || charCode === CharCodes.CARRIAGE_RETURN;
}

function hasNewLineBetween(text: string, start: number, end: number) {
  for (let i = start; i < end; i++) {
    const code = text.charCodeAt(i);
    if (code === CharCodes.NEWLINE || code === CharCodes.CARRIAGE_RETURN)
      return true;
  }
  return false;
}

function skipHorizontalWhitespaceBackwards(text: string, pos: number, minStart: number) {
  while (pos > minStart && isHorizontalWhitespace(text.charCodeAt(pos - 1)))
    pos--;
  return pos;
}

function skipHorizontalWhitespaceForwards(text: string, pos: number, maxEnd: number) {
  while (pos < maxEnd && isHorizontalWhitespace(text.charCodeAt(pos)))
    pos++;
  return pos;
}

function isHorizontalWhitespace(charCode: number) {
  return charCode === CharCodes.SPACE || charCode === CharCodes.TAB;
}

function getPosAfterNewLine(text: string, pos: number, maxEnd: number): number | undefined {
  if (pos < maxEnd) {
    if (text.charCodeAt(pos) === CharCodes.CARRIAGE_RETURN)
      return pos + 1 < maxEnd && text.charCodeAt(pos + 1) === CharCodes.NEWLINE ? pos + 2 : pos + 1;
    if (text.charCodeAt(pos) === CharCodes.NEWLINE)
      return pos + 1;
  }
  return undefined;
}

function getPosBeforeNewLine(text: string, pos: number, minStart: number): number | undefined {
  if (pos > minStart) {
    if (text.charCodeAt(pos - 1) === CharCodes.NEWLINE)
      return pos - 2 >= minStart && text.charCodeAt(pos - 2) === CharCodes.CARRIAGE_RETURN ? pos - 2 : pos - 1;
    if (text.charCodeAt(pos - 1) === CharCodes.CARRIAGE_RETURN)
      return pos - 1;
  }
  return undefined;
}

function getFollowingBlankLineEnd(text: string, pos: number, maxEnd: number): number | undefined {
  const horizEnd = skipHorizontalWhitespaceForwards(text, pos, maxEnd);
  return getPosAfterNewLine(text, horizEnd, maxEnd);
}

function getPrecedingBlankLineStart(text: string, pos: number, minStart: number, rangeStart: number): number | undefined {
  const beforeNewLine = getPosBeforeNewLine(text, pos, minStart);
  if (beforeNewLine == null)
    return undefined;
  const lineStart = skipHorizontalWhitespaceBackwards(text, beforeNewLine, rangeStart);
  if (lineStart < minStart)
    return undefined;
  if (lineStart === rangeStart || getPosBeforeNewLine(text, lineStart, rangeStart) != null)
    return lineStart;
  return undefined;
}

function isPrecededByOpeningBraceLine(text: string, pos: number, rangeStart: number) {
  const beforeNewLine = getPosBeforeNewLine(text, pos, rangeStart);
  if (beforeNewLine == null)
    return false;
  const trimmedEnd = skipHorizontalWhitespaceBackwards(text, beforeNewLine, rangeStart);
  return trimmedEnd > rangeStart && text.charCodeAt(trimmedEnd - 1) === CharCodes.OPEN_BRACE;
}

function isFollowedByClosingBraceOrEnd(text: string, pos: number, maxEnd: number) {
  const nextNonHoriz = skipHorizontalWhitespaceForwards(text, pos, maxEnd);
  return nextNonHoriz === maxEnd || text.charCodeAt(nextNonHoriz) === CharCodes.CLOSE_BRACE;
}
