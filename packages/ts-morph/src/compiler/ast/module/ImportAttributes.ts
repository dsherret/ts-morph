import { ts } from "@ts-morph/common";
import { removeChildren } from "../../../manipulation";
import { ImportAttributeStructure, OptionalKind } from "../../../structures";
import { Node } from "../common";
import { ImportAttribute } from "./ImportAttribute";

export const ImportAttributesBase = Node;
export class ImportAttributes extends ImportAttributesBase<ts.ImportAttributes> {
  /** Sets the elements in the import attributes */
  setElements(elements: ReadonlyArray<OptionalKind<ImportAttributeStructure>>) {
    const parent = this.getParent();
    if (Node.isImportTypeNode(parent) && this.getWidth() === 0) {
      parent.setAttributes(elements);
      return this;
    }

    this.replaceWithText(writer => {
      const structurePrinter = this._context.structurePrinterFactory.forImportAttribute();
      if (Node.isImportTypeNode(parent))
        structurePrinter.printInlineElements(writer, elements);
      else
        structurePrinter.printAttributes(writer, elements);
    });
    return this;
  }

  /** Gets the elements of the import attributes. */
  getElements(): ImportAttribute[] {
    return this.compilerNode.attributes.map(e => this._getNodeFromCompilerNode(e));
  }

  /** Removes the assert clause. */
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
}
