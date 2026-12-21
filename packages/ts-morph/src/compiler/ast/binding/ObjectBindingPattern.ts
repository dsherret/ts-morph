import { ArrayUtils, errors, StringUtils, SyntaxKind, ts } from "@ts-morph/common";
import { getNodesToReturn, insertIntoCommaSeparatedNodes, verifyAndGetIndex } from "../../../manipulation";
import { BindingElementStructure, OptionalKind } from "../../../structures";
import { WriterFunction } from "../../../types";
import { getNotFoundErrorMessageForNameOrFindFunction } from "../../../utils";
import { Node } from "../common";
import { hasNewLineInRange } from "../general/helpers/whitespaceHelpers";
import { bindingNameMatches } from "../name/helpers/compilerNodeNameHelpers";
import { BindingElement } from "./BindingElement";

export class ObjectBindingPattern extends Node<ts.ObjectBindingPattern> {
  /**
   * Gets an element by name or returns undefined if it doesn't exist.
   * @param name - Name of the binding element.
   */
  getElement(name: string): BindingElement | undefined;
  /**
   * Gets an element by a find function or returns undefined if it doesn't exist.
   * @param findFunction - Function to use to find the binding element.
   */
  getElement(findFunction: (element: BindingElement) => boolean): BindingElement | undefined;
  /** @internal */
  getElement(nameOrFindFunction: string | ((element: BindingElement) => boolean)): BindingElement | undefined;
  getElement(nameOrFindFunction: string | ((element: BindingElement) => boolean)): BindingElement | undefined {
    const elements = this.compilerNode.elements;
    if (typeof nameOrFindFunction === "string") {
      for (let i = 0; i < elements.length; i++) {
        if (bindingNameMatches(elements[i].name, nameOrFindFunction))
          return this._getNodeFromCompilerNode(elements[i]);
      }
      return undefined;
    }

    for (let i = 0; i < elements.length; i++) {
      const node = this._getNodeFromCompilerNode(elements[i]);
      if (nameOrFindFunction(node))
        return node;
    }
    return undefined;
  }

  /**
   * Gets an element by name or throws if it doesn't exist.
   * @param name - Name of the binding element.
   * @param message - Optional error message.
   */
  getElementOrThrow(name: string, message?: string | (() => string)): BindingElement;
  /**
   * Gets an element by a find function or throws if it doesn't exist.
   * @param findFunction - Function to use to find the binding element.
   * @param message - Optional error message.
   */
  getElementOrThrow(findFunction: (element: BindingElement) => boolean, message?: string | (() => string)): BindingElement;
  getElementOrThrow(
    nameOrFindFunction: string | ((element: BindingElement) => boolean),
    message?: string | (() => string),
  ): BindingElement {
    return errors.throwIfNullOrUndefined(
      this.getElement(nameOrFindFunction),
      message ?? (() => getNotFoundErrorMessageForNameOrFindFunction("binding element", nameOrFindFunction)),
      this,
    );
  }

  /**
   * Gets the object binding pattern's elements.
   */
  getElements(): BindingElement[] {
    return this.compilerNode.elements.map(e => this._getNodeFromCompilerNode(e));
  }

  /**
   * Adds an element to the object binding pattern.
   * @param structureOrText - Structure, text, or writer function to add as an element.
   * @param options - Options.
   */
  addElement(
    structureOrText: OptionalKind<BindingElementStructure> | string | WriterFunction,
    options?: { useNewLines?: boolean },
  ): BindingElement {
    return this.addElements([structureOrText], options)[0];
  }

  /**
   * Adds elements to the object binding pattern.
   * @param structuresOrTexts - Structures, texts, or writer function to add as elements.
   * @param options - Options.
   */
  addElements(
    structuresOrTexts: ReadonlyArray<OptionalKind<BindingElementStructure> | string | WriterFunction> | string | WriterFunction,
    options?: { useNewLines?: boolean },
  ): BindingElement[] {
    return this.insertElements(this.compilerNode.elements.length, structuresOrTexts, options);
  }

