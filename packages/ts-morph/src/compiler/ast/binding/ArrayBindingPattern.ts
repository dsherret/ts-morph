import { ArrayUtils, errors, StringUtils, SyntaxKind, ts } from "@ts-morph/common";
import {
  appendCommaToText,
  endsWithSingleLineComment,
  getNodesToReturn,
  insertIntoCommaSeparatedNodes,
  insertIntoParentTextRange,
  removeCommaSeparatedChild,
  verifyAndGetIndex,
  verifyAndGetRemovalIndex,
} from "../../../manipulation";
import { BindingElementStructure, OptionalKind } from "../../../structures";
import { WriterFunction } from "../../../types";
import { ArrayBindingElement } from "../aliases";
import { Node } from "../common";
import { hasNewLineInRange } from "../general/helpers/whitespaceHelpers";
import { getWriterWithIndentationLevel, getWriterWithQueuedIndentationLevel } from "../general/helpers/writerHelpers";

export class ArrayBindingPattern extends Node<ts.ArrayBindingPattern> {
  /**
   * Gets the array binding pattern's elements.
   */
  getElements(): ArrayBindingElement[] {
    return this.compilerNode.elements.map(e => this._getNodeFromCompilerNode(e));
  }

  /**
   * Adds an element to the array binding pattern.
   *
   * Pass an empty string (`""`) to add an omitted element (hole).
   * @param structureOrText - Structure, text, or writer function to add as an element.
   * @param options - Options.
   */
  addElement(
    structureOrText: OptionalKind<BindingElementStructure> | string | WriterFunction,
    options?: { useNewLines?: boolean },
  ): ArrayBindingElement {
    return this.addElements([structureOrText], options)[0];
  }

  /**
   * Adds elements to the array binding pattern.
   * @param structuresOrTexts - Structures, texts, or writer function to add as elements.
   * @param options - Options.
   */
  addElements(
    structuresOrTexts: ReadonlyArray<OptionalKind<BindingElementStructure> | string | WriterFunction> | WriterFunction,
    options?: { useNewLines?: boolean },
  ): ArrayBindingElement[] {
    return this.insertElements(this.compilerNode.elements.length, structuresOrTexts, options);
  }

  /**
   * Inserts an element into the array binding pattern.
   *
   * Pass an empty string (`""`) to insert an omitted element (hole).
   * @param index - Child index to insert at.
   * @param structureOrText - Structure, text, or writer function to insert as an element.
   * @param options - Options.
   */
  insertElement(
    index: number,
    structureOrText: OptionalKind<BindingElementStructure> | string | WriterFunction,
    options?: { useNewLines?: boolean },
  ): ArrayBindingElement {
    return this.insertElements(index, [structureOrText], options)[0];
  }

  /**
   * Inserts elements into the array binding pattern.
   * @param index - Child index to insert at.
   * @param structuresOrTexts - Structures, texts, or writer function to insert as elements.
   * @param options - Options.
   */
  insertElements(
    index: number,
    structuresOrTexts: ReadonlyArray<OptionalKind<BindingElementStructure> | string | WriterFunction> | WriterFunction,
    options: { useNewLines?: boolean } = {},
  ): ArrayBindingElement[] {
    if (!(structuresOrTexts instanceof Function) && ArrayUtils.isNullOrEmpty(structuresOrTexts))
      return [];

    const elements = this.getElements();
    index = verifyAndGetIndex(index, elements.length);
    const useNewLines = getUseNewLines(this, elements, options);

    let indentLevel: number | undefined;
    const getIndentLevel = () => indentLevel ??= this.getIndentationLevel();

    const newText = printElements(this, structuresOrTexts, useNewLines, getIndentLevel);
    if (StringUtils.isNullOrWhitespace(newText))
      return [];

    // a rest element cannot have a trailing comma in JS/TS
    const useTrailingCommas = useNewLines
      && this._context.manipulationSettings.getUseTrailingCommas()
      && !endsWithRestElement(newText);

    const syntaxList = this.getFirstChildByKindOrThrow(SyntaxKind.SyntaxList);
    const previousNode = elements[index - 1] as ArrayBindingElement | undefined;
    const nextNode = elements[index] as ArrayBindingElement | undefined;

    if ((previousNode != null && Node.isOmittedExpression(previousNode)) || (nextNode != null && Node.isOmittedExpression(nextNode))) {
      insertAroundOmittedElement({
        pattern: this,
        syntaxList,
        previousNode,
        nextNode,
        newText,
        useNewLines,
        useTrailingCommas,
        getIndentLevel,
      });
    } else {
      insertIntoCommaSeparatedNodes({
        parent: syntaxList,
        currentNodes: elements,
        insertIndex: index,
        newText,
        useNewLines,
        useTrailingCommas,
      });
    }

    return getNodesToReturn(elements, this.getElements(), index, false);
  }

