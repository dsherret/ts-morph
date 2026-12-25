import { ArrayUtils, StringUtils, ts } from "@ts-morph/common";
import {
  getEndIndexFromArray,
  getNodesToReturn,
  getPosAtStartOfLineOrNonWhitespace,
  insertIntoParentTextRange,
  verifyAndGetIndex,
} from "../../../manipulation";
import { JSDocableNodeStructure, JSDocStructure, OptionalKind } from "../../../structures";
import { Constructor } from "../../../types";
import { WriterFunction } from "../../../types";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { Node } from "../common";
import { JSDoc } from "../doc/JSDoc";

export type JSDocableNodeExtensionType = Node<ts.Node>;

export interface JSDocableNode {
  /**
   * Gets the JS doc nodes.
   */
  getJsDocs(): JSDoc[];
  /**
   * Adds a JS doc.
   * @param structure - Structure to add.
   */
  addJsDoc(structure: OptionalKind<JSDocStructure> | string | WriterFunction): JSDoc;
  /**
   * Adds JS docs.
   * @param structures - Structures to add.
   */
  addJsDocs(structures: ReadonlyArray<OptionalKind<JSDocStructure> | string | WriterFunction>): JSDoc[];
  /**
   * Inserts a JS doc.
   * @param index - Child index to insert at.
   * @param structure - Structure to insert.
   */
  insertJsDoc(index: number, structure: OptionalKind<JSDocStructure> | string | WriterFunction): JSDoc;
  /**
   * Inserts JS docs.
   * @param index - Child index to insert at.
   * @param structures - Structures to insert.
   */
  insertJsDocs(index: number, structures: ReadonlyArray<OptionalKind<JSDocStructure> | string | WriterFunction>): JSDoc[];
}

export function JSDocableNode<T extends Constructor<JSDocableNodeExtensionType>>(Base: T): Constructor<JSDocableNode> & T {
  return class extends Base implements JSDocableNode {
    getJsDocs(): JSDoc[] {
      // tsgo types `jsDoc` as plain nodes on every node, but only JS doc nodes are ever stored there
      const nodes = this.compilerNode.jsDoc as readonly ts.JSDoc[] | undefined;
      if (nodes == null || nodes.length === 0)
        return [];
      const compilerFactory = this._context.compilerFactory;
      const sourceFile = this._sourceFile;
      const result = new Array<JSDoc>(nodes.length);
      for (let i = 0; i < nodes.length; i++)
        result[i] = compilerFactory.getNodeFromCompilerNode(nodes[i], sourceFile);
      return result;
    }

    addJsDoc(structure: OptionalKind<JSDocStructure> | string | WriterFunction) {
      return this.addJsDocs([structure])[0];
    }

    addJsDocs(structures: ReadonlyArray<OptionalKind<JSDocStructure> | string | WriterFunction>) {
      return this.insertJsDocs(getEndIndexFromArray(this.compilerNode.jsDoc), structures);
    }

    insertJsDoc(index: number, structure: OptionalKind<JSDocStructure> | string | WriterFunction) {
      return this.insertJsDocs(index, [structure])[0];
    }

    insertJsDocs(index: number, structures: ReadonlyArray<OptionalKind<JSDocStructure> | string | WriterFunction>) {
      if (ArrayUtils.isNullOrEmpty(structures))
        return [];

      const nodes = this.getJsDocs();
      index = verifyAndGetIndex(index, nodes.length);

      const fullText = this._sourceFile.getFullText();
      const targetPos = index === nodes.length ? this.getStart() : nodes[index].getStart();
      const lineStartOrNonWhitespacePos = getPosAtStartOfLineOrNonWhitespace(fullText, targetPos);
      const isFirstOnLine = lineStartOrNonWhitespacePos === 0
        || fullText[lineStartOrNonWhitespacePos - 1] === "\n"
        || fullText[lineStartOrNonWhitespacePos - 1] === "\r";
      const insertPos = isFirstOnLine ? targetPos : Math.max(this.getPos(), lineStartOrNonWhitespacePos);
      const replacingLength = targetPos - insertPos;

      const writer = this._getWriter();
      if (isFirstOnLine)
        writer.queueIndentationLevel(this.getIndentationLevel());
      else {
        writer.newLine();
        writer.setIndentationLevel(getInlineIndentationLevel(this, fullText, targetPos));
      }

      const structurePrinter = this._context.structurePrinterFactory.forJSDoc();
      structurePrinter.printDocs(writer, structures);
      writer.write(""); // final indentation

      insertIntoParentTextRange({
        insertPos,
        parent: this,
        newText: writer.toString(),
        replacing: replacingLength > 0 ? { textLength: replacingLength } : undefined,
      });

      return getNodesToReturn(nodes, this.getJsDocs(), index, false);
    }

    set(structure: Partial<JSDocableNodeStructure>) {
      callBaseSet(Base.prototype, this, structure);

      if (structure.docs != null) {
        this.getJsDocs().forEach(doc => doc.remove());
        this.addJsDocs(structure.docs);
      }

      return this;
    }

    getStructure() {
      const compilerJsDocs = this.compilerNode.jsDoc as readonly ts.JSDoc[] | undefined;
      const docs: JSDocStructure[] = compilerJsDocs == null || compilerJsDocs.length === 0
        ? []
        : new Array(compilerJsDocs.length);
      if (compilerJsDocs != null) {
        for (let i = 0; i < compilerJsDocs.length; i++)
          docs[i] = this._getNodeFromCompilerNode(compilerJsDocs[i]).getStructure();
      }
      return callBaseGetStructure<JSDocableNodeStructure>(Base.prototype, this, {
        docs,
      });
    }
  };
}

function getInlineIndentationLevel(node: Node, fullText: string, pos: number) {
  const indentationLevel = node.getIndentationLevel();
  const lineStart = StringUtils.getLineStartFromPos(fullText, pos);
  const sourceFile = node._sourceFile.compilerNode;

  // find the outermost ancestor starting on the same line so we get the line's child indentation
  // without double-indenting through inline intermediate parents (ex. VariableDeclaration in `const fn = ...`)
  let lineContainer: ts.Node | undefined;
  let parent = node.compilerNode.parent;
  while (
    parent != null
    && parent.kind !== ts.SyntaxKind.SourceFile
    && StringUtils.getLineStartFromPos(fullText, parent.getStart(sourceFile)) === lineStart
  ) {
    lineContainer = parent;
    parent = parent.parent;
  }

  if (lineContainer != null)
    return Math.max(indentationLevel, node._getNodeFromCompilerNode(lineContainer).getChildIndentationLevel());

  return indentationLevel;
}
