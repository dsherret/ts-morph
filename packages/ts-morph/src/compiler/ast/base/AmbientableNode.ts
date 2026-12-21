import { errors, SyntaxKind, ts } from "@ts-morph/common";
import { AmbientableNodeStructure } from "../../../structures";
import { Constructor } from "../../../types";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { Node } from "../common";
import { ModifierableNode } from "./ModifierableNode";

export type AmbientableNodeExtensionType = Node & ModifierableNode;

export interface AmbientableNode {
  /**
   * If the node has the declare keyword.
   */
  hasDeclareKeyword(): boolean;
  /**
   * Gets the declare keyword or undefined if none exists.
   */
  getDeclareKeyword(): Node | undefined;
  /**
   * Gets the declare keyword or throws if it doesn't exist.
   */
  getDeclareKeywordOrThrow(message?: string | (() => string)): Node;
  /**
   * Gets if the node is ambient.
   */
  isAmbient(): boolean;
  /**
   * Sets if this node has a declare keyword.
   * @param value - To add the declare keyword or not.
   */
  setHasDeclareKeyword(value?: boolean): this;
}

export function AmbientableNode<T extends Constructor<AmbientableNodeExtensionType>>(Base: T): Constructor<AmbientableNode> & T {
  return class extends Base implements AmbientableNode {
    hasDeclareKeyword() {
      return this.hasModifier(SyntaxKind.DeclareKeyword);
    }

    getDeclareKeywordOrThrow(message?: string | (() => string)) {
      return errors.throwIfNullOrUndefined(this.getDeclareKeyword(), message ?? "Expected to find a declare keyword.", this);
    }

    getDeclareKeyword() {
      return this.getFirstModifierByKind(SyntaxKind.DeclareKeyword);
    }

    isAmbient() {
      let current: ts.Node | undefined = this.compilerNode;
      if (this._sourceFile.compilerNode.isDeclarationFile)
        return true;

      while (current != null && current.kind !== SyntaxKind.SourceFile) {
        if (
          current.kind === SyntaxKind.InterfaceDeclaration
          || current.kind === SyntaxKind.TypeAliasDeclaration
          || (ts.getCombinedModifierFlags(current as ts.Declaration) & ts.ModifierFlags.Ambient) === ts.ModifierFlags.Ambient
        ) {
          return true;
        }
        current = current.parent;
      }

      return false;
    }

    setHasDeclareKeyword(value: boolean) {
      this.toggleModifier("declare", value);
      return this;
    }

    set(structure: Partial<AmbientableNodeStructure>) {
      callBaseSet(Base.prototype, this, structure);

      if (structure.hasDeclareKeyword != null)
        this.setHasDeclareKeyword(structure.hasDeclareKeyword);

      return this;
    }

    getStructure() {
      return callBaseGetStructure<AmbientableNodeStructure>(Base.prototype, this, {
        hasDeclareKeyword: this.hasDeclareKeyword(),
      });
    }
  };
}