  /**
   * Removes an element from the array binding pattern.
   * @param index - Index to remove from.
   */
  removeElement(index: number): this;
  /**
   * Removes an element from the array binding pattern.
   * @param element - Element to remove.
   */
  removeElement(element: ArrayBindingElement): this;
  /** @internal */
  removeElement(elementOrIndex: ArrayBindingElement | number): this;
  removeElement(elementOrIndex: ArrayBindingElement | number): this {
    const compilerElements = this.compilerNode.elements;
    if (compilerElements.length === 0)
      throw new errors.InvalidOperationError("Cannot remove an element when none exist.");

    let elementToRemove: ArrayBindingElement;
    if (typeof elementOrIndex === "number")
      elementToRemove = this._getNodeFromCompilerNode(compilerElements[verifyAndGetRemovalIndex(elementOrIndex, compilerElements.length)]);
    else {
      if (elementOrIndex.wasForgotten() || !compilerElements.includes(elementOrIndex.compilerNode))
        throw new errors.InvalidOperationError("The specified element is not part of this array binding pattern.");
      elementToRemove = elementOrIndex;
    }

    removeCommaSeparatedChild(elementToRemove);
    return this;
  }

  /**
   * Gets the indentation level of the current node.
   */
  override getIndentationLevel() {
    // ts's getIndentationAtPosition at `[` treats the pattern as a continuation of its declaration, adding an extra level
    const indentationText = this._context.manipulationSettings.getIndentationText();
    return this._context.languageService.getIdentationAtPosition(this._sourceFile, this.getStartLinePos()) / indentationText.length;
  }
}

