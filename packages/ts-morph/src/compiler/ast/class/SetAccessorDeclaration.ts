import { errors, SyntaxKind, ts } from "@ts-morph/common";
import { SetAccessorDeclarationSpecificStructure, SetAccessorDeclarationStructure, StructureKind } from "../../../structures";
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
import { GetAccessorDeclaration } from "./GetAccessorDeclaration";

const createBase = <T extends typeof ClassElement>(ctor: T) =>
  ChildOrderableNode(TextInsertableNode(OverrideableNode(
    DecoratableNode(AbstractableNode(ScopedNode(StaticableNode(FunctionLikeDeclaration(BodyableNode(PropertyNamedNode(ctor))))))),
  )));
export const SetAccessorDeclarationBase = createBase(ClassElement);
export class SetAccessorDeclaration extends SetAccessorDeclarationBase<ts.SetAccessorDeclaration> {
  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   */
  set(structure: Partial<SetAccessorDeclarationStructure>) {
    callBaseSet(SetAccessorDeclarationBase.prototype, this, structure);
    return this;
  }

  /**
   * Gets the corresponding get accessor if one exists.
   */
  getGetAccessor(): GetAccessorDeclaration | undefined {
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
          sibling.kind === SyntaxKind.GetAccessor
          && hasCompilerModifier(sibling, SyntaxKind.StaticKeyword) === isStatic
          && compilerNodeTextEquals((sibling as ts.GetAccessorDeclaration).name, thisName, sourceFile)
        ) {
          return this._getNodeFromCompilerNode(sibling as ts.GetAccessorDeclaration);
        }
      }
      return undefined;
    }

    const found = parent.forEachChild(sibling =>
      sibling.kind === SyntaxKind.GetAccessor
        && hasCompilerModifier(sibling, SyntaxKind.StaticKeyword) === isStatic
        && compilerNodeTextEquals((sibling as ts.GetAccessorDeclaration).name, thisName, sourceFile)
        ? sibling as ts.GetAccessorDeclaration
        : undefined
    );
    return found != null ? this._getNodeFromCompilerNode(found) : undefined;
  }

  /**
   * Gets the corresponding get accessor or throws if not exists.
   */
  getGetAccessorOrThrow(message?: string | (() => string)): GetAccessorDeclaration {
    return errors.throwIfNullOrUndefined(
      this.getGetAccessor(),
      message ?? (() => `Expected to find a corresponding get accessor for ${this.getName()}.`),
      this,
    );
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): SetAccessorDeclarationStructure {
    return callBaseGetStructure<SetAccessorDeclarationSpecificStructure>(SetAccessorDeclarationBase.prototype, this, {
      kind: StructureKind.SetAccessor,
    }) as any as SetAccessorDeclarationStructure;
  }
}
