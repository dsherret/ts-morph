import { SyntaxKind, ts } from "@ts-morph/common";
import * as getStructureFuncs from "../../../manipulation/helpers/getStructureFunctions";
import {
  ConstructorDeclarationOverloadStructure,
  ConstructorDeclarationSpecificStructure,
  ConstructorDeclarationStructure,
  OptionalKind,
  StructureKind,
} from "../../../structures";
import { isNodeAmbientOrInAmbientContext } from "../../../utils";
import {
  BodyableNode,
  ChildOrderableNode,
  JSDocableNode,
  ModifierableNode,
  ReferenceFindableNode,
  ScopedNode,
  SignaturedDeclaration,
  TextInsertableNode,
  TypeParameteredNode,
} from "../base";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { FunctionLikeDeclaration, getOverloadsCount, insertOverloads, OverloadableNode, removeOverloads } from "../function";
import { ClassElement } from "./ClassElement";

const createBase = <T extends typeof ClassElement>(ctor: T) =>
  ReferenceFindableNode(ChildOrderableNode(TextInsertableNode(OverloadableNode(
    ScopedNode(FunctionLikeDeclaration(BodyableNode(ctor))),
  ))));
export const ConstructorDeclarationBase = createBase(ClassElement);
const createOverloadBase = <T extends typeof ClassElement>(ctor: T) =>
  TypeParameteredNode(JSDocableNode(
    ChildOrderableNode(TextInsertableNode(ScopedNode(ModifierableNode(SignaturedDeclaration(ctor))))),
  ));
export const ConstructorDeclarationOverloadBase = createOverloadBase(ClassElement);
export class ConstructorDeclaration extends ConstructorDeclarationBase<ts.ConstructorDeclaration> {
  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   */
  set(structure: Partial<ConstructorDeclarationStructure>) {
    callBaseSet(ConstructorDeclarationBase.prototype, this, structure);

    if (structure.overloads != null) {
      removeOverloads(this.getOverloads());
      this.addOverloads(structure.overloads);
    }

    return this;
  }

  /**
   * Add a constructor overload.
   * @param structure - Structure to add.
   */
  addOverload(structure: OptionalKind<ConstructorDeclarationOverloadStructure>) {
    return this.addOverloads([structure])[0];
  }

  /**
   * Add constructor overloads.
   * @param structures - Structures to add.
   */
  addOverloads(structures: ReadonlyArray<OptionalKind<ConstructorDeclarationOverloadStructure>>) {
    return this.insertOverloads(getOverloadsCount(this), structures);
  }

  /**
   * Inserts a constructor overload.
   * @param index - Child index to insert at.
   * @param structure - Structures to insert.
   */
  insertOverload(index: number, structure: OptionalKind<ConstructorDeclarationOverloadStructure>) {
    return this.insertOverloads(index, [structure])[0];
  }

  /**
   * Inserts constructor overloads.
   * @param index - Child index to insert at.
   * @param structures - Structures to insert.
   */
  insertOverloads(index: number, structures: ReadonlyArray<OptionalKind<ConstructorDeclarationOverloadStructure>>) {
    const printer = this._context.structurePrinterFactory.forConstructorDeclaration({
      isAmbient: isNodeAmbientOrInAmbientContext(this),
    });

    return insertOverloads<ConstructorDeclaration, OptionalKind<ConstructorDeclarationOverloadStructure>>({
      node: this,
      index,
      structures,
      printStructure: (writer, structure) => {
        printer.printOverload(writer, structure);
      },
      getThisStructure: getStructureFuncs.fromConstructorDeclarationOverload,
      expectedSyntaxKind: SyntaxKind.Constructor,
    });
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): ConstructorDeclarationStructure | ConstructorDeclarationOverloadStructure {
    const isOverload = this.isOverload();
    const hasImplementation = !isOverload || this.getImplementation() != null;
    if (hasImplementation && isOverload)
      return this._getOverloadStructure();

    return this._getStructureWithOverloads(hasImplementation ? this.getOverloads() : undefined);
  }

  /** @internal */
  _getOverloadStructure(): ConstructorDeclarationOverloadStructure {
    return callBaseGetStructure<any>(ConstructorDeclarationOverloadBase.prototype, this, {
      kind: StructureKind.ConstructorOverload,
    }) as ConstructorDeclarationOverloadStructure;
  }

  /** @internal */
  _getStructureWithOverloads(overloads: ReadonlyArray<ConstructorDeclaration> | undefined): ConstructorDeclarationStructure {
    const specificStructure: ConstructorDeclarationSpecificStructure = overloads != null
      ? {
        kind: StructureKind.Constructor,
        overloads: overloads.map(o => o._getOverloadStructure()),
      }
      : { kind: StructureKind.Constructor };
    return callBaseGetStructure<any>(
      ConstructorDeclarationBase.prototype,
      this,
      specificStructure,
    ) as ConstructorDeclarationStructure;
  }
}
