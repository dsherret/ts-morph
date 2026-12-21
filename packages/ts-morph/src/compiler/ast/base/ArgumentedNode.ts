import { ArrayUtils, errors, SyntaxKind, ts } from "@ts-morph/common";
import {
  getNodesToReturn,
  insertIntoCommaSeparatedNodes,
  insertIntoParentTextRange,
  removeCommaSeparatedChild,
  verifyAndGetIndex,
} from "../../../manipulation";
import { Constructor, WriterFunction } from "../../../types";
import { printTextFromStringOrWriter } from "../../../utils";
import { Node } from "../common";

export type ArgumentedNodeExtensionType = Node<ts.Node & { arguments?: ts.NodeArray<ts.Node> }>;

export interface ArgumentedNode {
  /**
   * Gets all the arguments of the node.
   */
  getArguments(): Node[];
  /**
   * Adds an argument.
   * @param argumentText - Argument text to add.
   */
  addArgument(argumentText: string | WriterFunction): Node;
  /**
   * Adds arguments.
   * @param argumentTexts - Argument texts to add.
   */
  addArguments(argumentTexts: ReadonlyArray<string | WriterFunction> | WriterFunction): Node[];
  /**
   * Inserts an argument.
   * @param index - Child index to insert at.
   * @param argumentText - Argument text to insert.
   */
  insertArgument(index: number, argumentText: string | WriterFunction): Node;
  /**
   * Inserts arguments.
   * @param index - Child index to insert at.
   * @param argumentTexts - Argument texts to insert.
   */
  insertArguments(index: number, argumentTexts: ReadonlyArray<string | WriterFunction> | WriterFunction): Node[];
  /**
   * Removes an argument.
   * @param arg - Argument to remove.
   */
  removeArgument(arg: Node): this;
  /**
   * Removes an argument.
   * @param index - Index to remove.
   */
  removeArgument(index: number): this;
  /**
   * @internal
   */
  removeArgument(argOrIndex: Node | number): this;
}

export function ArgumentedNode<T extends Constructor<ArgumentedNodeExtensionType>>(Base: T): Constructor<ArgumentedNode> & T {
  return class extends Base implements ArgumentedNode {
    getArguments() {
      const args = this.compilerNode.arguments;
      if (args == null || args.length === 0)
        return [];
      const compilerFactory = this._context.compilerFactory;
      const sourceFile = this._sourceFile;
      const result = new Array<Node>(args.length);
      for (let i = 0; i < args.length; i++)
        result[i] = compilerFactory.getNodeFromCompilerNode(args[i], sourceFile);
      return result;
    }

    addArgument(argumentText: string | WriterFunction) {
      return this.addArguments([argumentText])[0];
    }

    addArguments(argumentTexts: ReadonlyArray<string | WriterFunction> | WriterFunction) {
      return this.insertArguments(this.compilerNode.arguments?.length ?? 0, argumentTexts);
    }

    insertArgument(index: number, argumentText: string | WriterFunction) {
      return this.insertArguments(index, [argumentText])[0];
    }

    insertArguments(index: number, argumentTexts: ReadonlyArray<string | WriterFunction> | WriterFunction) {
      if (argumentTexts instanceof Function)
        argumentTexts = [argumentTexts];

      if (ArrayUtils.isNullOrEmpty(argumentTexts))
        return [];

      this._addParensIfNecessary();

      const originalArgs = this.getArguments();
      index = verifyAndGetIndex(index, originalArgs.length);

      const writer = this._getWriterWithQueuedChildIndentation();
      for (let i = 0; i < argumentTexts.length; i++) {
        writer.conditionalWrite(i > 0, ", ");
        printTextFromStringOrWriter(writer, argumentTexts[i]);
      }

      insertIntoCommaSeparatedNodes({
        parent: this.getFirstChildByKindOrThrow(SyntaxKind.OpenParenToken).getNextSiblingIfKindOrThrow(SyntaxKind.SyntaxList),
        currentNodes: originalArgs,
        insertIndex: index,
        newText: writer.toString(),
        useTrailingCommas: false,
      });

      return getNodesToReturn(originalArgs, this.getArguments(), index, false);
    }

    removeArgument(arg: Node): this;
    removeArgument(index: number): this;
    removeArgument(argOrIndex: Node | number): this {
      const compilerArgs = this.compilerNode.arguments;
      if (compilerArgs == null || compilerArgs.length === 0)
        throw new errors.InvalidOperationError("Cannot remove an argument when none exist.");
      const argToRemove = typeof argOrIndex === "number"
        ? this._getNodeFromCompilerNode(compilerArgs[verifyAndGetIndex(argOrIndex, compilerArgs.length - 1)])
        : argOrIndex;

      removeCommaSeparatedChild(argToRemove);

      return this;
    }

    private _addParensIfNecessary() {
      const end = this.getEnd();
      if (end <= this.getPos() || this._sourceFile.getFullText().charCodeAt(end - 1) !== CLOSE_PAREN) {
        insertIntoParentTextRange({
          insertPos: end,
          newText: "()",
          parent: this,
        });
      }
    }
  };
}

const CLOSE_PAREN = ")".charCodeAt(0);
