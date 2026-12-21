import { ArrayUtils, errors, StringUtils, SyntaxKind, ts } from "@ts-morph/common";
import { getNodesToReturn, insertIntoCommaSeparatedNodes, removeCommaSeparatedChild, verifyAndGetIndex, verifyAndGetRemovalIndex } from "../../../manipulation";
import { CommaNewLineSeparatedStructuresPrinter, CommaSeparatedStructuresPrinter, StringStructurePrinter } from "../../../structurePrinters";
import { WriterFunction } from "../../../types";
import { printTextFromStringOrWriter } from "../../../utils";
import { hasNewLineInRange } from "../general/helpers/whitespaceHelpers";
import { TypeNode } from "./TypeNode";

export class TupleTypeNode extends TypeNode<ts.TupleTypeNode> {
  /**
   * Gets the tuple element type nodes.
   */
  getElements() {
    return this.compilerNode.elements.map(t => this._getNodeFromCompilerNode(t));
  }

  /**
   * Adds an element to the tuple type.
   * @param textOrWriterFunction - Text or writer function to add as an element.
   * @param options - Options.
   */
  addElement(textOrWriterFunction: string | WriterFunction, options?: { useNewLines?: boolean }) {
    return this.addElements([textOrWriterFunction], options)[0];
  }

  /**
   * Adds elements to the tuple type.
   * @param textsOrWriterFunction - Texts or writer function to add as elements.
   * @param options - Options.
   */
  addElements(textsOrWriterFunction: ReadonlyArray<string | WriterFunction> | WriterFunction, options?: { useNewLines?: boolean }) {
    return this.insertElements(this.compilerNode.elements.length, textsOrWriterFunction, options);
  }

  /**
   * Inserts an element into the tuple type.
   * @param index - Child index to insert at.
   * @param textOrWriterFunction - Text or writer function to insert as an element.
   * @param options - Options.
   */
  insertElement(index: number, textOrWriterFunction: string | WriterFunction, options?: { useNewLines?: boolean }) {
    return this.insertElements(index, [textOrWriterFunction], options)[0];
  }

  /**
   * Inserts elements into the tuple type.
   * @param index - Child index to insert at.
   * @param textsOrWriterFunction - Texts or writer function to insert as elements.
   * @param options - Options.
   */
  insertElements(
    index: number,
    textsOrWriterFunction: ReadonlyArray<string | WriterFunction> | WriterFunction,
    options: { useNewLines?: boolean } = {},
  ) {
    if (!(textsOrWriterFunction instanceof Function) && ArrayUtils.isNullOrEmpty(textsOrWriterFunction))
      return [];

    const elements = this.getElements();
    index = verifyAndGetIndex(index, elements.length);
    const useNewLines = getUseNewLines(this, elements, options);

    const newText = printTupleElements(this, textsOrWriterFunction, useNewLines);
    if (StringUtils.isNullOrWhitespace(newText))
      return [];

    insertIntoCommaSeparatedNodes({
      parent: this.getFirstChildByKindOrThrow(SyntaxKind.SyntaxList),
      currentNodes: elements,
      insertIndex: index,
      newText,
      useNewLines,
      useTrailingCommas: useNewLines && this._context.manipulationSettings.getUseTrailingCommas(),
    });

    return getNodesToReturn(elements, this.getElements(), index, false);
  }

  /**
   * Removes an element from the tuple type.
   * @param index - Index of the element to remove.
   */
  removeElement(index: number): this;
  /**
   * Removes an element from the tuple type.
   * @param element - Element to remove.
   */
  removeElement(element: TypeNode): this;
  /** @internal */
  removeElement(elementOrIndex: TypeNode | number): this;
  removeElement(elementOrIndex: TypeNode | number): this {
    const compilerElements = this.compilerNode.elements;
    if (compilerElements.length === 0)
      throw new errors.InvalidOperationError("Cannot remove an element when none exist.");

    let elementToRemove: TypeNode;
    if (typeof elementOrIndex === "number")
      elementToRemove = this._getNodeFromCompilerNode(compilerElements[verifyAndGetRemovalIndex(elementOrIndex, compilerElements.length)]);
    else {
      if (elementOrIndex.wasForgotten() || !compilerElements.includes(elementOrIndex.compilerNode))
        throw new errors.InvalidOperationError("The specified element is not part of this tuple type.");
      elementToRemove = elementOrIndex;
    }

    removeCommaSeparatedChild(elementToRemove);
    return this;
  }
}

function printTupleElements(
  node: TupleTypeNode,
  textsOrWriterFunction: ReadonlyArray<string | WriterFunction> | WriterFunction,
  useNewLines: boolean,
) {
  const stringStructurePrinter = new StringStructurePrinter();
  const structurePrinter = useNewLines
    ? new CommaNewLineSeparatedStructuresPrinter(stringStructurePrinter)
    : new CommaSeparatedStructuresPrinter(stringStructurePrinter);

  if (textsOrWriterFunction instanceof Function) {
    const writer = useNewLines ? node._getWriterWithChildIndentation() : node._getWriterWithQueuedChildIndentation();
    structurePrinter.printText(writer, textsOrWriterFunction);
    return writer.toString();
  }

  let needsQueuedIndent = false;
  const printedItems: string[] = new Array(textsOrWriterFunction.length);
  for (let i = 0; i < textsOrWriterFunction.length; i++) {
    const item = textsOrWriterFunction[i];
    let text: string;
    if (typeof item === "string")
      text = item;
    else {
      const itemWriter = node._getWriter();
      printTextFromStringOrWriter(itemWriter, item);
      text = itemWriter.toString();
    }
    if (StringUtils.isNullOrWhitespace(text))
      throw new errors.InvalidOperationError("Cannot insert an empty or whitespace tuple element.");
    if (!useNewLines && !needsQueuedIndent && (text.includes("\n") || text.includes("//")))
      needsQueuedIndent = true;
    printedItems[i] = text;
  }

  const writer = useNewLines
    ? node._getWriterWithChildIndentation()
    : needsQueuedIndent
    ? node._getWriterWithQueuedChildIndentation()
    : node._getWriter();
  structurePrinter.printText(writer, printedItems);
  return writer.toString();
}

function getUseNewLines(node: TupleTypeNode, elements: TypeNode[], options: { useNewLines?: boolean }) {
  if (options.useNewLines != null)
    return options.useNewLines;
  const fullText = node._sourceFile.getFullText();
  if (elements.length === 0)
    return hasNewLineInRange(fullText, node.getStart(), node.getEnd());
  if (elements.length === 1)
    return hasNewLineInRange(fullText, node.getStart(), elements[0].getStart());

  let previousEnd = elements[0].getEnd();
  for (let i = 1; i < elements.length; i++) {
    const currentStart = elements[i].getStart();
    if (!hasNewLineInRange(fullText, previousEnd, currentStart))
      return false;
    previousEnd = elements[i].getEnd();
  }
  return true;
}
