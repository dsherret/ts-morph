import { ArrayUtils, ts } from "@ts-morph/common";
import { InterfaceDeclarationSpecificStructure, InterfaceDeclarationStructure, StructureKind } from "../../../structures";
import { ImplementationLocation } from "../../tools";
import { Type } from "../../types";
import {
  AmbientableNode,
  ExportableNode,
  ExtendsClauseableNode,
  HeritageClauseableNode,
  JSDocableNode,
  ModifierableNode,
  NamedNode,
  TextInsertableNode,
  TypeElementMemberedNode,
  TypeParameteredNode,
} from "../base";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { ClassDeclaration } from "../class";
import { ModuleChildableNode } from "../module";
import { Statement } from "../statement";
import { TypeAliasDeclaration } from "../type";

const createBase = <T extends typeof Statement>(ctor: T) =>
  TypeElementMemberedNode(TextInsertableNode(
    ExtendsClauseableNode(HeritageClauseableNode(TypeParameteredNode(JSDocableNode(AmbientableNode(
      ModuleChildableNode(ExportableNode(ModifierableNode(NamedNode(ctor)))),
    ))))),
  ));
export const InterfaceDeclarationBase = createBase(Statement);
export class InterfaceDeclaration extends InterfaceDeclarationBase<ts.InterfaceDeclaration> {
  /**
   * Gets the base types.
   */
  getBaseTypes(): Type[] {
    return this.getType().getBaseTypes();
  }

  /**
   * Gets the base declarations.
   */
  getBaseDeclarations(): (TypeAliasDeclaration | InterfaceDeclaration | ClassDeclaration)[] {
    const result: (TypeAliasDeclaration | InterfaceDeclaration | ClassDeclaration)[] = [];
    const baseTypes = this.getType().getBaseTypes();
    for (let i = 0; i < baseTypes.length; i++) {
      const symbol = baseTypes[i].getSymbol();
      if (symbol == null)
        continue;
      const declarations = symbol.getDeclarations();
      for (let j = 0; j < declarations.length; j++)
        result.push(declarations[j] as TypeAliasDeclaration | InterfaceDeclaration | ClassDeclaration);
    }
    return result;
  }

  /**
   * Gets all the implementations of the interface.
   *
   * This is similar to "go to implementation."
   */
  getImplementations(): ImplementationLocation[] {
    return this.getNameNode().getImplementations();
  }

  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   */
  set(structure: Partial<InterfaceDeclarationStructure>) {
    callBaseSet(InterfaceDeclarationBase.prototype, this, structure);
    return this;
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): InterfaceDeclarationStructure {
    return callBaseGetStructure<InterfaceDeclarationSpecificStructure>(InterfaceDeclarationBase.prototype, this, {
      kind: StructureKind.Interface,
    });
  }
}
