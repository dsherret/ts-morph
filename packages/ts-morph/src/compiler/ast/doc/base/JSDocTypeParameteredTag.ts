import { errors, ts } from "@ts-morph/common";
import { Constructor } from "../../../../types";
import { Node } from "../../common";
import { TypeParameterDeclaration } from "../../type";
import { JSDocTag } from "../JSDocTag";

export type JSDocTypeParameteredTagExtensionType = Node<ts.Node & { typeParameters: ts.NodeArray<ts.TypeParameterDeclaration> }> & JSDocTag;

export interface JSDocTypeParameteredTag {
  /** Gets the type parameters. */
  getTypeParameters(): TypeParameterDeclaration[];
}

export function JSDocTypeParameteredTag<T extends Constructor<JSDocTypeParameteredTagExtensionType>>(Base: T): Constructor<JSDocTypeParameteredTag> & T {
  return class extends Base implements JSDocTypeParameteredTag {
    getTypeParameters() {
      const compilerTypeParameters = this.compilerNode.typeParameters;
      const sourceFile = this._sourceFile.compilerNode;
      const result: TypeParameterDeclaration[] = [];
      for (let i = 0; i < compilerTypeParameters.length; i++) {
        const p = compilerTypeParameters[i];
        // temporary until https://github.com/microsoft/TypeScript/issues/36692 is fixed
        if (p.end - p.getStart(sourceFile) > 0)
          result.push(this._getNodeFromCompilerNode(p));
      }
      return result;
    }
  };
}
