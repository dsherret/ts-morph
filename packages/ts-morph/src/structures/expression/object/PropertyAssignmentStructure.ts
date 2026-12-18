import { WriterFunction } from "../../../types";
import { JSDocableNodeStructure, PropertyNamedNodeStructure } from "../../base";
import { KindedStructure, Structure } from "../../Structure.generated";
import { StructureKind } from "../../StructureKind";

export interface PropertyAssignmentStructure extends Structure, PropertyAssignmentSpecificStructure, PropertyNamedNodeStructure, JSDocableNodeStructure {
}

export interface PropertyAssignmentSpecificStructure extends KindedStructure<StructureKind.PropertyAssignment> {
  initializer: string | WriterFunction;
}