function printElements(
  node: ArrayBindingPattern,
  structuresOrTexts: ReadonlyArray<OptionalKind<BindingElementStructure> | string | WriterFunction> | WriterFunction,
  useNewLines: boolean,
  getIndentLevel: () => number,
): string {
  const structurePrinter = node._context.structurePrinterFactory.forBindingElement();

  if (structuresOrTexts instanceof Function) {
    const childIndentLevel = getIndentLevel() + 1;
    const writer = useNewLines
      ? getWriterWithIndentationLevel(node, childIndentLevel)
      : getWriterWithQueuedIndentationLevel(node, childIndentLevel);
    structurePrinter.printTexts(writer, structuresOrTexts, { useNewLines });
    return writer.toString();
  }

  for (let i = 0; i < structuresOrTexts.length; i++) {
    const item = structuresOrTexts[i];
    if (typeof item === "object") {
      if (!StringUtils.isNullOrWhitespace(item.propertyName))
        throw new errors.InvalidOperationError("Cannot add a binding element with a property name to an array binding pattern.");
      if (StringUtils.isNullOrWhitespace(item.name))
        throw new errors.InvalidOperationError("Cannot add a binding element with an empty name to an array binding pattern.");
    }
  }

  const newLine = node._context.manipulationSettings.getNewLineKindAsString();
  const indentUnit = node._context.manipulationSettings.getIndentationText();
  let childIndent: string | undefined;
  const getChildIndent = () => childIndent ??= indentUnit.repeat(getIndentLevel() + 1);
  const combinedParts: string[] = [];
  let prevEndedWithLineComment = false;

  for (let i = 0; i < structuresOrTexts.length; i++) {
    const item = structuresOrTexts[i];
    const writer = useNewLines
      ? getWriterWithIndentationLevel(node, getIndentLevel() + 1)
      : needsQueuedIndentationForBindingItem(item)
      ? getWriterWithQueuedIndentationLevel(node, getIndentLevel() + 1)
      : node._getWriter();
    structurePrinter.printText(writer, item);
    const raw = writer.toString();
    const isOmitted = StringUtils.isNullOrWhitespace(raw);
    const isLast = i === structuresOrTexts.length - 1;

    if (i > 0) {
      if (useNewLines)
        combinedParts.push(newLine);
      else if (prevEndedWithLineComment)
        combinedParts.push(newLine + getChildIndent());
      else
        combinedParts.push(" ");
    }

    if (isOmitted) {
      // every omitted element needs its own terminating comma so TS parses it as an OmittedExpression
      combinedParts.push(useNewLines ? `${getChildIndent()},` : ",");
      prevEndedWithLineComment = false;
    } else {
      const part = isLast ? raw : appendCommaToText(raw);
      combinedParts.push(part);
      prevEndedWithLineComment = endsWithSingleLineComment(part);
    }
  }

  return combinedParts.join("");
}

function needsQueuedIndentationForBindingItem(item: OptionalKind<BindingElementStructure> | string | WriterFunction): boolean {
  if (typeof item === "string")
    return item.includes("\n") || item.includes("//");
  if (item instanceof Function || item == null)
    return true;
  if (item.leadingTrivia != null || item.trailingTrivia != null)
    return true;
  if (item.name.includes("\n") || item.name.includes("//"))
    return true;
  if (item.propertyName != null && (item.propertyName.includes("\n") || item.propertyName.includes("//")))
    return true;
  if (item.initializer != null && (typeof item.initializer !== "string" || item.initializer.includes("\n") || item.initializer.includes("//")))
    return true;
  return false;
}

