import { errors, ts } from "@ts-morph/common";
import { JsxTagNamedNodeStructure } from "../../../../structures";
import { Constructor } from "../../../../types";
import { JsxTagNameExpression } from "../../aliases";
import { callBaseGetStructure } from "../../callBaseGetStructure";
import { callBaseSet } from "../../callBaseSet";
import { Node } from "../../common";
import { getCompilerNodeText } from "../../name/helpers/compilerNodeNameHelpers";

export type JsxTagNamedNodeExtensionType = Node<ts.Node & { tagName: ts.JsxTagNameExpression }>;

export interface JsxTagNamedNode {
  /**
   * Gets the tag name of the JSX element.
   */
  getTagName(): string;
  /**
   * Sets the tag name of the JSX element.
   * @param name - New tag name.
   */
  setTagName(name: string): this;
  /**
   * Gets the tag name of the JSX closing element.
   */
  getTagNameNode(): JsxTagNameExpression;
}

export function JsxTagNamedNode<T extends Constructor<JsxTagNamedNodeExtensionType>>(Base: T): Constructor<JsxTagNamedNode> & T {
  return class extends Base implements JsxTagNamedNode {
    getTagName() {
      return getCompilerNodeText(this.compilerNode.tagName, this._sourceFile.compilerNode);
    }

    setTagName(name: string) {
      errors.throwIfWhitespaceOrNotString(name, "name");
      if (this.getTagName() === name)
        return this;
      this.getTagNameNode().replaceWithText(name);
      return this;
    }

    /**
     * Gets the tag name of the JSX element.
     */
    getTagNameNode() {
      return this._getNodeFromCompilerNode(this.compilerNode.tagName) as JsxTagNameExpression;
    }

    set(structure: Partial<JsxTagNamedNodeStructure>) {
      callBaseSet(Base.prototype, this, structure);

      if (structure.name != null)
        this.setTagName(structure.name);

      return this;
    }

    getStructure(): JsxTagNamedNodeStructure {
      return callBaseGetStructure<JsxTagNamedNodeStructure>(Base.prototype, this, {
        name: this.getTagName(),
      });
    }
  };
}
