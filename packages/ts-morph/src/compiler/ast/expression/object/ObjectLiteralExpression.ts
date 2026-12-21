import { ArrayUtils, errors, StringUtils, SyntaxKind, ts } from "@ts-morph/common";
import { getNodesToReturn, insertIntoCommaSeparatedNodes, isOnlyTrivia, verifyAndGetIndex } from "../../../../manipulation";
import { CommaNewLineSeparatedStructuresPrinter, CommaSeparatedStructuresPrinter, Printer } from "../../../../structurePrinters";
import {
  GetAccessorDeclarationStructure,
  MethodDeclarationStructure,
  ObjectLiteralExpressionPropertyStructures,
  OptionalKind,
  PropertyAssignmentStructure,
  SetAccessorDeclarationStructure,
  ShorthandPropertyAssignmentStructure,
  SpreadAssignmentStructure,
} from "../../../../structures";
import { WriterFunction } from "../../../../types";
import { getNotFoundErrorMessageForNameOrFindFunction } from "../../../../utils";
import { ObjectLiteralElementLike } from "../../aliases";
import { GetAccessorDeclaration, MethodDeclaration, SetAccessorDeclaration } from "../../class";
import { Node } from "../../common";
import { compilerNodeTextEquals } from "../../name/helpers/compilerNodeNameHelpers";
import { ExtendedParser } from "../../utils";
import { PrimaryExpression } from "../PrimaryExpression";
import { CommentObjectLiteralElement } from "./CommentObjectLiteralElement";
import { PropertyAssignment } from "./PropertyAssignment";
import { ShorthandPropertyAssignment } from "./ShorthandPropertyAssignment";
import { SpreadAssignment } from "./SpreadAssignment";

export const ObjectLiteralExpressionBase = PrimaryExpression;
export class ObjectLiteralExpression extends ObjectLiteralExpressionBase<ts.ObjectLiteralExpression> {
  /**
   * Gets the first property by the provided name or throws.
   * @param name - Name of the property.
   */
  getPropertyOrThrow(name: string): ObjectLiteralElementLike;
  /**
   * Gets the first property that matches the provided find function or throws.
   * @param findFunction - Find function.
   */
  getPropertyOrThrow(findFunction: (property: ObjectLiteralElementLike) => boolean): ObjectLiteralElementLike;
  getPropertyOrThrow(nameOrFindFunction: string | ((property: ObjectLiteralElementLike) => boolean)): ObjectLiteralElementLike {
    return errors.throwIfNullOrUndefined(
      this.getProperty(nameOrFindFunction),
      () => getNotFoundErrorMessageForNameOrFindFunction("property", nameOrFindFunction),
    );
  }

  /**
   * Gets the first property by the provided name or returns undefined.
   * @param name - Name of the property.
   */
  getProperty(name: string): ObjectLiteralElementLike | undefined;
  /**
   * Gets the first property that matches the provided find function or returns undefined.
   * @param findFunction - Find function.
   */
  getProperty(findFunction: (property: ObjectLiteralElementLike) => boolean): ObjectLiteralElementLike | undefined;
  /** @internal */
  getProperty(nameOrFindFunction: string | ((property: ObjectLiteralElementLike) => boolean)): ObjectLiteralElementLike | undefined;
  getProperty(nameOrFindFunction: string | ((property: ObjectLiteralElementLike) => boolean)): ObjectLiteralElementLike | undefined {
    const properties = this.compilerNode.properties;
    if (typeof nameOrFindFunction === "string") {
      const sourceFile = this._sourceFile.compilerNode;
      for (let i = 0; i < properties.length; i++) {
        const prop = properties[i];
        if (prop.kind !== SyntaxKind.SpreadAssignment && compilerNodeTextEquals(prop.name, nameOrFindFunction, sourceFile))
          return this._getNodeFromCompilerNode(prop) as ObjectLiteralElementLike;
      }
      return undefined;
    }

    for (let i = 0; i < properties.length; i++) {
      const prop = this._getNodeFromCompilerNode(properties[i]) as ObjectLiteralElementLike;
      if (nameOrFindFunction(prop))
        return prop;
    }
    return undefined;
  }

  /**
   * Gets the properties.
   */
  getProperties() {
    return this.compilerNode.properties.map(p => this._getNodeFromCompilerNode(p)) as ObjectLiteralElementLike[];
  }

