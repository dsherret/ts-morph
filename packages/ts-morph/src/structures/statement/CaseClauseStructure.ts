import { JSDocableNodeStructure } from "../base";
import { ExpressionedNodeStructure } from "../expression";
import { KindedStructure, Structure } from "../Structure.generated";
import { StructureKind } from "../StructureKind";
import { StatementedNodeStructure } from "./StatementedNodeStructure";

export interface CaseClauseStructure
  extends Structure, CaseClauseSpecificStructure, ExpressionedNodeStructure, JSDocableNodeStructure, StatementedNodeStructure
{
}

export interface CaseClauseSpecificStructure extends KindedStructure<StructureKind.CaseClause> {
}
