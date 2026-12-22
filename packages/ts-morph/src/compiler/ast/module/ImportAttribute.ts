import { errors, ts } from "@ts-morph/common";
import { insertIntoParentTextRange, removeCommaSeparatedChild } from "../../../manipulation";
import { ImportAttributeStructure, ImportAttributeStructureSpecificStructure, StructureKind } from "../../../structures";
import { WriterFunction } from "../../../types";
import { getTextFromStringOrWriter } from "../../../utils";
import { ChildOrderableNode, ImportAttributeNamedNode } from "../base";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { Node } from "../common";
import { Expression } from "../expression";

const createBase = <T extends typeof Node>(ctor: T) => ChildOrderableNode(ImportAttributeNamedNode(ctor));
export const ImportAttributeBase = createBase(Node);
export class ImportAttribute extends ImportAttributeBase<ts.ImportAttribute> {
  /** Gets the value of the assert entry. */
  getValue(): Expression {
    return this._getNodeFromCompilerNode(this.compilerNode.value);
  }

  /**
   * Sets the value of the import attribute.
   * @param value - Value text or writer function. Quote this when providing a string literal.
   */
  setValue(value: string | WriterFunction): this {
    const text = getTextFromStringOrWriter(this._getWriterWithQueuedChildIndentation(), value);
    errors.throwIfWhitespaceOrNotString(text, "value");

    const valueNode = this.getValue();
    insertIntoParentTextRange({
      insertPos: valueNode.getStart(),
      newText: text,
      parent: this,
      replacing: {
        textLength: valueNode.getWidth(),
      },
    });
    return this;
  }

  /** Removes the import attribute. */
  remove() {
    removeCommaSeparatedChild(this);
  }

  /** Sets the name and value. */
  set(structure: Partial<ImportAttributeStructure>) {
    if (structure.value != null)
      errors.throwIfWhitespaceOrNotString(structure.value, "value");

    callBaseSet(ImportAttributeBase.prototype, this, structure);

    if (structure.value != null)
      this.setValue(structure.value);

    return this;
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): ImportAttributeStructure {
    return callBaseGetStructure<ImportAttributeStructureSpecificStructure>(ImportAttributeBase.prototype, this, {
      kind: StructureKind.ImportAttribute,
      value: this.getValue().getText(),
    });
  }
}
