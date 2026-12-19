import { KindedStructure, Structure } from "../Structure.generated";
import { StructureKind } from "../StructureKind";
import { StatementedNodeStructure } from "./StatementedNodeStructure";

export interface DefaultClauseStructure extends Structure, DefaultClauseSpecificStructure, StatementedNodeStructure {
}

export interface DefaultClauseSpecificStructure extends KindedStructure<StructureKind.DefaultClause> {
}