  /**
   * Gets the properties with comment object literal elements.
   */
  getPropertiesWithComments(): (ObjectLiteralElementLike | CommentObjectLiteralElement)[] {
    const members = ExtendedParser.getContainerArray(this.compilerNode, this.getSourceFile().compilerNode);
    return members.map(p => this._getNodeFromCompilerNode(p)) as (ObjectLiteralElementLike | CommentObjectLiteralElement)[];
  }

  /** @internal */
  #getAddIndex() {
    const members = ExtendedParser.getContainerArray(this.compilerNode, this.getSourceFile().compilerNode);
    return members.length;
  }

  /**
   * Adds the specified property to the object literal expression.
   *
   * Note: If you only want to add a property assignment, then it might be more convenient to use #addPropertyAssignment.
   * @param structure - The structure to add.
   * @param options - Options.
   */
  addProperty(structure: string | WriterFunction | ObjectLiteralExpressionPropertyStructures, options?: { useNewLines?: boolean }) {
    return this.insertProperties(this.#getAddIndex(), [structure], options)[0];
  }

  /**
   * Adds the specified properties to the object literal expression.
   *
   * Note: If you only want to add property assignments, then it might be more convenient to use #addPropertyAssignments.
   * @param structures - The structures to add.
   * @param options - Options.
   */
  addProperties(
    structures: string | WriterFunction | ReadonlyArray<string | WriterFunction | ObjectLiteralExpressionPropertyStructures>,
    options?: { useNewLines?: boolean },
  ) {
    return this.insertProperties(this.#getAddIndex(), structures, options);
  }

  /**
   * Inserts the specified property to the object literal expression.
   *
   * Note: If you only want to insert a property assignment, then it might be more convenient to use #insertPropertyAssignment.
   * @param index - Zero-based index to insert at (excluding commas; matches `#getOrder()` on existing properties).
   * @param structure - The structure to insert.
   * @param options - Options.
   */
  insertProperty(index: number, structure: string | WriterFunction | ObjectLiteralExpressionPropertyStructures, options?: { useNewLines?: boolean }) {
    return this.insertProperties(index, [structure], options)[0];
  }

  /**
   * Inserts the specified properties to the object literal expression.
   *
   * Note: If you only want to insert property assignments, then it might be more convenient to use #insertPropertyAssignments.
   * @param index - Zero-based index to insert at (excluding commas; matches `#getOrder()` on existing properties).
   * @param structures - The structures to insert.
   * @param options - Options.
   */
  insertProperties(
    index: number,
    structures: string | WriterFunction | ReadonlyArray<string | WriterFunction | ObjectLiteralExpressionPropertyStructures>,
    options: { useNewLines?: boolean } = {},
  ) {
    if (typeof structures === "string") {
      if (StringUtils.isNullOrWhitespace(structures))
        return [];
    } else if (!(structures instanceof Function) && ArrayUtils.isNullOrEmpty(structures)) {
      return [];
    }

    const properties = this.getPropertiesWithComments();
    index = verifyAndGetIndex(index, properties.length);
    let useNewLines = getUseNewLines(this, properties, options);

    const print = () => {
      const writer = useNewLines ? this._getWriterWithChildIndentation() : this._getWriterWithQueuedChildIndentation();
      const structurePrinter = this._context.structurePrinterFactory.forObjectLiteralExpressionProperty();
      structurePrinter.printTexts(writer, structures, { useNewLines });
      return writer.toString();
    };

    let newText = print();
    if (StringUtils.isNullOrWhitespace(newText))
      return [];

    // standalone comments need their own lines so CommentNodeParser recognizes them as elements
    if (options.useNewLines == null && !useNewLines && isOnlyTrivia(newText)) {
      useNewLines = true;
      newText = print();
    }

    // insert
    insertIntoCommaSeparatedNodes({
      parent: this.getChildSyntaxListOrThrow(),
      currentNodes: properties,
      insertIndex: index,
      newText,
      useNewLines,
      surroundWithSpaces: this._context.getFormatCodeSettings().insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces,
      useTrailingCommas: useNewLines && this._context.manipulationSettings.getUseTrailingCommas(),
    });

    // get the properties
    return getNodesToReturn(properties, this.getPropertiesWithComments(), index, true);
  }

  /* Property Assignments */

  /**
   * Adds a property assignment.
   * @param structure - Structure that represents the property assignment to add.
   * @param options - Options.
   */
  addPropertyAssignment(structure: OptionalKind<PropertyAssignmentStructure>, options?: { useNewLines?: boolean }) {
    return this.addPropertyAssignments([structure], options)[0];
  }

  /**
   * Adds property assignments.
   * @param structures - Structure that represents the property assignments to add.
   * @param options - Options.
   */
  addPropertyAssignments(structures: ReadonlyArray<OptionalKind<PropertyAssignmentStructure>>, options?: { useNewLines?: boolean }) {
    return this.insertPropertyAssignments(this.#getAddIndex(), structures, options);
  }

  /**
   * Inserts a property assignment at the specified index.
   * @param index - Zero-based index to insert at (excluding commas; matches `#getOrder()` on existing properties).
   * @param structure - Structure that represents the property assignment to insert.
   * @param options - Options.
   */
  insertPropertyAssignment(index: number, structure: OptionalKind<PropertyAssignmentStructure>, options?: { useNewLines?: boolean }) {
    return this.insertPropertyAssignments(index, [structure], options)[0];
  }

  /**
   * Inserts property assignments at the specified index.
   * @param index - Zero-based index to insert at (excluding commas; matches `#getOrder()` on existing properties).
   * @param structures - Structures that represent the property assignments to insert.
   * @param options - Options.
   */
  insertPropertyAssignments(
    index: number,
    structures: ReadonlyArray<OptionalKind<PropertyAssignmentStructure>>,
    options?: { useNewLines?: boolean },
  ) {
    return this.#insertProperty(index, structures, () => this._context.structurePrinterFactory.forPropertyAssignment(), options) as PropertyAssignment[];
  }

  /* Shorthand Property Assignments */

  /**
   * Adds a shorthand property assignment.
   * @param structure - Structure that represents the shorthand property assignment to add.
   * @param options - Options.
   */
  addShorthandPropertyAssignment(structure: OptionalKind<ShorthandPropertyAssignmentStructure>, options?: { useNewLines?: boolean }) {
    return this.addShorthandPropertyAssignments([structure], options)[0];
  }

  /**
   * Adds shorthand property assignments.
   * @param structures - Structure that represents the shorthand property assignments to add.
   * @param options - Options.
   */
  addShorthandPropertyAssignments(structures: ReadonlyArray<OptionalKind<ShorthandPropertyAssignmentStructure>>, options?: { useNewLines?: boolean }) {
    return this.insertShorthandPropertyAssignments(this.#getAddIndex(), structures, options);
  }

  /**
   * Inserts a shorthand property assignment at the specified index.
   * @param index - Zero-based index to insert at (excluding commas; matches `#getOrder()` on existing properties).
   * @param structure - Structure that represents the shorthand property assignment to insert.
   * @param options - Options.
   */
  insertShorthandPropertyAssignment(index: number, structure: OptionalKind<ShorthandPropertyAssignmentStructure>, options?: { useNewLines?: boolean }) {
    return this.insertShorthandPropertyAssignments(index, [structure], options)[0];
  }

  /**
   * Inserts shorthand property assignments at the specified index.
   * @param index - Zero-based index to insert at (excluding commas; matches `#getOrder()` on existing properties).
   * @param structures - Structures that represent the shorthand property assignments to insert.
   * @param options - Options.
   */
  insertShorthandPropertyAssignments(
    index: number,
    structures: ReadonlyArray<OptionalKind<ShorthandPropertyAssignmentStructure>>,
    options?: { useNewLines?: boolean },
  ) {
    return this.#insertProperty(
      index,
      structures,
      () => this._context.structurePrinterFactory.forShorthandPropertyAssignment(),
      options,
    ) as ShorthandPropertyAssignment[];
  }

  /* Spread Assignments */

  /**
   * Adds a spread assignment.
   * @param structure - Structure that represents the spread assignment to add.
   * @param options - Options.
   */
  addSpreadAssignment(structure: OptionalKind<SpreadAssignmentStructure>, options?: { useNewLines?: boolean }) {
    return this.addSpreadAssignments([structure], options)[0];
  }

  /**
   * Adds spread assignments.
   * @param structures - Structure that represents the spread assignments to add.
   * @param options - Options.
   */
  addSpreadAssignments(structures: ReadonlyArray<OptionalKind<SpreadAssignmentStructure>>, options?: { useNewLines?: boolean }) {
    return this.insertSpreadAssignments(this.#getAddIndex(), structures, options);
  }

  /**
   * Inserts a spread assignment at the specified index.
   * @param index - Zero-based index to insert at (excluding commas; matches `#getOrder()` on existing properties).
   * @param structure - Structure that represents the spread assignment to insert.
   * @param options - Options.
   */
  insertSpreadAssignment(index: number, structure: OptionalKind<SpreadAssignmentStructure>, options?: { useNewLines?: boolean }) {
    return this.insertSpreadAssignments(index, [structure], options)[0];
  }

  /**
   * Inserts spread assignments at the specified index.
   * @param index - Zero-based index to insert at (excluding commas; matches `#getOrder()` on existing properties).
   * @param structures - Structures that represent the spread assignments to insert.
   * @param options - Options.
   */
  insertSpreadAssignments(
    index: number,
    structures: ReadonlyArray<OptionalKind<SpreadAssignmentStructure>>,
    options?: { useNewLines?: boolean },
  ) {
    return this.#insertProperty(index, structures, () => this._context.structurePrinterFactory.forSpreadAssignment(), options) as SpreadAssignment[];
  }

  /* Method Declarations */

  /**
   * Adds a method.
   * @param structure - Structure that represents the method to add.
   * @param options - Options.
   */
  addMethod(structure: OptionalKind<MethodDeclarationStructure>, options?: { useNewLines?: boolean }) {
    return this.addMethods([structure], options)[0];
  }

  /**
   * Adds methods.
   * @param structures - Structure that represents the methods to add.
   * @param options - Options.
   */
  addMethods(structures: ReadonlyArray<OptionalKind<MethodDeclarationStructure>>, options?: { useNewLines?: boolean }) {
    return this.insertMethods(this.#getAddIndex(), structures, options);
  }

  /**
   * Inserts a method at the specified index.
   * @param index - Zero-based index to insert at (excluding commas; matches `#getOrder()` on existing properties).
   * @param structure - Structure that represents the method to insert.
   * @param options - Options.
   */
  insertMethod(index: number, structure: OptionalKind<MethodDeclarationStructure>, options?: { useNewLines?: boolean }) {
    return this.insertMethods(index, [structure], options)[0];
  }

  /**
   * Inserts methods at the specified index.
   * @param index - Zero-based index to insert at (excluding commas; matches `#getOrder()` on existing properties).
   * @param structures - Structures that represent the methods to insert.
   * @param options - Options.
   */
  insertMethods(
    index: number,
    structures: ReadonlyArray<OptionalKind<MethodDeclarationStructure>>,
    options?: { useNewLines?: boolean },
  ) {
    return this.#insertProperty(
      index,
      structures,
      () => this._context.structurePrinterFactory.forMethodDeclaration({ isAmbient: false, allowPrivateIdentifier: false }),
      options,
    ) as MethodDeclaration[];
  }

  /* Get Accessor Declarations */

  /**
   * Adds a get accessor.
   * @param structure - Structure that represents the property assignment to add.
   * @param options - Options.
   */
  addGetAccessor(structure: OptionalKind<GetAccessorDeclarationStructure>, options?: { useNewLines?: boolean }) {
    return this.addGetAccessors([structure], options)[0];
  }

  /**
   * Adds get accessors.
   * @param structures - Structure that represents the get accessors to add.
   * @param options - Options.
   */
  addGetAccessors(structures: ReadonlyArray<OptionalKind<GetAccessorDeclarationStructure>>, options?: { useNewLines?: boolean }) {
    return this.insertGetAccessors(this.#getAddIndex(), structures, options);
  }

  /**
   * Inserts a get accessor at the specified index.
   * @param index - Zero-based index to insert at (excluding commas; matches `#getOrder()` on existing properties).
   * @param structure - Structure that represents the get accessor to insert.
   * @param options - Options.
   */
  insertGetAccessor(index: number, structure: OptionalKind<GetAccessorDeclarationStructure>, options?: { useNewLines?: boolean }) {
    return this.insertGetAccessors(index, [structure], options)[0];
  }

  /**
   * Inserts get accessors at the specified index.
   * @param index - Zero-based index to insert at (excluding commas; matches `#getOrder()` on existing properties).
   * @param structures - Structures that represent the get accessors to insert.
   * @param options - Options.
   */
  insertGetAccessors(
    index: number,
    structures: ReadonlyArray<OptionalKind<GetAccessorDeclarationStructure>>,
    options?: { useNewLines?: boolean },
  ) {
    return this.#insertProperty(
      index,
      structures,
      () => this._context.structurePrinterFactory.forGetAccessorDeclaration({ isAmbient: false, allowPrivateIdentifier: false }),
      options,
    ) as GetAccessorDeclaration[];
  }

  /* Set Accessor Declarations */

  /**
   * Adds a set accessor.
   * @param structure - Structure that represents the property assignment to add.
   * @param options - Options.
   */
  addSetAccessor(structure: OptionalKind<SetAccessorDeclarationStructure>, options?: { useNewLines?: boolean }) {
    return this.addSetAccessors([structure], options)[0];
  }

  /**
   * Adds set accessors.
   * @param structures - Structure that represents the set accessors to add.
   * @param options - Options.
   */
  addSetAccessors(structures: ReadonlyArray<OptionalKind<SetAccessorDeclarationStructure>>, options?: { useNewLines?: boolean }) {
    return this.insertSetAccessors(this.#getAddIndex(), structures, options);
  }

  /**
   * Inserts a set accessor at the specified index.
   * @param index - Zero-based index to insert at (excluding commas; matches `#getOrder()` on existing properties).
   * @param structure - Structure that represents the set accessor to insert.
   * @param options - Options.
   */
  insertSetAccessor(index: number, structure: OptionalKind<SetAccessorDeclarationStructure>, options?: { useNewLines?: boolean }) {
    return this.insertSetAccessors(index, [structure], options)[0];
  }

  /**
   * Inserts set accessors at the specified index.
   * @param index - Zero-based index to insert at (excluding commas; matches `#getOrder()` on existing properties).
   * @param structures - Structures that represent the set accessors to insert.
   * @param options - Options.
   */
  insertSetAccessors(
    index: number,
    structures: ReadonlyArray<OptionalKind<SetAccessorDeclarationStructure>>,
    options?: { useNewLines?: boolean },
  ) {
    return this.#insertProperty(
      index,
      structures,
      () => this._context.structurePrinterFactory.forSetAccessorDeclaration({ isAmbient: false, allowPrivateIdentifier: false }),
      options,
    ) as SetAccessorDeclaration[];
  }

  /**
   * @internal
   */
  #insertProperty<T>(
    index: number,
    structures: ReadonlyArray<T>,
    createStructurePrinter: () => Printer<T>,
    options: { useNewLines?: boolean } = {},
  ) {
    if (ArrayUtils.isNullOrEmpty(structures))
      return [];

    const oldProperties = this.getPropertiesWithComments();
    index = verifyAndGetIndex(index, oldProperties.length);
    const useNewLines = getUseNewLines(this, oldProperties, options);
    const writer = useNewLines ? this._getWriterWithChildIndentation() : this._getWriterWithQueuedChildIndentation();
    const structurePrinter = useNewLines
      ? new CommaNewLineSeparatedStructuresPrinter(createStructurePrinter())
      : new CommaSeparatedStructuresPrinter(createStructurePrinter());

    structurePrinter.printText(writer, structures);

    insertIntoCommaSeparatedNodes({
      parent: this.getFirstChildByKindOrThrow(SyntaxKind.SyntaxList),
      currentNodes: oldProperties,
      insertIndex: index,
      newText: writer.toString(),
      useNewLines,
      surroundWithSpaces: this._context.getFormatCodeSettings().insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces,
      useTrailingCommas: useNewLines && this._context.manipulationSettings.getUseTrailingCommas(),
    });

    return getNodesToReturn(oldProperties, this.getPropertiesWithComments(), index, false);
  }
}

function getUseNewLines(
  node: ObjectLiteralExpression,
  properties: (ObjectLiteralElementLike | CommentObjectLiteralElement)[],
  options: { useNewLines?: boolean },
) {
  if (options.useNewLines != null)
    return options.useNewLines;
  if (properties.length === 0)
    return true;

  let firstNonComment: ObjectLiteralElementLike | undefined;
  let previousEndLine = -1;
  let nonCommentCount = 0;
  for (let i = 0; i < properties.length; i++) {
    const p = properties[i];
    if (Node.isCommentNode(p))
      continue;
    if (nonCommentCount === 0) {
      firstNonComment = p;
      previousEndLine = p.getEndLineNumber();
    } else {
      if (previousEndLine === p.getStartLineNumber())
        return false;
      previousEndLine = p.getEndLineNumber();
    }
    nonCommentCount++;
  }

  if (nonCommentCount === 0)
    return node.getStartLineNumber() !== node.getEndLineNumber();
  if (nonCommentCount === 1) {
    return firstNonComment!.getStartLineNumber() !== node.getStartLineNumber()
      || firstNonComment!.getEndLineNumber() !== node.getEndLineNumber();
  }
  return true;
}
