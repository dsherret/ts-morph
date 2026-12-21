import { ts } from "@ts-morph/common";
import { NamedNodeStructure } from "../../../../structures";
import { Constructor } from "../../../../types";
import { callBaseGetStructure } from "../../callBaseGetStructure";
import { callBaseSet } from "../../callBaseSet";
import { Node } from "../../common";
import { CompilerNodeToWrappedType } from "../../CompilerNodeToWrappedType";

export interface NamedNodeSpecificBase<TNode extends Node> {
  /**
   * Gets the name node.
   */
  getNameNode(): TNode;
  /**
   * Gets the name as a string.
   */
  getName(): string;
}

export type NamedNodeBaseExtensionType<TCompilerNode extends ts.Node> = Node<ts.Node & { name: TCompilerNode }>;
export function NamedNodeBase<TCompilerNode extends ts.Node, U extends Constructor<NamedNodeBaseExtensionType<TCompilerNode>>>(
  Base: U,
  formatName?: (node: Node, name: string) => string,
): Constructor<NamedNodeSpecificBase<CompilerNodeToWrappedType<TCompilerNode>>> & U {
  return class extends Base implements NamedNodeSpecificBase<CompilerNodeToWrappedType<TCompilerNode>> {
    getNameNode() {
      return this._getNodeFromCompilerNode(this.compilerNode.name);
    }

    getName() {
      const name = this.compilerNode.name;
      if (ts.isIdentifier(name) || ts.isPrivateIdentifier(name))
        return name.text;
      const sourceFile = this._sourceFile.compilerNode;
      return sourceFile.text.substring(name.getStart(sourceFile), name.end);
    }

    set(structure: Partial<NamedNodeStructure>) {
      callBaseSet(Base.prototype, this, structure);

      // do not rename here—don't use language service
      if (structure.name != null) {
        const currentName = this.getName();
        if (currentName !== structure.name) {
          const formattedName = formatName != null ? formatName(this, structure.name) : structure.name;
          if (currentName !== formattedName)
            this.getNameNode().replaceWithText(formattedName);
        }
      }

      return this;
    }

    getStructure() {
      return callBaseGetStructure<NamedNodeStructure>(Base.prototype, this, {
        name: this.getName(),
      });
    }
  };
}