function insertAroundOmittedElement(opts: {
  pattern: ArrayBindingPattern;
  syntaxList: Node;
  previousNode: ArrayBindingElement | undefined;
  nextNode: ArrayBindingElement | undefined;
  newText: string;
  useNewLines: boolean;
  useTrailingCommas: boolean;
  getIndentLevel: () => number;
}) {
  const { pattern, syntaxList, previousNode, nextNode, useNewLines, useTrailingCommas, getIndentLevel } = opts;
  const newLine = pattern._context.manipulationSettings.getNewLineKindAsString();
  const indentUnit = pattern._context.manipulationSettings.getIndentationText();
  const separator = useNewLines ? newLine : " ";
  let childIndent: string | undefined;
  const getChildIndent = () => childIndent ??= indentUnit.repeat(getIndentLevel() + 1);
  let newText = opts.newText;

  let insertPos: number;
  if (previousNode != null) {
    // either previousNode is omitted or nextNode is omitted, so previousNode always already has a following comma
    const prevComma = previousNode.getNextSiblingIfKindOrThrow(SyntaxKind.CommaToken);
    const trailingComments = prevComma.getTrailingCommentRanges();
    const lastTrailingComment = trailingComments[trailingComments.length - 1];
    insertPos = lastTrailingComment?.getEnd() ?? prevComma.getEnd();

    if (lastTrailingComment?.getKind() === SyntaxKind.SingleLineCommentTrivia && !useNewLines && !StringUtils.startsWithNewLine(newText))
      newText = newLine + getChildIndent() + newText;
    else if (!StringUtils.startsWithNewLine(newText))
      newText = separator + newText;
  } else {
    insertPos = syntaxList.getPos();
    if (useNewLines && !StringUtils.startsWithNewLine(newText))
      newText = newLine + newText;
  }

  let replaceEnd: number;
  if (nextNode != null) {
    const nextAnchor = Node.isOmittedExpression(nextNode)
      ? nextNode.getNextSiblingIfKindOrThrow(SyntaxKind.CommaToken)
      : nextNode;
    const firstNextLeadingComment = findFirstCommentAtOrAfter(nextAnchor.getLeadingCommentRanges(), insertPos);
    replaceEnd = firstNextLeadingComment?.getPos() ?? nextAnchor.getStart(true);

    newText = appendCommaToText(newText);
    const needsTrailingNewLine = !useNewLines && endsWithSingleLineComment(newText);
    if (!StringUtils.endsWithNewLine(newText))
      newText += needsTrailingNewLine ? newLine : separator;
    if (useNewLines || StringUtils.endsWithNewLine(newText))
      newText += getChildIndent();
  } else {
    const closeBracket = syntaxList.getNextSiblingOrThrow();
    const firstTrailingComment = findFirstCommentAtOrAfter(closeBracket.getLeadingCommentRanges(), insertPos);
    const hasTrailingComment = firstTrailingComment != null;
    replaceEnd = firstTrailingComment?.getPos() ?? closeBracket.getStart(true);

    if (useTrailingCommas)
      newText = appendCommaToText(newText);
    const needsTrailingNewLine = !useNewLines && endsWithSingleLineComment(newText);
    if (useNewLines || needsTrailingNewLine) {
      if (!StringUtils.endsWithNewLine(newText))
        newText += newLine;
      newText += hasTrailingComment ? getChildIndent() : indentUnit.repeat(getIndentLevel());
    } else if (hasTrailingComment) {
      newText += " ";
    }
  }

  insertIntoParentTextRange({
    parent: syntaxList,
    insertPos,
    newText,
    replacing: { textLength: Math.max(0, replaceEnd - insertPos) },
  });
}

function findFirstCommentAtOrAfter<T extends { getPos(): number }>(comments: ReadonlyArray<T>, minPos: number): T | undefined {
  for (let i = 0; i < comments.length; i++) {
    if (comments[i].getPos() >= minPos)
      return comments[i];
  }
  return undefined;
}

function getUseNewLines(node: ArrayBindingPattern, elements: ArrayBindingElement[], options: { useNewLines?: boolean }) {
  if (options.useNewLines != null)
    return options.useNewLines;
  const fullText = node._sourceFile.getFullText();
  if (elements.length === 0)
    return hasNewLineInRange(fullText, node.getStart(), node.getEnd());
  if (elements.length === 1)
    return hasNewLineInRange(fullText, node.getStart(), getElementVisualNode(elements[0]).getStart());

  let previousEnd = getElementVisualNode(elements[0]).getEnd();
  for (let i = 1; i < elements.length; i++) {
    const visualNode = getElementVisualNode(elements[i]);
    if (!hasNewLineInRange(fullText, previousEnd, visualNode.getStart()))
      return false;
    previousEnd = visualNode.getEnd();
  }
  return true;
}

function getElementVisualNode(element: ArrayBindingElement) {
  return Node.isOmittedExpression(element)
    ? element.getNextSiblingIfKindOrThrow(SyntaxKind.CommaToken)
    : element;
}

function endsWithRestElement(text: string) {
  if (!text.includes("..."))
    return false;

  const sourceFile = ts.createSourceFile("", `const [${text}\n] = x;`, ts.ScriptTarget.Latest);
  const statement = sourceFile.statements[0];
  if (statement != null && ts.isVariableStatement(statement)) {
    const name = statement.declarationList.declarations[0]?.name;
    if (name != null && ts.isArrayBindingPattern(name) && name.elements.length > 0) {
      const lastElement = name.elements[name.elements.length - 1];
      return ts.isBindingElement(lastElement) && lastElement.dotDotDotToken != null;
    }
  }
  return false;
}