  /**
   * Inserts an element into the object binding pattern.
   * @param index - Child index to insert at.
   * @param structureOrText - Structure, text, or writer function to insert as an element.
   * @param options - Options.
   */
  insertElement(
    index: number,
    structureOrText: OptionalKind<BindingElementStructure> | string | WriterFunction,
    options?: { useNewLines?: boolean },
  ): BindingElement {
    return this.insertElements(index, [structureOrText], options)[0];
  }

  /**
   * Inserts elements into the object binding pattern.
   * @param index - Child index to insert at.
   * @param structuresOrTexts - Structures, texts, or writer function to insert as elements.
   * @param options - Options.
   */
  insertElements(
    index: number,
    structuresOrTexts: ReadonlyArray<OptionalKind<BindingElementStructure> | string | WriterFunction> | string | WriterFunction,
    options: { useNewLines?: boolean } = {},
  ): BindingElement[] {
    if (typeof structuresOrTexts === "string") {
      if (StringUtils.isNullOrWhitespace(structuresOrTexts))
        return [];
    } else if (!(structuresOrTexts instanceof Function) && ArrayUtils.isNullOrEmpty(structuresOrTexts)) {
      return [];
    }

    const elements = this.getElements();
    index = verifyAndGetIndex(index, elements.length);
    const useNewLines = getUseNewLines(this, elements, options);

    const writer = useNewLines
      ? this._getWriterWithChildIndentation()
      : needsQueuedIndentationForObjectBindingElements(structuresOrTexts)
      ? this._getWriterWithQueuedChildIndentation()
      : this._getWriter();
    const structurePrinter = this._context.structurePrinterFactory.forBindingElement();
    structurePrinter.printTexts(writer, structuresOrTexts, { useNewLines });

    const newText = writer.toString();
    if (StringUtils.isNullOrWhitespace(newText))
      return [];

    // a rest element cannot have a trailing comma in JS/TS
    const useTrailingCommas = useNewLines
      && this._context.manipulationSettings.getUseTrailingCommas()
      && !endsWithRestElement(newText);

    insertIntoCommaSeparatedNodes({
      parent: this.getFirstChildByKindOrThrow(SyntaxKind.SyntaxList),
      currentNodes: elements,
      insertIndex: index,
      newText,
      useNewLines,
      surroundWithSpaces: this._context.getFormatCodeSettings().insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces,
      useTrailingCommas,
    });

    return getNodesToReturn(elements, this.getElements(), index, false);
  }

  /**
   * Gets the indentation level of the current node.
   */
  override getIndentationLevel() {
    // ts's getIndentationAtPosition at `{` treats the pattern as a continuation of its declaration, adding an extra level
    const indentationText = this._context.manipulationSettings.getIndentationText();
    return this._context.languageService.getIdentationAtPosition(this._sourceFile, this.getStartLinePos()) / indentationText.length;
  }
}

function needsQueuedIndentationForObjectBindingElements(
  structuresOrTexts: ReadonlyArray<OptionalKind<BindingElementStructure> | string | WriterFunction> | string | WriterFunction,
): boolean {
  if (typeof structuresOrTexts === "string")
    return structuresOrTexts.includes("\n") || structuresOrTexts.includes("//");
  if (structuresOrTexts instanceof Function)
    return true;
  for (let i = 0; i < structuresOrTexts.length; i++) {
    const item = structuresOrTexts[i];
    if (typeof item === "string") {
      if (item.includes("\n") || item.includes("//"))
        return true;
      continue;
    }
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
  }
  return false;
}

function getUseNewLines(node: ObjectBindingPattern, elements: BindingElement[], options: { useNewLines?: boolean }) {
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

function endsWithRestElement(text: string) {
  if (!text.includes("..."))
    return false;

  const sourceFile = ts.createSourceFile("", `const {${text}\n} = x;`, ts.ScriptTarget.Latest);
  const statement = sourceFile.statements[0];
  if (statement != null && ts.isVariableStatement(statement)) {
    const name = statement.declarationList.declarations[0]?.name;
    if (name != null && ts.isObjectBindingPattern(name) && name.elements.length > 0)
      return name.elements[name.elements.length - 1].dotDotDotToken != null;
  }
  return false;
}
