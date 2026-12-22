import { errors, SyntaxKind, ts } from "@ts-morph/common";
import { getNodesToReturn, insertIntoParentTextRange, removeChildren, verifyAndGetIndex } from "../../../../manipulation";
import { NewLineFormattingStructuresPrinter, SpaceFormattingStructuresPrinter } from "../../../../structurePrinters";
import { JsxAttributeStructure, JsxSpreadAttributeStructure, OptionalKind } from "../../../../structures";
import { JsxAttributedNodeStructure } from "../../../../structures";
import { Constructor } from "../../../../types";
import { getNotFoundErrorMessageForNameOrFindFunction } from "../../../../utils";
import { JsxAttributeLike } from "../../aliases";
import { callBaseGetStructure } from "../../callBaseGetStructure";
import { callBaseSet } from "../../callBaseSet";
import { Node } from "../../common";
import { hasNewLineInRange } from "../../general/helpers/whitespaceHelpers";
import { compilerNodeTextEquals } from "../../name/helpers/compilerNodeNameHelpers";
import { getLineIndentation } from "../../type/helpers/typeNodeHelpers";
import { JsxTagNamedNode } from "./JsxTagNamedNode";

export type JsxAttributedNodeExtensionType = Node<ts.Node & { attributes: ts.JsxAttributes }> & JsxTagNamedNode;

export interface JsxAttributedNode {
  /**
   * Gets the JSX element's attributes.
   */
  getAttributes(): JsxAttributeLike[];
  /**
   * Gets an attribute by name or returns undefined when it can't be found.
   * @param name - Name to search for.
   */
  getAttribute(name: string): JsxAttributeLike | undefined;
  /**
   * Gets an attribute by a find function or returns undefined when it can't be found.
   * @param findFunction - Find function.
   */
  getAttribute(findFunction: (attribute: JsxAttributeLike) => boolean): JsxAttributeLike | undefined;
  /**
   * Gets an attribute by name or throws when it can't be found.
   * @param name - Name to search for.
   */
  getAttributeOrThrow(name: string): JsxAttributeLike;
  /**
   * Gets an attribute by a find function or throws when it can't be found.
   * @param findFunction - Find function.
   */
  getAttributeOrThrow(findFunction: (attribute: JsxAttributeLike) => boolean): JsxAttributeLike;
  /**
   * Adds an attribute into the element.
   */
  addAttribute(attribute: OptionalKind<JsxAttributeStructure> | JsxSpreadAttributeStructure): JsxAttributeLike;
  /**
   * Adds attributes into the element.
   */
  addAttributes(attributes: ReadonlyArray<OptionalKind<JsxAttributeStructure> | JsxSpreadAttributeStructure>): JsxAttributeLike[];
  /**
   * Inserts an attribute into the element.
   */
  insertAttribute(index: number, attribute: OptionalKind<JsxAttributeStructure> | JsxSpreadAttributeStructure): JsxAttributeLike;
  /**
   * Inserts attributes into the element.
   */
  insertAttributes(
    index: number,
    attributes: ReadonlyArray<OptionalKind<JsxAttributeStructure> | JsxSpreadAttributeStructure>,
  ): JsxAttributeLike[];
}

