import { errors, ts } from "@ts-morph/common";
import { JSDocableNode, NamedNode } from "../base";
import { Statement } from "../statement";

const createBase = <T extends typeof Statement>(ctor: T) => JSDocableNode(NamedNode(ctor));
export const NamespaceExportDeclarationBase = createBase(Statement);
export class NamespaceExportDeclaration extends NamespaceExportDeclarationBase<ts.NamespaceExportDeclaration> {
  /**
   * Sets the name without renaming references.
   * @param name - New name.
   */
  setName(name: string) {
    errors.throwIfWhitespaceOrNotString(name, "name");
    name = name.trim();
    const nameNode = this.getNameNode();
    if (nameNode.getText() === name)
      return this;

    nameNode.replaceWithText(name);
    return this;
  }
}
