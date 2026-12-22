import { ts } from "@ts-morph/common";
import { WriterFunction } from "../../../types";
import { replaceTypeNodeChild } from "./helpers/typeNodeHelpers";
import { TypeNode } from "./TypeNode";

export class ConditionalTypeNode extends TypeNode<ts.ConditionalTypeNode> {
  /**
   * Gets the conditional type node's check type.
   *
   * Ex. In `CheckType extends ExtendsType ? TrueType : FalseType` returns `CheckType`.
   */
  getCheckType() {
    return this._getNodeFromCompilerNode(this.compilerNode.checkType);
  }

  /**
   * Sets the conditional type node's check type.
   * @param textOrWriterFunction - Text or writer function to set the check type with.
   */
  setCheckType(textOrWriterFunction: string | WriterFunction): this {
    replaceTypeNodeChild({
      parent: this,
      child: this.getCheckType(),
      textOrWriterFunction,
      precedence: "conditionalCheck",
      disallowLineBreakAfter: true,
    });
    return this;
  }

  /**
   * Gets the conditional type node's extends type.
   *
   * Ex. In `CheckType extends ExtendsType ? TrueType : FalseType` returns `ExtendsType`.
   */
  getExtendsType() {
    return this._getNodeFromCompilerNode(this.compilerNode.extendsType);
  }

  /**
   * Sets the conditional type node's extends type.
   * @param textOrWriterFunction - Text or writer function to set the extends type with.
   */
  setExtendsType(textOrWriterFunction: string | WriterFunction): this {
    replaceTypeNodeChild({
      parent: this,
      child: this.getExtendsType(),
      textOrWriterFunction,
      precedence: "conditionalExtends",
    });
    return this;
  }

  /**
   * Gets the conditional type node's true type.
   *
   * Ex. In `CheckType extends ExtendsType ? TrueType : FalseType` returns `TrueType`.
   */
  getTrueType() {
    return this._getNodeFromCompilerNode(this.compilerNode.trueType);
  }

  /**
   * Sets the conditional type node's true type.
   * @param textOrWriterFunction - Text or writer function to set the true type with.
   */
  setTrueType(textOrWriterFunction: string | WriterFunction): this {
    replaceTypeNodeChild({
      parent: this,
      child: this.getTrueType(),
      textOrWriterFunction,
      precedence: "none",
    });
    return this;
  }

  /**
   * Gets the conditional type node's false type.
   *
   * Ex. In `CheckType extends ExtendsType ? TrueType : FalseType` returns `FalseType`.
   */
  getFalseType() {
    return this._getNodeFromCompilerNode(this.compilerNode.falseType);
  }

  /**
   * Sets the conditional type node's false type.
   * @param textOrWriterFunction - Text or writer function to set the false type with.
   */
  setFalseType(textOrWriterFunction: string | WriterFunction): this {
    replaceTypeNodeChild({
      parent: this,
      child: this.getFalseType(),
      textOrWriterFunction,
      precedence: "none",
    });
    return this;
  }
}
