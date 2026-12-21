import { SyntaxKind, ts } from "@ts-morph/common";
import * as getStructureFuncs from "../../../manipulation/helpers/getStructureFunctions";
import {
  MethodDeclarationOverloadStructure,
  MethodDeclarationSpecificStructure,
  MethodDeclarationStructure,
  OptionalKind,
  StructureKind,
} from "../../../structures";
import { isNodeAmbientOrInAmbientContext } from "../../../utils";
import {
  AsyncableNode,
  BodyableNode,
  ChildOrderableNode,
  DecoratableNode,
  GeneratorableNode,
  JSDocableNode,
  ModifierableNode,
  OverrideableNode,
  PropertyNamedNode,
  QuestionTokenableNode,
  ScopedNode,
  SignaturedDeclaration,
  StaticableNode,
  TextInsertableNode,
  TypeParameteredNode,
} from "../base";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { FunctionLikeDeclaration, insertOverloads, OverloadableNode } from "../function";
import { AbstractableNode } from "./base";
import { ClassElement } from "./ClassElement";

const createBase = <T extends typeof ClassElement>(ctor: T) =>
  ChildOrderableNode(TextInsertableNode(OverrideableNode(OverloadableNode(
    BodyableNode(DecoratableNode(AbstractableNode(ScopedNode(QuestionTokenableNode(StaticableNode(AsyncableNode(
      GeneratorableNode(FunctionLikeDeclaration(PropertyNamedNode(ctor))),
    ))))))),
  ))));
export const MethodDeclarationBase = createBase(ClassElement);
const createOverloadBase = <T extends typeof ClassElement>(ctor: T) =>
  JSDocableNode(ChildOrderableNode(
    TextInsertableNode(OverrideableNode(ScopedNode(TypeParameteredNode(AbstractableNode(QuestionTokenableNode(StaticableNode(AsyncableNode(
      ModifierableNode(GeneratorableNode(SignaturedDeclaration(ctor))),
    )))))))),
  ));
export const MethodDeclarationOverloadBase = createOverloadBase(ClassElement);

export class MethodDeclaration extends MethodDeclarationBase<ts.MethodDeclaration> {
  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   */
  set(structure: Partial<MethodDeclarationStructure>) {
    callBaseSet(MethodDeclarationBase.prototype, this, structure);

    if (structure.overloads != null) {
      this.getOverloads().forEach(o => o.remove());
      this.addOverloads(structure.overloads);
    }

    return this;
  }

  /**
   * Add a method overload.
   * @param structure - Structure to add.
   */
  addOverload(structure: OptionalKind<MethodDeclarationOverloadStructure>) {
    return this.addOverloads([structure])[0];
  }

  /**
   * Add method overloads.
   * @param structures - Structures to add.
   */
  addOverloads(structures: ReadonlyArray<OptionalKind<MethodDeclarationOverloadStructure>>) {
    return this.insertOverloads(this.getOverloads().length, structures);
  }

  /**
   * Inserts a method overload.
   * @param index - Child index to insert at.
   * @param structure - Structures to insert.
   */
  insertOverload(index: number, structure: OptionalKind<MethodDeclarationOverloadStructure>) {
    return this.insertOverloads(index, [structure])[0];
  }

  /**
   * Inserts method overloads.
   * @param index - Child index to insert at.
   * @param structures - Structures to insert.
   */
  insertOverloads(index: number, structures: ReadonlyArray<OptionalKind<MethodDeclarationOverloadStructure>>) {
    const thisName = this.getName();
    const printer = this._context.structurePrinterFactory.forMethodDeclaration({
      isAmbient: isNodeAmbientOrInAmbientContext(this),
    });

    return insertOverloads<MethodDeclaration, OptionalKind<MethodDeclarationOverloadStructure>>({
      node: this,
      index,
      structures,
      printStructure: (writer, structure) => {
        printer.printOverload(writer, thisName, structure);
      },
      getThisStructure: getStructureFuncs.fromMethodDeclarationOverload,
      expectedSyntaxKind: SyntaxKind.MethodDeclaration,
    });
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): MethodDeclarationStructure | MethodDeclarationOverloadStructure {
    const hasImplementation = this.getImplementation() != null;
    const isOverload = this.isOverload();
    if (hasImplementation && isOverload) {
      return callBaseGetStructure<any>(MethodDeclarationOverloadBase.prototype, this, {
        kind: StructureKind.MethodOverload,
      }) as MethodDeclarationOverloadStructure;
    }

    const specificStructure: MethodDeclarationSpecificStructure = hasImplementation
      ? {
        kind: StructureKind.Method,
        overloads: this.getOverloads().map(o => o.getStructure() as MethodDeclarationOverloadStructure),
      }
      : { kind: StructureKind.Method };
    return callBaseGetStructure<any>(
      MethodDeclarationBase.prototype,
      this,
      specificStructure,
    ) as MethodDeclarationStructure;
  }
}
