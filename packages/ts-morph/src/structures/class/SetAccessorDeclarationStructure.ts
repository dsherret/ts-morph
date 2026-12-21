import {
  AbstractableNodeStructure,
  DecoratableNodeStructure,
  OverrideableNodeStructure,
  PropertyNamedNodeStructure,
  ScopedNodeStructure,
  StaticableNodeStructure,
} from "../base";
import { FunctionLikeDeclarationStructure } from "../function";
import { KindedStructure, Structure } from "../Structure.generated";
import { StructureKind } from "../StructureKind";

export interface SetAccessorDeclarationStructure
  extends
    Structure,
    SetAccessorDeclarationSpecificStructure,
    PropertyNamedNodeStructure,
    StaticableNodeStructure,
    DecoratableNodeStructure,
    AbstractableNodeStructure,
    ScopedNodeStructure,
    FunctionLikeDeclarationStructure,
    OverrideableNodeStructure
{
}

export interface SetAccessorDeclarationSpecificStructure extends KindedStructure<StructureKind.SetAccessor> {
}
