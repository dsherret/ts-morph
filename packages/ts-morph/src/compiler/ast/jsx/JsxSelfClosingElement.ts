import { ts } from "@ts-morph/common";
import { removeJsxElement } from "../../../manipulation";
import { JsxSelfClosingElementSpecificStructure, JsxSelfClosingElementStructure, StructureKind } from "../../../structures";
import { TypeArgumentedNode } from "../base";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { PrimaryExpression } from "../expression";
import { JsxAttributedNode, JsxTagNamedNode } from "./base";

const createBase = <T extends typeof PrimaryExpression>(ctor: T) => TypeArgumentedNode(JsxAttributedNode(JsxTagNamedNode(ctor)));
export const JsxSelfClosingElementBase = createBase(PrimaryExpression);
export class JsxSelfClosingElement extends JsxSelfClosingElementBase<ts.JsxSelfClosingElement> {
  /**
   * Removes this JSX self-closing element.
   * @throws InvalidOperationError when the parent does not allow removing this node.
   */
  remove() {
    removeJsxElement(this);
  }

  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   */
  set(structure: Partial<JsxSelfClosingElementStructure>) {
    callBaseSet(JsxSelfClosingElementBase.prototype, this, structure);
    return this;
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): JsxSelfClosingElementStructure {
    return callBaseGetStructure<JsxSelfClosingElementSpecificStructure>(JsxSelfClosingElementBase.prototype, this, {
      kind: StructureKind.JsxSelfClosingElement,
    });
  }
}
