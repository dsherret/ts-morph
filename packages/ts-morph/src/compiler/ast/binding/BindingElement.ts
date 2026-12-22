import { errors, nameof, StringUtils, SyntaxKind, ts } from "@ts-morph/common";
import { insertIntoParentTextRange, removeChildren, removeCommaSeparatedChild } from "../../../manipulation";
import { BindingElementSpecificStructure, BindingElementStructure, StructureKind } from "../../../structures";
import { WriterFunction } from "../../../types";
import { getTextFromStringOrWriter, WriterUtils } from "../../../utils";
import { PropertyName } from "../aliases";
import { BindingNamedNode, ChildOrderableNode, DotDotDotTokenableNode, InitializerExpressionableNode } from "../base";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { Node } from "../common";
import { isWhitespaceCharCode } from "../general/helpers/whitespaceHelpers";

const createBase = <T extends typeof Node>(ctor: T) => ChildOrderableNode(DotDotDotTokenableNode(InitializerExpressionableNode(BindingNamedNode(ctor))));
export const BindingElementBase = createBase(Node);
export class BindingElement extends BindingElementBase<ts.BindingElement> {
  /**
   * Gets if this is an elision — the hole in `const [, a] = x`.
   *
   * The `typescript` package parsed a hole as an `OmittedExpression`; tsgo emits
   * a zero-width binding element with no name, initializer or dot-dot-dot token,
   * so `ArrayBindingPattern#getElements()` can return one of these and asking it
   * for its name throws.
   */
  isElision(): boolean {
    return this.compilerNode.name == null;
  }

  /**
   * Gets the name node, throwing on an elision.
   *
   * The base implementation would fail with a `TypeError` instead. See
   * {@link BindingElement#isElision}.
   */
  getNameNode() {
    this.#throwIfIsElision();
    return super.getNameNode();
  }

  /**
   * Gets the name as a string, throwing on an elision.
   *
   * The base implementation would fail with a `TypeError` instead. See
   * {@link BindingElement#isElision}.
   */
  getName() {
    this.#throwIfIsElision();
    return super.getName();
  }

