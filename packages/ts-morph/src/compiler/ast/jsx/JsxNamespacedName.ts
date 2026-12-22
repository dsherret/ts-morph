import { errors, ts } from "@ts-morph/common";
import { JsxNamespacedNameStructure } from "../../../structures";
import { Node } from "../common";

export const JsxNamespacedNameBase = Node;
export class JsxNamespacedName extends JsxNamespacedNameBase<ts.JsxNamespacedName> {
  /** Gets the namespace text. */
  getNamespace(): string {
    return this.getNamespaceNode().getText();
  }

  /** Gets the namespace name node. */
  getNamespaceNode() {
    return this._getNodeFromCompilerNode(this.compilerNode.namespace);
  }

  /**
   * Sets the namespace text.
   * @param namespace - New namespace name.
   */
  setNamespace(namespace: string): this {
    errors.throwIfWhitespaceOrNotString(namespace, "namespace");
    this.getNamespaceNode().replaceWithText(namespace);
    return this;
  }

  /** Gets the name text. */
  getName(): string {
    return this.getNameNode().getText();
  }

  /** Gets the name node. */
  getNameNode() {
    return this._getNodeFromCompilerNode(this.compilerNode.name);
  }

  /**
   * Sets the name text.
   * @param name - New name.
   */
  setName(name: string): this {
    errors.throwIfWhitespaceOrNotString(name, "name");
    this.getNameNode().replaceWithText(name);
    return this;
  }

  set(structure: JsxNamespacedNameStructure) {
    this.setNamespace(structure.namespace);
    this.setName(structure.name);
    return this;
  }

  getStructure(): JsxNamespacedNameStructure {
    return {
      namespace: this.getNamespace(),
      name: this.getName(),
    };
  }
}
