import { BindingNamedNodeStructure, InitializerExpressionableNodeStructure } from "../base";
import { KindedStructure, Structure } from "../Structure.generated";
import { StructureKind } from "../StructureKind";

export interface BindingElementStructure extends Structure, BindingElementSpecificStructure, BindingNamedNodeStructure, InitializerExpressionableNodeStructure {
}

export interface BindingElementSpecificStructure extends KindedStructure<StructureKind.BindingElement> {
  /** Property name when renaming or nesting in an object binding pattern (ex. `a` in `{ a: b }`). */
  propertyName?: string;
  /** Whether this is a rest binding element (ex. `...rest`). */
  isRest?: boolean;
}
