import { errors, nameof, StringUtils, SyntaxKind, ts } from "@ts-morph/common";
import { insertIntoParentTextRange, removeChildren } from "../../../manipulation";
import { JsxAttributeSpecificStructure, JsxAttributeStructure, JsxNamespacedNameStructure, StructureKind } from "../../../structures";
import { WriterFunction } from "../../../types";
import { JsxAttributeName } from "../aliases";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { Node } from "../common";
import { getTextWithQueuedIndentation } from "../general/helpers/writerHelpers";
import { StringLiteral } from "../literal";
import { getCompilerNodeText } from "../name/helpers/compilerNodeNameHelpers";
import { JsxElement } from "./JsxElement";
import { JsxExpression } from "./JsxExpression";
import { JsxFragment } from "./JsxFragment";
import { JsxSelfClosingElement } from "./JsxSelfClosingElement";

export const JsxAttributeBase = Node;
export class JsxAttribute extends JsxAttributeBase<ts.JsxAttribute> {
  /**
   * Gets the name of the JSX attribute.
   */
  getName(): string {
    return getCompilerNodeText(this.compilerNode.name, this._sourceFile.compilerNode);
  }

  /** Gets the name node of the JSX attribute. */
  getNameNode(): JsxAttributeName {
    return this._getNodeFromCompilerNode(this.compilerNode.name);
  }

  /** Sets the name of the JSX attribute. */
  setName(name: string | JsxNamespacedNameStructure): this {
    if (typeof name === "string" && !name.includes("\n")) {
      this.getNameNode().replaceWithText(name, this._getWriter());
      return this;
    }
    this.getNameNode().replaceWithText(writer => {
      if (typeof name === "object")
        this._context.structurePrinterFactory.forJsxNamespacedName().printText(writer, name);
      else
        writer.write(name);
    });
    return this;
  }

  /**
   * Gets if the JSX attribute has an initializer.
   */
  hasInitializer(): boolean {
    return this.compilerNode.initializer != null;
  }

  /**
   * Gets the JSX attribute's initializer or throws if it doesn't exist.
   */
  getInitializerOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(
      this.getInitializer(),
      message ?? (() => `Expected to find an initializer for the JSX attribute '${this.getName()}'`),
      this,
    );
  }

  /**
   * Gets the JSX attribute's initializer or returns undefined if it doesn't exist.
   */
  getInitializer(): JsxElement | JsxExpression | JsxFragment | JsxSelfClosingElement | StringLiteral | undefined {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.initializer);
  }

  /**
   * Sets the initializer.
   * @param textOrWriterFunction - Text or writer function to set the initializer with.
   * @remarks You need to provide the quotes or braces.
   */
  setInitializer(textOrWriterFunction: string | WriterFunction) {
    const text = getTextWithQueuedIndentation(this, textOrWriterFunction);

    if (StringUtils.isNullOrWhitespace(text)) {
      this.removeInitializer();
      return this;
    }

    const initializer = this.getInitializer();
    if (initializer != null) {
      if (!text.includes("\n"))
        initializer.replaceWithText(text, this._getWriter());
      else
        initializer.replaceWithText(text);
      return this;
    }

    insertIntoParentTextRange({
      insertPos: this.getNameNode().getEnd(),
      parent: this,
      newText: `=${text}`,
    });

    return this;
  }

  /**
   * Removes the initializer.
   */
  removeInitializer() {
    const initializer = this.getInitializer();
    if (initializer == null)
      return this;

    removeChildren({
      children: [initializer.getPreviousSiblingIfKindOrThrow(SyntaxKind.EqualsToken), initializer],
      removePrecedingSpaces: true,
      removePrecedingNewLines: true,
    });

    return this;
  }

  /**
   * Removes the JSX attribute.
   */
  remove() {
    removeChildren({
      children: [this],
      removePrecedingNewLines: true,
      removePrecedingSpaces: true,
    });
  }

  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   */
  set(structure: Partial<JsxAttributeStructure>) {
    callBaseSet(JsxAttributeBase.prototype, this, structure);

    if (structure.name != null)
      this.setName(structure.name);

    if (structure.initializer != null)
      this.setInitializer(structure.initializer);
    else if (structure.hasOwnProperty(nameof(structure, "initializer")))
      this.removeInitializer();

    return this;
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): JsxAttributeStructure {
    const compilerName = this.compilerNode.name;
    const compilerInit = this.compilerNode.initializer;
    return callBaseGetStructure<JsxAttributeSpecificStructure>(JsxAttributeBase.prototype, this, {
      name: ts.isIdentifier(compilerName)
        ? compilerName.text
        : { namespace: compilerName.namespace.text, name: compilerName.name.text },
      kind: StructureKind.JsxAttribute,
      initializer: compilerInit != null ? getCompilerNodeText(compilerInit, this._sourceFile.compilerNode) : undefined,
    });
  }
}
