import { WriterFunction } from "../../types";
import { JSDocableNodeStructure } from "../base";
import { KindedStructure, Structure } from "../Structure.generated";
import { StructureKind } from "../StructureKind";
import { OptionalKind } from "../types";
import { ImportAttributeStructure } from "./ImportAttributeStructure";
import { ImportSpecifierStructure } from "./ImportSpecifierStructure";

export interface ImportDeclarationStructure extends Structure, ImportDeclarationSpecificStructure, JSDocableNodeStructure {
}

export interface ImportDeclarationSpecificStructure extends KindedStructure<StructureKind.ImportDeclaration> {
  isTypeOnly?: boolean;
  isDeferred?: boolean;
  defaultImport?: string;
  namespaceImport?: string;
  namedImports?: (OptionalKind<ImportSpecifierStructure> | string | WriterFunction)[] | WriterFunction;
  moduleSpecifier: string;
  attributes?: OptionalKind<ImportAttributeStructure>[] | undefined;
}
