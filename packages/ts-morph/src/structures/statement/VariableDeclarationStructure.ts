import {
  BindingNamedNodeStructure,
  ExclamationTokenableNodeStructure,
  InitializerExpressionableNodeStructure,
  JSDocableNodeStructure,
  TypedNodeStructure,
} from "../base";
import { KindedStructure, Structure } from "../Structure.generated";
import { StructureKind } from "../StructureKind";

export interface VariableDeclarationStructure
  extends
    Structure,
    VariableDeclarationSpecificStructure,
    BindingNamedNodeStructure,
    InitializerExpressionableNodeStructure,
    TypedNodeStructure,
    ExclamationTokenableNodeStructure,
    JSDocableNodeStructure
{
}

export interface VariableDeclarationSpecificStructure extends KindedStructure<StructureKind.VariableDeclaration> {
}
