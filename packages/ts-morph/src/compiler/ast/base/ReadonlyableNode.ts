import { errors, SyntaxKind } from "@ts-morph/common";
import { ReadonlyableNodeStructure } from "../../../structures";
import { Constructor } from "../../../types";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { Node } from "../common";
import { ModifierableNode } from "./ModifierableNode";

export type ReadonlyableNodeExtensionType = Node & ModifierableNode;

export interface ReadonlyableNode {
  /**
   * Gets if it's readonly.
   */
  isReadonly(): boolean;
  /**
   * Gets the readonly keyword, or undefined if none exists.
   */
  getReadonlyKeyword(): Node | undefined;
  /**
   * Gets the readonly keyword, or throws if none exists.
   */
  getReadonlyKeywordOrThrow(message?: string | (() => string)): Node;
  /**
   * Sets if this node is readonly.
   * @param value - If readonly or not.
   */
  setIsReadonly(value: boolean): this;
}

export function ReadonlyableNode<T extends Constructor<ReadonlyableNodeExtensionType>>(Base: T): Constructor<ReadonlyableNode> & T {
  return class extends Base implements ReadonlyableNode {
    isReadonly() {
      return this.hasModifier(SyntaxKind.ReadonlyKeyword);
    }

    getReadonlyKeyword() {
      return this.getFirstModifierByKind(SyntaxKind.ReadonlyKeyword);
    }

    getReadonlyKeywordOrThrow(message?: string | (() => string)) {
      return errors.throwIfNullOrUndefined(this.getReadonlyKeyword(), message ?? "Expected to find a readonly keyword.", this);
    }

    setIsReadonly(value: boolean) {
      this.toggleModifier("readonly", value);
      return this;
    }

    set(structure: Partial<ReadonlyableNodeStructure>) {
      callBaseSet(Base.prototype, this, structure);

      if (structure.isReadonly != null)
        this.setIsReadonly(structure.isReadonly);

      return this;
    }

    getStructure() {
      return callBaseGetStructure<ReadonlyableNodeStructure>(Base.prototype, this, {
        isReadonly: this.isReadonly(),
      });
    }
  };
}
