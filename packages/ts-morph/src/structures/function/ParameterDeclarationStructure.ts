import {
  BindingNamedNodeStructure,
  DecoratableNodeStructure,
  InitializerExpressionableNodeStructure,
  JSDocableNodeStructure,
  OverrideableNodeStructure,
  QuestionTokenableNodeStructure,
  ReadonlyableNodeStructure,
  ScopeableNodeStructure,
  TypedNodeStructure,
} from "../base";
import { KindedStructure, Structure } from "../Structure.generated";
import { StructureKind } from "../StructureKind";

export interface ParameterDeclarationStructure
  extends
    Structure,
    BindingNamedNodeStructure,
    TypedNodeStructure,
    ReadonlyableNodeStructure,
    DecoratableNodeStructure,
    JSDocableNodeStructure,
    QuestionTokenableNodeStructure,
    ScopeableNodeStructure,
    InitializerExpressionableNodeStructure,
    ParameterDeclarationSpecificStructure,
    OverrideableNodeStructure
{
}

export interface ParameterDeclarationSpecificStructure extends KindedStructure<StructureKind.Parameter> {
  isRestParameter?: boolean;
}
