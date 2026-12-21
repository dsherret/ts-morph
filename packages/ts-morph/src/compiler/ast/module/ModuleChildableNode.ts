import { errors, SyntaxKind } from "@ts-morph/common";
import { Constructor } from "../../../types";
import { Node } from "../common";
import { ModuleDeclaration } from "./ModuleDeclaration";

export type ModuleChildableNodeExtensionType = Node;

export interface ModuleChildableNode {
  /**
   * Gets the parent module declaration or undefined if it doesn't exist.
   */
  getParentModule(): ModuleDeclaration | undefined;

  /**
   * Gets the parent module declaration or throws if it doesn't exist.
   */
  getParentModuleOrThrow(message?: string | (() => string)): ModuleDeclaration;
}

export function ModuleChildableNode<T extends Constructor<ModuleChildableNodeExtensionType>>(Base: T): Constructor<ModuleChildableNode> & T {
  return class extends Base implements ModuleChildableNode {
    getParentModuleOrThrow(message?: string | (() => string)) {
      return errors.throwIfNullOrUndefined(this.getParentModule(), message ?? "Expected to find the parent module declaration.", this);
    }

    getParentModule() {
      let parent = this.compilerNode.parent;
      if (parent == null)
        this.getParentOrThrow();
      if (parent!.kind !== SyntaxKind.ModuleBlock)
        return undefined;

      while (parent!.parent != null && parent!.parent.kind === SyntaxKind.ModuleDeclaration)
        parent = parent!.parent;

      if (parent!.parent == null)
        this._getNodeFromCompilerNode(parent!).getParentOrThrow();

      return this._getNodeFromCompilerNode(parent!) as ModuleDeclaration;
    }
  };
}
