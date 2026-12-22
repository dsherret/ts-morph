import { errors, SyntaxKind, ts } from "@ts-morph/common";
import { insertIntoCommaSeparatedNodes, removeCommaSeparatedChild, verifyAndGetIndex } from "../../../../manipulation";
import { CommaNewLineSeparatedStructuresPrinter, CommaSeparatedStructuresPrinter, StringStructurePrinter } from "../../../../structurePrinters";
import { WriterFunction } from "../../../../types";
import { hasNewLineInRange } from "../../general/helpers/whitespaceHelpers";
import { Expression } from "../Expression";
import { PrimaryExpression } from "../PrimaryExpression";

export class ArrayLiteralExpression extends PrimaryExpression<ts.ArrayLiteralExpression> {
  /**
   * Gets the array's elements.
   */
  getElements(): Expression[] {
    return this.compilerNode.elements.map(e => this._getNodeFromCompilerNode(e));
  }

  /**
   * Adds an element to the array.
   * @param textOrWriterFunction - Text to add as an element.
   * @param options - Options.
   */
  addElement(textOrWriterFunction: string | WriterFunction, options?: { useNewLines?: boolean }) {
    return this.addElements([textOrWriterFunction], options)[0];
  }

  /**
   * Adds elements to the array.
   * @param textsOrWriterFunction - Texts to add as elements.
   * @param options - Options.
   */
  addElements(textsOrWriterFunction: ReadonlyArray<string | WriterFunction> | WriterFunction, options?: { useNewLines?: boolean }) {
    return this.insertElements(this.compilerNode.elements.length, textsOrWriterFunction, options);
  }

  /**
   * Insert an element into the array.
   * @param index - Child index to insert at.
   * @param text - Text to insert as an element.
   * @param options - Options.
   */
  insertElement(index: number, textOrWriterFunction: string | WriterFunction, options?: { useNewLines?: boolean }) {
    return this.insertElements(index, [textOrWriterFunction], options)[0];
  }

  /**
   * Insert elements into the array.
   * @param index - Child index to insert at.
   * @param textsOrWriterFunction - Texts to insert as elements.
   * @param options - Options.
   */
  insertElements(index: number, textsOrWriterFunction: ReadonlyArray<string | WriterFunction> | WriterFunction, options: { useNewLines?: boolean } = {}) {
    const elements = this.getElements();
    index = verifyAndGetIndex(index, elements.length);
    const useNewLines = getUseNewLines(this, elements, options);

    const writer = useNewLines
      ? this._getWriterWithChildIndentation()
      : needsQueuedIndentationForArrayElements(textsOrWriterFunction)
      ? this._getWriterWithQueuedChildIndentation()
      : this._getWriter();
    const stringStructurePrinter = new StringStructurePrinter();
    const structurePrinter = useNewLines
      ? new CommaNewLineSeparatedStructuresPrinter(stringStructurePrinter)
      : new CommaSeparatedStructuresPrinter(stringStructurePrinter);

    structurePrinter.printText(writer, textsOrWriterFunction);

    return insertTexts(this);

    function insertTexts(node: ArrayLiteralExpression) {
      insertIntoCommaSeparatedNodes({
        parent: node.getFirstChildByKindOrThrow(SyntaxKind.SyntaxList),
        currentNodes: elements,
        insertIndex: index,
        newText: writer.toString(),
        useNewLines,
        useTrailingCommas: useNewLines && node._context.manipulationSettings.getUseTrailingCommas(),
      });

      const newCompilerElements = node.compilerNode.elements;
      const newLength = newCompilerElements.length - elements.length;
      const result: Expression[] = [];
      for (let i = 0; i < newLength; i++)
        result.push(node._getNodeFromCompilerNode(newCompilerElements[index + i]));
      return result;
    }
  }

  /**
   * Removes an element from the array.
   * @param index - Index to remove from.
   */
  removeElement(index: number): void;
  /**
   * Removes an element from the array.
   * @param element - Element to remove.
   */
  removeElement(element: Expression): void;
  removeElement(elementOrIndex: Expression | number) {
    const compilerElements = this.compilerNode.elements;
    if (compilerElements.length === 0)
      throw new errors.InvalidOperationError("Cannot remove an element when none exist.");

    const elementToRemove = typeof elementOrIndex === "number"
      ? this._getNodeFromCompilerNode(compilerElements[verifyAndGetIndex(elementOrIndex, compilerElements.length - 1)])
      : elementOrIndex;
    removeCommaSeparatedChild(elementToRemove);
  }
}

function needsQueuedIndentationForArrayElements(textsOrWriterFunction: ReadonlyArray<string | WriterFunction> | WriterFunction): boolean {
  if (textsOrWriterFunction instanceof Function)
    return true;
  for (let i = 0; i < textsOrWriterFunction.length; i++) {
    const item = textsOrWriterFunction[i];
    if (typeof item !== "string" || item.includes("\n") || item.includes("//"))
      return true;
  }
  return false;
}

function getUseNewLines(node: ArrayLiteralExpression, elements: Expression[], options: { useNewLines?: boolean }) {
  if (options.useNewLines != null)
    return options.useNewLines;
  const fullText = node._sourceFile.getFullText();
  if (elements.length === 0)
    return hasNewLineInRange(fullText, node.getStart(), node.getEnd());
  if (elements.length === 1) {
    return hasNewLineInRange(fullText, node.getStart(), elements[0].getStart())
      || hasNewLineInRange(fullText, elements[0].getEnd(), node.getEnd());
  }

  let previousEnd = elements[0].getEnd();
  for (let i = 1; i < elements.length; i++) {
    const currentStart = elements[i].getStart();
    if (!hasNewLineInRange(fullText, previousEnd, currentStart))
      return false;
    previousEnd = elements[i].getEnd();
  }
  return true;
}
