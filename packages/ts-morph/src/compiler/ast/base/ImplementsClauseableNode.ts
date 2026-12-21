import { errors, SyntaxKind, ts } from "@ts-morph/common";
import { getNodesToReturn, insertIntoCommaSeparatedNodes, insertIntoParentTextRange, verifyAndGetIndex } from "../../../manipulation";
import { CommaSeparatedStructuresPrinter, StringStructurePrinter } from "../../../structurePrinters";
import { ImplementsClauseableNodeStructure } from "../../../structures";
import { Constructor, WriterFunction } from "../../../types";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { Node } from "../common";
import { ExpressionWithTypeArguments } from "../type/ExpressionWithTypeArguments";
import { HeritageClauseableNode } from "./HeritageClauseableNode";

export type ImplementsClauseableNodeExtensionType = Node & HeritageClauseableNode;

export interface ImplementsClauseableNode {
  /**
   * Gets the implements clauses.
   */
  getImplements(): ExpressionWithTypeArguments[];
  /**
   * Adds an implements clause.
   * @param text - Text to add for the implements clause.
   */
  addImplements(text: string): ExpressionWithTypeArguments;
  /**
   * Adds multiple implements clauses.
   * @param text - Texts to add for the implements clause.
   */
  addImplements(text: ReadonlyArray<string | WriterFunction> | WriterFunction): ExpressionWithTypeArguments[];
  /**
   * Inserts an implements clause.
   * @param text - Text to insert for the implements clause.
   */
  insertImplements(index: number, texts: ReadonlyArray<string | WriterFunction> | WriterFunction): ExpressionWithTypeArguments[];
  /**
   * Inserts multiple implements clauses.
   * @param text - Texts to insert for the implements clause.
   */
  insertImplements(index: number, text: string): ExpressionWithTypeArguments;
  /**
   * Removes the implements at the specified index.
   * @param index - Index to remove.
   */
  removeImplements(index: number): this;
  /**
   * Removes the specified implements.
   * @param implementsNode - Node of the implements to remove.
   */
  removeImplements(implementsNode: ExpressionWithTypeArguments): this;
}

export function ImplementsClauseableNode<T extends Constructor<ImplementsClauseableNodeExtensionType>>(Base: T): Constructor<ImplementsClauseableNode> & T {
  return class extends Base implements ImplementsClauseableNode {
    getImplements(): ExpressionWithTypeArguments[] {
      const types = getImplementsCompilerTypes(this.compilerNode);
      if (types == null || types.length === 0)
        return [];
      const compilerFactory = this._context.compilerFactory;
      const sourceFile = this._sourceFile;
      const result = new Array<ExpressionWithTypeArguments>(types.length);
      for (let i = 0; i < types.length; i++)
        result[i] = compilerFactory.getNodeFromCompilerNode(types[i], sourceFile);
      return result;
    }

    addImplements(text: ReadonlyArray<string | WriterFunction> | WriterFunction): ExpressionWithTypeArguments[];
    addImplements(text: string): ExpressionWithTypeArguments;
    addImplements(text: string | ReadonlyArray<string | WriterFunction> | WriterFunction): ExpressionWithTypeArguments | ExpressionWithTypeArguments[] {
      return this.insertImplements(getImplementsCompilerTypes(this.compilerNode)?.length ?? 0, text as any);
    }

    insertImplements(index: number, text: ReadonlyArray<string | WriterFunction> | WriterFunction): ExpressionWithTypeArguments[];
    insertImplements(index: number, text: string): ExpressionWithTypeArguments;
    insertImplements(index: number, texts: string | ReadonlyArray<string | WriterFunction> | WriterFunction):
      | ExpressionWithTypeArguments
      | ExpressionWithTypeArguments[]
    {
      const originalImplements = this.getImplements();
      const wasStringInput = typeof texts === "string";

      if (typeof texts === "string") {
        errors.throwIfWhitespaceOrNotString(texts, "texts");
        texts = [texts];
      } else if (texts.length === 0) {
        return [];
      }

      const writer = this._getWriterWithQueuedChildIndentation();
      const structurePrinter = new CommaSeparatedStructuresPrinter<string>(new StringStructurePrinter());

      structurePrinter.printText(writer, texts);

      const heritageClauses = this.getHeritageClauses();
      index = verifyAndGetIndex(index, originalImplements.length);

      if (originalImplements.length > 0) {
        const implementsClause = this.getHeritageClauseByKindOrThrow(SyntaxKind.ImplementsKeyword);
        insertIntoCommaSeparatedNodes({
          parent: implementsClause.getFirstChildByKindOrThrow(SyntaxKind.SyntaxList),
          currentNodes: originalImplements,
          insertIndex: index,
          newText: writer.toString(),
          useTrailingCommas: false,
        });
      } else {
        const openBraceToken = this.getFirstChildByKindOrThrow(SyntaxKind.OpenBraceToken);
        const openBraceStart = openBraceToken.getStart();
        const isLastSpace = /\s/.test(this.getSourceFile().getFullText()[openBraceStart - 1]);
        let insertText = `implements ${writer.toString()} `;
        if (!isLastSpace)
          insertText = " " + insertText;

        // assumes there can only be another extends heritage clause
        insertIntoParentTextRange({
          parent: heritageClauses.length === 0 ? this : heritageClauses[0].getParentSyntaxListOrThrow(),
          insertPos: openBraceStart,
          newText: insertText,
        });
      }

      const newImplements = this.getImplements();
      return wasStringInput ? newImplements[index] : getNodesToReturn(originalImplements, newImplements, index, false);
    }

    removeImplements(index: number): this;
    removeImplements(implementsNode: ExpressionWithTypeArguments): this;
    removeImplements(implementsNodeOrIndex: ExpressionWithTypeArguments | number) {
      const implementsClause = this.getHeritageClauseByKind(SyntaxKind.ImplementsKeyword);
      if (implementsClause == null)
        throw new errors.InvalidOperationError("Cannot remove an implements when none exist.");

      implementsClause.removeExpression(implementsNodeOrIndex);
      return this;
    }

    set(structure: Partial<ImplementsClauseableNodeStructure>) {
      callBaseSet(Base.prototype, this, structure);

      if (structure.implements != null) {
        this.getImplements().forEach(expr => this.removeImplements(expr));
        this.addImplements(structure.implements);
      }

      return this;
    }

    getStructure() {
      const types = getImplementsCompilerTypes(this.compilerNode);
      const sourceFile = this._sourceFile.compilerNode;
      const implementsTexts: string[] = types == null || types.length === 0 ? [] : new Array(types.length);
      if (types != null) {
        for (let i = 0; i < types.length; i++)
          implementsTexts[i] = sourceFile.text.substring(types[i].getStart(sourceFile), types[i].end);
      }
      return callBaseGetStructure<ImplementsClauseableNodeStructure>(Base.prototype, this, {
        implements: implementsTexts,
      });
    }
  };
}

function getImplementsCompilerTypes(node: ts.Node) {
  const heritageClauses = (node as ts.Node & { heritageClauses?: ts.NodeArray<ts.HeritageClause> }).heritageClauses;
  if (heritageClauses != null) {
    for (let i = 0; i < heritageClauses.length; i++) {
      if (heritageClauses[i].token === SyntaxKind.ImplementsKeyword)
        return heritageClauses[i].types;
    }
  }
  return undefined;
}
