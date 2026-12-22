import { WriterFunction } from "../../types";
import { ExportableNodeStructure, JSDocableNodeStructure, NamedNodeStructure } from "../base";
import { KindedStructure, Structure } from "../Structure.generated";
import { StructureKind } from "../StructureKind";

export interface ImportEqualsDeclarationStructure
  extends Structure, ImportEqualsDeclarationSpecificStructure, NamedNodeStructure, JSDocableNodeStructure, ExportableNodeStructure
{
}

export interface ImportEqualsDeclarationSpecificStructure extends KindedStructure<StructureKind.ImportEquals> {
  isTypeOnly?: boolean;
  moduleReference: string | WriterFunction;
}
