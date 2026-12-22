import { SyntaxKind, ts } from "@ts-morph/common";
import { removeChildren, removeCommaSeparatedChild } from "../../../manipulation";
import { ImportSpecifierSpecificStructure, ImportSpecifierStructure, StructureKind } from "../../../structures";
import { ChildOrderableNode } from "../base";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { Node } from "../common";
import { ImportOrExportSpecifierBase } from "./base";

const createBase = <T extends typeof Node>(ctor: T) => {
  const base = ChildOrderableNode(ctor);
  return ImportOrExportSpecifierBase<ts.Identifier, typeof base>(base);
};
export const ImportSpecifierBase = createBase(Node);
export class ImportSpecifier extends ImportSpecifierBase<ts.ImportSpecifier> {
  /**
   * Gets the import declaration associated with this import specifier.
   */
  getImportDeclaration() {
    return this.getFirstAncestorByKindOrThrow(SyntaxKind.ImportDeclaration);
  }

  /**
   * Remove the import specifier.
   */
  remove() {
    const importClause = this.getFirstAncestorByKindOrThrow(SyntaxKind.ImportClause);
    const namedBindings = importClause.compilerNode.namedBindings;
    const namedImportsCount = namedBindings != null && ts.isNamedImports(namedBindings) ? namedBindings.elements.length : 0;

    if (namedImportsCount > 1 || importClause.compilerNode.name == null && !(namedBindings != null && ts.isNamespaceImport(namedBindings))) {
      removeCommaSeparatedChild(this);
      return;
    }

    const parent = importClause.getParentOrThrow();
    if (Node.isImportDeclaration(parent)) {
      parent.removeNamedImports();
      return;
    }

    const defaultImport = importClause.getDefaultImport();
    const namedImportsNode = importClause.getNamedBindings();
    if (defaultImport != null && namedImportsNode != null) {
      const commaToken = defaultImport.getNextSiblingIfKind(SyntaxKind.CommaToken);
      removeChildren({ children: commaToken != null ? [commaToken, namedImportsNode] : [namedImportsNode] });
    } else {
      removeCommaSeparatedChild(this);
    }
  }

  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   */
  set(structure: Partial<ImportSpecifierStructure>) {
    callBaseSet(ImportSpecifierBase.prototype, this, structure);
    return this;
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): ImportSpecifierStructure {
    return callBaseGetStructure<Pick<ImportSpecifierSpecificStructure, "kind" | "name">>(ImportSpecifierBase.prototype, this, {
      kind: StructureKind.ImportSpecifier,
      name: this.getName(),
    }) as ImportSpecifierStructure;
  }
}