  #throwIfIsElision() {
    if (this.isElision())
      throw new errors.InvalidOperationError("An elision in an array binding pattern has no name.");
  }

  /**
   * Gets binding element's property name node or throws if not found.
   *
   * For example in `const { a: b } = { a: 5 }`, `a` would be the property name.
   */
  getPropertyNameNodeOrThrow(message?: string | (() => string)): PropertyName {
    return errors.throwIfNullOrUndefined(this.getPropertyNameNode(), message ?? "Expected to find a property name node.", this);
  }

  /**
   * Gets binding element's property name node or returns undefined if not found.
   *
   * For example in `const { a: b } = { a: 5 }`, `a` would be the property name.
   */
  getPropertyNameNode(): PropertyName | undefined {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.propertyName);
  }

  /**
   * Sets the property name.
   * @param propertyName - Property name to set. Removes the property name if empty or whitespace.
   */
  setPropertyName(propertyName: string): this {
    if (StringUtils.isNullOrWhitespace(propertyName))
      return this.removePropertyName();

    if (this.isRest())
      throw new errors.InvalidOperationError("Cannot set a property name on a rest binding element.");

    if (Node.isArrayBindingPattern(this.getParent()))
      throw new errors.InvalidOperationError("Cannot set a property name on a binding element in an array binding pattern.");

    const writer = this._getWriter();
    WriterUtils.writePropertyName(writer, propertyName);
    const formattedPropertyName = writer.toString();

    const propertyNameNode = this.getPropertyNameNode();
    if (propertyNameNode == null) {
      insertIntoParentTextRange({
        insertPos: this.getNameNode().getStart(),
        parent: this,
        newText: `${formattedPropertyName}: `,
      });
    } else if (propertyNameNode.getText() !== formattedPropertyName) {
      propertyNameNode.replaceWithText(formattedPropertyName);
    }

    return this;
  }

  /**
   * Removes the property name.
   */
  removePropertyName(): this {
    const propertyNameNode = this.getPropertyNameNode();
    if (propertyNameNode == null)
      return this;

    const nameNode = this.getNameNode();
    if (Node.isObjectBindingPattern(nameNode) || Node.isArrayBindingPattern(nameNode))
      throw new errors.InvalidOperationError("Cannot remove the property name when the binding element's name is a binding pattern.");

    removeChildren({
      children: [propertyNameNode, this.getFirstChildByKindOrThrow(SyntaxKind.ColonToken)],
      removeFollowingSpaces: true,
      removeFollowingNewLines: true,
    });
    return this;
  }

  /**
   * Sets the initializer.
   * @param textOrWriterFunction - Text or writer function to set for the initializer.
   */
  override setInitializer(textOrWriterFunction: string | WriterFunction): this {
    if (this.isRest())
      throw new errors.InvalidOperationError("Cannot set an initializer on a rest binding element.");

    super.setInitializer(textOrWriterFunction);
    return this;
  }

  /**
   * Gets if this is a rest binding element (ex. `...rest`).
   */
  isRest(): boolean {
    return this.compilerNode.dotDotDotToken != null;
  }

  /**
   * Sets if this is a rest binding element.
   * @param value - Whether this should be a rest binding element.
   */
  setIsRest(value: boolean): this {
    if (this.isRest() === value)
      return this;

    if (value) {
      if (this.getPropertyNameNode() != null)
        throw new errors.InvalidOperationError("Cannot set a binding element with a property name as a rest element.");
      if (this.hasInitializer())
        throw new errors.InvalidOperationError("Cannot set a binding element with an initializer as a rest element.");

      insertIntoParentTextRange({
        insertPos: this.getNameNode().getStart(),
        parent: this,
        newText: "...",
      });
    } else {
      removeChildren({ children: [this.getDotDotDotTokenOrThrow()] });
    }

    return this;
  }

  /**
   * Removes this binding element.
   */
  remove() {
    removeCommaSeparatedChild(this);
  }

  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   */
  set(structure: Partial<BindingElementStructure>): this {
    const parent = this.getParent();
    const hasPropertyNameProp = Object.prototype.hasOwnProperty.call(structure, nameof(structure, "propertyName"));
    const settingPropertyName = structure.propertyName != null && !StringUtils.isNullOrWhitespace(structure.propertyName);
    const removingPropertyName = (structure.propertyName == null && hasPropertyNameProp)
      || (structure.propertyName != null && StringUtils.isNullOrWhitespace(structure.propertyName));
    const willHavePropertyName = settingPropertyName || (!removingPropertyName && this.getPropertyNameNode() != null);

    const hasInitializerProp = Object.prototype.hasOwnProperty.call(structure, nameof(structure, "initializer"));
    let resolvedInitializer: string | undefined;
    if (structure.initializer != null) {
      // use an unindented writer here because InitializerExpressionableNode#setInitializer applies queued child indentation
      resolvedInitializer = getTextFromStringOrWriter(this._getWriter(), structure.initializer);
      errors.throwIfWhitespaceOrNotString(resolvedInitializer, "initializer");
    }
    const willHaveInitializer = resolvedInitializer != null || (!hasInitializerProp && this.hasInitializer());

    const willBeRest = structure.isRest ?? this.isRest();
    const nameNode = this.getNameNode();
    const willNameBeBindingPattern = structure.name != null
      ? isBindingPatternText(structure.name)
      : Node.isObjectBindingPattern(nameNode) || Node.isArrayBindingPattern(nameNode);

    if (settingPropertyName && Node.isArrayBindingPattern(parent))
      throw new errors.InvalidOperationError("Cannot set a property name on a binding element in an array binding pattern.");

    if (willBeRest && willHavePropertyName) {
      throw new errors.InvalidOperationError(
        this.isRest() && settingPropertyName && structure.isRest !== false
          ? "Cannot set a property name on a rest binding element."
          : "Cannot set a binding element with a property name as a rest element.",
      );
    }

    if (willBeRest && willHaveInitializer) {
      throw new errors.InvalidOperationError(
        this.isRest() && resolvedInitializer != null && structure.isRest !== false
          ? "Cannot set an initializer on a rest binding element."
          : "Cannot set a binding element with an initializer as a rest element.",
      );
    }

    if (!willHavePropertyName && willNameBeBindingPattern && Node.isObjectBindingPattern(parent)) {
      throw new errors.InvalidOperationError(
        removingPropertyName
          ? "Cannot remove the property name when the binding element's name is a binding pattern."
          : "Cannot set a binding pattern name without a property name in an object binding pattern.",
      );
    }

    if (structure.isRest === false)
      this.setIsRest(false);

    // set propertyName before changing name so nested binding patterns (ex. `{ b }`) remain valid syntax
    if (settingPropertyName)
      this.setPropertyName(structure.propertyName!);

    // pass the already-resolved initializer string so WriterFunction initializers are invoked once
    const baseStructure = resolvedInitializer != null ? { ...structure, initializer: resolvedInitializer } : structure;
    callBaseSet(BindingElementBase.prototype, this, baseStructure);

    // remove propertyName after changing name so switching from a nested binding pattern to an identifier stays valid
    if (removingPropertyName)
      this.removePropertyName();

    if (structure.isRest)
      this.setIsRest(true);

    return this;
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): BindingElementStructure {
    const propertyNameNode = this.getPropertyNameNode();
    return callBaseGetStructure<BindingElementSpecificStructure>(BindingElementBase.prototype, this, {
      kind: StructureKind.BindingElement,
      propertyName: propertyNameNode?.getText(),
      isRest: this.isRest(),
    }) as any as BindingElementStructure;
  }
}

const OPEN_BRACE_CHAR_CODE = 123;
const OPEN_BRACKET_CHAR_CODE = 91;
const SLASH_CHAR_CODE = 47;

function isBindingPatternText(text: string) {
  let pos = 0;
  while (pos < text.length && isWhitespaceCharCode(text.charCodeAt(pos)))
    pos++;
  if (pos >= text.length)
    return false;
  const code = text.charCodeAt(pos);
  if (code === OPEN_BRACE_CHAR_CODE || code === OPEN_BRACKET_CHAR_CODE)
    return true;
  if (code !== SLASH_CHAR_CODE)
    return false;

  const scanner = ts.createScanner(true, undefined, text);
  const token = scanner.scan();
  return token === SyntaxKind.OpenBraceToken || token === SyntaxKind.OpenBracketToken;
}
