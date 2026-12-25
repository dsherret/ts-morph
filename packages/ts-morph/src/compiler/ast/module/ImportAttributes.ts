import { ArrayUtils, errors, SyntaxKind, ts } from "@ts-morph/common";
import { getNodesToReturn, insertIntoCommaSeparatedNodes, insertIntoParentTextRange, removeChildren, verifyAndGetIndex } from "../../../manipulation";
import { ImportAttributeStructure, OptionalKind } from "../../../structures";
import { getNotFoundErrorMessageForNameOrFindFunction } from "../../../utils";
import { Node } from "../common";
import { hasNewLineInRange } from "../general/helpers/whitespaceHelpers";
import { compilerNodeTextEquals } from "../name/helpers/compilerNodeNameHelpers";
import { ImportAttribute } from "./ImportAttribute";

export const ImportAttributesBase = Node;
export class ImportAttributes extends ImportAttributesBase<ts.ImportAttributes> {
  /**
   * Gets the import attributes token (`SyntaxKind.WithKeyword` or `SyntaxKind.AssertKeyword`).
   */
  getToken(): SyntaxKind.WithKeyword | SyntaxKind.AssertKeyword {
    return this.compilerNode.token;
  }

  /**
   * Gets the `with` or `assert` keyword node.
   */
  getKeyword(): Node {
    const token = this.getToken();
    if (token === SyntaxKind.WithKeyword || token === SyntaxKind.AssertKeyword) {
      const childKeyword = this.getFirstChildByKind(token);
      if (childKeyword != null)
        return childKeyword;

      // inside ImportTypeNode (`import("a", { with: { ... } })`), the keyword precedes the `:` sibling
      const colonToken = this.getPreviousSiblingIfKind(SyntaxKind.ColonToken);
      const siblingKeyword = colonToken?.getPreviousSiblingIfKind(token);
      if (siblingKeyword != null)
        return siblingKeyword;
    }

    throw new errors.InvalidOperationError("Expected to find a 'with' or 'assert' keyword.", this);
  }

