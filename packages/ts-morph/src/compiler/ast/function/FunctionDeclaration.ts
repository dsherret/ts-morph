import { SyntaxKind, ts } from "@ts-morph/common";
import { removeOverloadableStatementedNodeChild } from "../../../manipulation";
import * as getStructureFuncs from "../../../manipulation/helpers/getStructureFunctions";
import {
  FunctionDeclarationOverloadStructure,
  FunctionDeclarationSpecificStructure,
  FunctionDeclarationStructure,
  OptionalKind,
  StructureKind,
} from "../../../structures";
import {
  AmbientableNode,
  AsyncableNode,
  BodyableNode,
  ExportableNode,
  GeneratorableNode,
  JSDocableNode,
  ModifierableNode,
  NameableNode,
  SignaturedDeclaration,
  TextInsertableNode,
  TypeParameteredNode,
  UnwrappableNode,
} from "../base";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { ModuleChildableNode } from "../module";
import { Statement } from "../statement";
import { FunctionLikeDeclaration } from "./FunctionLikeDeclaration";
import { getOverloadsCount, insertOverloads, OverloadableNode, removeOverloads } from "./OverloadableNode";

const createBase = <T extends typeof Statement>(ctor: T) =>
  UnwrappableNode(TextInsertableNode(OverloadableNode(
    BodyableNode(AsyncableNode(GeneratorableNode(AmbientableNode(ExportableNode(FunctionLikeDeclaration(
      ModuleChildableNode(NameableNode(ctor)),
    )))))),
  )));
export const FunctionDeclarationBase = createBase(Statement);
const createOverloadBase = <T extends typeof Statement>(ctor: T) =>
  UnwrappableNode(TextInsertableNode(
    AsyncableNode(GeneratorableNode(SignaturedDeclaration(AmbientableNode(ModuleChildableNode(JSDocableNode(
      TypeParameteredNode(ExportableNode(ModifierableNode(ctor))),
    )))))),
  ));
export const FunctionDeclarationOverloadBase = createOverloadBase(Statement);

export class FunctionDeclaration extends FunctionDeclarationBase<ts.FunctionDeclaration> {
  /**
   * Adds a function overload.
   * @param structure - Structure of the overload.
   */
  addOverload(structure: OptionalKind<FunctionDeclarationOverloadStructure>) {
    return this.addOverloads([structure])[0];
  }

  /**
   * Adds function overloads.
   * @param structures - Structures of the overloads.
   */
  addOverloads(structures: ReadonlyArray<OptionalKind<FunctionDeclarationOverloadStructure>>) {
    return this.insertOverloads(getOverloadsCount(this), structures);
  }

  /**
   * Inserts a function overload.
   * @param index - Child index to insert at.
   * @param structure - Structure of the overload.
   */
  insertOverload(index: number, structure: OptionalKind<FunctionDeclarationOverloadStructure>) {
    return this.insertOverloads(index, [structure])[0];
  }

  /**
   * Inserts function overloads.
   * @param index - Child index to insert at.
   * @param structure - Structures of the overloads.
   */
  insertOverloads(index: number, structures: ReadonlyArray<OptionalKind<FunctionDeclarationOverloadStructure>>) {
    const thisName = this.getName();
    const printer = this._context.structurePrinterFactory.forFunctionDeclaration({
      isAmbient: this.isAmbient(),
    });

    return insertOverloads<FunctionDeclaration, OptionalKind<FunctionDeclarationOverloadStructure>>({
      node: this,
      index,
      structures,
      printStructure: (writer, structure) => {
        printer.printOverload(writer, thisName, structure);
      },
      getThisStructure: getStructureFuncs.fromFunctionDeclarationOverload,
      expectedSyntaxKind: SyntaxKind.FunctionDeclaration,
    });
  }

  /**
   * Removes this function declaration.
   */
  remove() {
    if (ts.isIfStatement(this.compilerNode.parent))
      super.remove();
    else
      removeOverloadableStatementedNodeChild(this);
  }

  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   */
  set(structure: Partial<FunctionDeclarationStructure>) {
    callBaseSet(FunctionDeclarationBase.prototype, this, structure);

    if (structure.overloads != null) {
      removeOverloads(this.getOverloads());
      this.addOverloads(structure.overloads);
    }

    return this;
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): FunctionDeclarationStructure | FunctionDeclarationOverloadStructure {
    const isOverload = this.isOverload();
    const hasImplementation = !isOverload || this.getImplementation() != null;
    if (hasImplementation && isOverload)
      return this._getOverloadStructure();

    return this._getStructureWithOverloads(hasImplementation ? this.getOverloads() : undefined);
  }

  /** @internal */
  _getOverloadStructure(): FunctionDeclarationOverloadStructure {
    return callBaseGetStructure<any>(FunctionDeclarationOverloadBase.prototype, this, {
      kind: StructureKind.FunctionOverload,
    }) as FunctionDeclarationOverloadStructure;
  }

  /** @internal */
  _getStructureWithOverloads(overloads: ReadonlyArray<FunctionDeclaration> | undefined): FunctionDeclarationStructure {
    const specificStructure: FunctionDeclarationSpecificStructure = overloads != null
      ? {
        kind: StructureKind.Function,
        overloads: overloads.map(o => o._getOverloadStructure()),
      }
      : { kind: StructureKind.Function };
    return callBaseGetStructure<any>(FunctionDeclarationBase.prototype, this, specificStructure) as FunctionDeclarationStructure;
  }
}