export function JsxAttributedNode<T extends Constructor<JsxAttributedNodeExtensionType>>(Base: T): Constructor<JsxAttributedNode> & T {
  return class extends Base implements JsxAttributedNode {
    getAttributes() {
      return this.compilerNode.attributes.properties.map(p => this._getNodeFromCompilerNode(p));
    }

    getAttributeOrThrow(nameOrFindFunction: string | ((attribute: JsxAttributeLike) => boolean)) {
      return errors.throwIfNullOrUndefined(
        this.getAttribute(nameOrFindFunction),
        () => getNotFoundErrorMessageForNameOrFindFunction("attribute", nameOrFindFunction),
      );
    }

    getAttribute(nameOrFindFunction: string | ((attribute: JsxAttributeLike) => boolean)) {
      const properties = this.compilerNode.attributes.properties;
      if (typeof nameOrFindFunction === "string") {
        const sourceFile = this._sourceFile.compilerNode;
        for (let i = 0; i < properties.length; i++) {
          const prop = properties[i];
          if (prop.kind === SyntaxKind.JsxAttribute && compilerNodeTextEquals(prop.name, nameOrFindFunction, sourceFile))
            return this._getNodeFromCompilerNode(prop);
        }
        return undefined;
      }

      for (let i = 0; i < properties.length; i++) {
        const node = this._getNodeFromCompilerNode(properties[i]);
        if (nameOrFindFunction(node))
          return node;
      }
      return undefined;
    }

    addAttribute(structure: OptionalKind<JsxAttributeStructure> | JsxSpreadAttributeStructure) {
      return this.addAttributes([structure])[0];
    }

    addAttributes(structures: ReadonlyArray<OptionalKind<JsxAttributeStructure> | JsxSpreadAttributeStructure>) {
      return this.insertAttributes(this.compilerNode.attributes.properties.length, structures);
    }

    insertAttribute(index: number, structure: OptionalKind<JsxAttributeStructure> | JsxSpreadAttributeStructure) {
      return this.insertAttributes(index, [structure])[0];
    }

    insertAttributes(index: number, structures: ReadonlyArray<OptionalKind<JsxAttributeStructure> | JsxSpreadAttributeStructure>) {
      if (structures.length === 0)
        return [];

      const originalChildrenCount = this.compilerNode.attributes.properties.length;
      index = verifyAndGetIndex(index, originalChildrenCount);

      const attributesSyntaxList = this.getNodeProperty("attributes").getFirstChildByKindOrThrow(SyntaxKind.SyntaxList);
      const insertPos = index === 0 ? attributesSyntaxList.getPos() : this.compilerNode.attributes.properties[index - 1].end;
      const useNewLines = isEachAttributeOnOwnLine(this, attributesSyntaxList.getPos());
      const writer = useNewLines
        ? getWriterWithFirstAttributeIndentation(this)
        : needsQueuedIndentationForJsxAttributes(structures)
        ? this._getWriterWithQueuedChildIndentation()
        : this._getWriter();
      const attributePrinter = this._context.structurePrinterFactory.forJsxAttributeDecider();
      const structuresPrinter = useNewLines
        ? new NewLineFormattingStructuresPrinter(attributePrinter)
        : new SpaceFormattingStructuresPrinter(attributePrinter);
      structuresPrinter.printText(writer, structures);

      insertIntoParentTextRange({
        insertPos,
        newText: (useNewLines ? this._context.manipulationSettings.getNewLineKindAsString() : " ") + writer.toString(),
        parent: attributesSyntaxList,
      });

      return getNodesToReturn(originalChildrenCount, this.getAttributes(), index, false);
    }

    set(structure: Partial<JsxAttributedNodeStructure>) {
      callBaseSet(Base.prototype, this, structure);

      if (structure.attributes != null) {
        const existingAttributes = this.getAttributes();
        if (existingAttributes.length === 1)
          existingAttributes[0].remove();
        else if (existingAttributes.length > 1) {
          const firstStart = existingAttributes[0].getStart();
          const lastEnd = existingAttributes[existingAttributes.length - 1].getEnd();
          const slashIdx = this._sourceFile.compilerNode.text.indexOf("/", firstStart);
          if (slashIdx !== -1 && slashIdx < lastEnd) {
            for (const attr of existingAttributes)
              attr.remove();
          } else {
            removeChildren({
              children: existingAttributes,
              removePrecedingNewLines: true,
              removePrecedingSpaces: true,
            });
          }
        }
        this.addAttributes(structure.attributes);
      }

      return this;
    }

    getStructure(): JsxAttributedNodeStructure {
      return callBaseGetStructure<JsxAttributedNodeStructure>(Base.prototype, this, {
        attributes: this.getAttributes().map(a => a.getStructure()),
      });
    }
  };
}

/** Gets if the node has attributes and each one starts on a new line (ex. after the tag name). */
function isEachAttributeOnOwnLine(node: JsxAttributedNodeExtensionType, attributesPos: number) {
  const attributes = node.compilerNode.attributes.properties;
  if (attributes.length === 0)
    return false;

  const sourceFile = node._sourceFile.compilerNode;
  let previousEnd = attributesPos;
  for (let i = 0; i < attributes.length; i++) {
    if (!hasNewLineInRange(sourceFile.text, previousEnd, attributes[i].getStart(sourceFile)))
      return false;
    previousEnd = attributes[i].end;
  }
  return true;
}

function getWriterWithFirstAttributeIndentation(node: JsxAttributedNode & JsxAttributedNodeExtensionType) {
  const writer = node._getWriter();
  writer.setIndentationLevel(getLineIndentation(node.getAttributes()[0]));
  return writer;
}

function needsQueuedIndentationForJsxAttributes(
  structures: ReadonlyArray<OptionalKind<JsxAttributeStructure> | JsxSpreadAttributeStructure>,
): boolean {
  for (let i = 0; i < structures.length; i++) {
    const s = structures[i];
    if (s.leadingTrivia != null || s.trailingTrivia != null)
      return true;
    if ("expression" in s) {
      if (typeof s.expression !== "string" || s.expression.includes("\n") || s.expression.includes("//"))
        return true;
    } else {
      if (typeof s.name === "string") {
        if (s.name.includes("\n") || s.name.includes("//"))
          return true;
      } else if (s.name.namespace.includes("\n") || s.name.name.includes("\n")) {
        return true;
      }
      if (s.initializer != null && (typeof s.initializer !== "string" || s.initializer.includes("\n") || s.initializer.includes("//")))
        return true;
    }
  }
  return false;
}