  /**
   * Gets an element by name or returns undefined if it doesn't exist.
   * @param name - Name of the import attribute.
   */
  getElement(name: string): ImportAttribute | undefined;
  /**
   * Gets an element by a find function or returns undefined if it doesn't exist.
   * @param findFunction - Function to use to find the import attribute.
   */
  getElement(findFunction: (element: ImportAttribute) => boolean): ImportAttribute | undefined;
  /** @internal */
  getElement(nameOrFindFunction: string | ((element: ImportAttribute) => boolean)): ImportAttribute | undefined;
  getElement(nameOrFindFunction: string | ((element: ImportAttribute) => boolean)): ImportAttribute | undefined {
    const elements = this.compilerNode.attributes;
    if (typeof nameOrFindFunction === "string") {
      const sourceFile = this._sourceFile.compilerNode;
      for (let i = 0; i < elements.length; i++) {
        if (compilerNodeTextEquals(elements[i].name, nameOrFindFunction, sourceFile))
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
   * @param name - Name of the import attribute.
   * @param message - Optional error message.
   */
  getElementOrThrow(name: string, message?: string | (() => string)): ImportAttribute;
  /**
   * Gets an element by a find function or throws if it doesn't exist.
   * @param findFunction - Function to use to find the import attribute.
   * @param message - Optional error message.
   */
  getElementOrThrow(findFunction: (element: ImportAttribute) => boolean, message?: string | (() => string)): ImportAttribute;
  getElementOrThrow(
    nameOrFindFunction: string | ((element: ImportAttribute) => boolean),
    message?: string | (() => string),
  ): ImportAttribute {
    return errors.throwIfNullOrUndefined(
      this.getElement(nameOrFindFunction),
      message ?? (() => getNotFoundErrorMessageForNameOrFindFunction("import attribute", nameOrFindFunction)),
      this,
    );
  }

  /** Gets the elements of the import attributes. */
  getElements(): ImportAttribute[] {
    return this.compilerNode.attributes.map(e => this._getNodeFromCompilerNode(e));
  }

  /**
   * Adds an element to the import attributes.
   * @param structure - Structure that represents the import attribute to add.
   * @param options - Options.
   */
  addElement(structure: OptionalKind<ImportAttributeStructure>, options?: { useNewLines?: boolean }): ImportAttribute {
    return this.addElements([structure], options)[0];
  }

  /**
   * Adds elements to the import attributes.
   * @param structures - Structures that represent the import attributes to add.
   * @param options - Options.
   */
  addElements(structures: ReadonlyArray<OptionalKind<ImportAttributeStructure>>, options?: { useNewLines?: boolean }): ImportAttribute[] {
    return this.insertElements(this.compilerNode.attributes.length, structures, options);
  }

  /**
   * Inserts an element into the import attributes.
   * @param index - Child index to insert at.
   * @param structure - Structure that represents the import attribute to insert.
   * @param options - Options.
   */
  insertElement(index: number, structure: OptionalKind<ImportAttributeStructure>, options?: { useNewLines?: boolean }): ImportAttribute {
    return this.insertElements(index, [structure], options)[0];
  }

  /**
   * Inserts elements into the import attributes.
   * @param index - Child index to insert at.
   * @param structures - Structures that represent the import attributes to insert.
   * @param options - Options.
   */
  insertElements(
    index: number,
    structures: ReadonlyArray<OptionalKind<ImportAttributeStructure>>,
    options: { useNewLines?: boolean } = {},
  ): ImportAttribute[] {
    if (ArrayUtils.isNullOrEmpty(structures))
      return [];

    const elements = this.getElements();
    index = verifyAndGetIndex(index, elements.length);
    const useNewLines = getUseNewLines(this, elements, options);

    const writer = useNewLines
      ? this._getWriterWithChildIndentation()
      : needsIndentationForImportAttributes(structures)
      ? this._getWriterWithQueuedChildIndentation()
      : this._getWriter();
    const structurePrinter = this._context.structurePrinterFactory.forImportAttribute();
    structurePrinter.printTexts(writer, structures, { useNewLines });

    insertIntoCommaSeparatedNodes({
      parent: this.getFirstChildByKindOrThrow(SyntaxKind.SyntaxList),
      currentNodes: elements,
      insertIndex: index,
      newText: writer.toString(),
      useNewLines,
      surroundWithSpaces: this._context.getFormatCodeSettings().insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces,
      useTrailingCommas: useNewLines && this._context.manipulationSettings.getUseTrailingCommas(),
    });

    return getNodesToReturn(elements, this.getElements(), index, false);
  }

  /** Sets the elements in the import attributes. */
  setElements(elements: ReadonlyArray<OptionalKind<ImportAttributeStructure>>) {
    const parent = this.getParent();
    if (Node.isImportTypeNode(parent) && this.getWidth() === 0) {
      parent.setAttributes(elements);
      return this;
    }

    const openBrace = this.getFirstChildByKindOrThrow(SyntaxKind.OpenBraceToken);
    const closeBrace = this.getLastChildByKindOrThrow(SyntaxKind.CloseBraceToken);
    // ensure the syntax list is wrapped so RangeParentHandler forgets previously wrapped element descendants
    this.getFirstChildByKindOrThrow(SyntaxKind.SyntaxList);
    const isInline = Node.isImportTypeNode(parent) && !hasNewLineInRange(this._sourceFile.getFullText(), openBrace.getStart(), closeBrace.getEnd());
    const writer = isInline && !needsIndentationForImportAttributes(elements)
      ? this._getWriter()
      : this._getWriterWithQueuedIndentation();
    const structurePrinter = this._context.structurePrinterFactory.forImportAttribute();
    if (isInline)
      structurePrinter.printInlineElements(writer, elements);
    else
      structurePrinter.printElementsBlock(writer, elements);

    insertIntoParentTextRange({
      parent: this,
      insertPos: openBrace.getStart(),
      newText: writer.toString(),
      replacing: {
        textLength: closeBrace.getEnd() - openBrace.getStart(),
      },
    });
    return this;
  }

  /** Removes the import attributes. */
  remove() {
    const parent = this.getParent();
    if (Node.isImportTypeNode(parent)) {
      parent.removeAttributes();
      return;
    }

    removeChildren({
      children: [this],
      removePrecedingNewLines: true,
      removePrecedingSpaces: true,
    });
  }

  /**
   * Gets the indentation level of the current node.
   */
  override getIndentationLevel() {
    // ts's getIndentationAtPosition at `{` in an import type uses the outer type's indentation rather than the `with:` line's indentation
    const indentationText = this._context.manipulationSettings.getIndentationText();
    return this._context.languageService.getIdentationAtPosition(this._sourceFile, this.getStartLinePos()) / indentationText.length;
  }
}

function needsIndentationForImportAttributes(structures: ReadonlyArray<OptionalKind<ImportAttributeStructure>>): boolean {
  for (let i = 0; i < structures.length; i++) {
    const item = structures[i];
    if (item.leadingTrivia != null || item.trailingTrivia != null)
      return true;
    if (item.name.includes("\n") || item.name.includes("//") || item.value.includes("\n") || item.value.includes("//"))
      return true;
  }
  return false;
}

function getUseNewLines(node: ImportAttributes, elements: ImportAttribute[], options: { useNewLines?: boolean }) {
  if (options.useNewLines != null)
    return options.useNewLines;

  const fullText = node._sourceFile.getFullText();
  const openBrace = node.getFirstChildByKindOrThrow(SyntaxKind.OpenBraceToken);
  if (elements.length === 0) {
    const closeBrace = node.getLastChildByKindOrThrow(SyntaxKind.CloseBraceToken);
    return hasNewLineInRange(fullText, openBrace.getStart(), closeBrace.getEnd());
  }
  if (elements.length === 1)
    return hasNewLineInRange(fullText, openBrace.getStart(), elements[0].getStart());

  let previousEnd = elements[0].getEnd();
  for (let i = 1; i < elements.length; i++) {
    const currentStart = elements[i].getStart();
    if (!hasNewLineInRange(fullText, previousEnd, currentStart))
      return false;
    previousEnd = elements[i].getEnd();
  }
  return true;
}
