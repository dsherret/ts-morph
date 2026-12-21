import { errors, SyntaxKind, ts } from "@ts-morph/common";
import { GetAccessorDeclarationSpecificStructure, GetAccessorDeclarationStructure, StructureKind } from "../../../structures";
import {
  BodyableNode,
  ChildOrderableNode,
  DecoratableNode,
  OverrideableNode,
  PropertyNamedNode,
  ScopedNode,
  StaticableNode,
  TextInsertableNode,
} from "../base";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { FunctionLikeDeclaration } from "../function";
import { compilerNodeTextEquals, getCompilerNodeText, hasCompilerModifier } from "../name/helpers/compilerNodeNameHelpers";
import { AbstractableNode } from "./base";
import { ClassElement } from "./ClassElement";
import { SetAccessorDeclaration } from "./SetAccessorDeclaration";

const createBase = <T extends typeof ClassElement>(ctor: T) =>
  ChildOrderableNode(TextInsertableNode(OverrideableNode(DecoratableNode(
    AbstractableNode(ScopedNode(StaticableNode(FunctionLikeDeclaration(BodyableNode(PropertyNamedNode(ctor)))))),
  ))));
export const GetAccessorDeclarationBase = createBase(ClassElement);
export class GetAccessorDeclaration extends GetAccessorDeclarationBase<ts.GetAccessorDeclaration> {
  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   */
  set(structure: Partial<GetAccessorDeclarationStructure>) {
    callBaseSet(GetAccessorDeclarationBase.prototype, this, structure);
    return this;
  }

  /**
   * Gets the corresponding set accessor if one exists.
   */
  getSetAccessor(): SetAccessorDeclaration | undefined {
    const parent = this.compilerNode.parent ?? this.getParentOrThrow().compilerNode;
    const sourceFile = this._sourceFile.compilerNode;
    const thisName = getCompilerNodeText(this.compilerNode.name, sourceFile);
    const isStatic = hasCompilerModifier(this.compilerNode, SyntaxKind.StaticKeyword);

    const siblings: ts.NodeArray<ts.Node> | undefined = (parent as ts.ClassLikeDeclaration).members
      ?? (parent.kind === SyntaxKind.ObjectLiteralExpression ? (parent as ts.ObjectLiteralExpression).properties : undefined);
    if (siblings != null) {
      for (let i = 0; i < siblings.length; i++) {
        const sibling = siblings[i];
        if (
          sibling.kind === SyntaxKind.SetAccessor
          && hasCompilerModifier(sibling, SyntaxKind.StaticKeyword) === isStatic
          && compilerNodeTextEquals((sibling as ts.SetAccessorDeclaration).name, thisName, sourceFile)
        ) {
          return this._getNodeFromCompilerNode(sibling as ts.SetAccessorDeclaration);
        }
      }
      return undefined;
    }

    const found = parent.forEachChild(sibling =>
      sibling.kind === SyntaxKind.SetAccessor
        && hasCompilerModifier(sibling, SyntaxKind.StaticKeyword) === isStatic
        && compilerNodeTextEquals((sibling as ts.SetAccessorDeclaration).name, thisName, sourceFile)
        ? sibling as ts.SetAccessorDeclaration
        : undefined
    );
    return found != null ? this._getNodeFromCompilerNode(found) : undefined;
  }

  /**
   * Gets the corresponding set accessor or throws if not exists.
   */
  getSetAccessorOrThrow(message?: string | (() => string)): SetAccessorDeclaration {
    return errors.throwIfNullOrUndefined(
      this.getSetAccessor(),
      message ?? (() => `Expected to find a corresponding set accessor for ${this.getName()}.`),
      this,
    );
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): GetAccessorDeclarationStructure {
    return callBaseGetStructure<GetAccessorDeclarationSpecificStructure>(GetAccessorDeclarationBase.prototype, this, {
      kind: StructureKind.GetAccessor,
    }) as any as GetAccessorDeclarationStructure;
  }
}
