import { errors, SyntaxKind, ts } from "@ts-morph/common";
import { removeCommaSeparatedChild } from "../../../manipulation";
import { ExportSpecifierSpecificStructure, ExportSpecifierStructure, StructureKind } from "../../../structures";
import { Symbol } from "../../symbols";
import { LocalTargetDeclarations } from "../aliases";
import { ChildOrderableNode, JSDocableNode } from "../base";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { Node } from "../common";
import { getCompilerNodeText } from "../name/helpers/compilerNodeNameHelpers";
import { ImportOrExportSpecifierBase } from "./base";

const createBase = <T extends typeof Node>(ctor: T) => {
  const base = ChildOrderableNode(JSDocableNode(ctor));
  return ImportOrExportSpecifierBase<ts.ModuleExportName, typeof base>(base);
};
export const ExportSpecifierBase = createBase(Node);
export class ExportSpecifier extends ExportSpecifierBase<ts.ExportSpecifier> {
  /**
   * Gets the export declaration associated with this export specifier.
   */
  getExportDeclaration() {
    return this.getFirstAncestorByKindOrThrow(SyntaxKind.ExportDeclaration);
  }

  /**
   * Gets the local target symbol of the export specifier or throws if it doesn't exist.
   */
  getLocalTargetSymbolOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getLocalTargetSymbol(), message ?? `The export specifier's local target symbol was expected.`, this);
  }

  /**
   * Gets the local target symbol of the export specifier or undefined if it doesn't exist.
   */
  getLocalTargetSymbol(): Symbol | undefined {
    return this._context.typeChecker.getExportSpecifierLocalTargetSymbol(this);
  }

  /**
   * Gets all the declarations referenced by the export specifier.
   */
  getLocalTargetDeclarations(): LocalTargetDeclarations[] {
    return this.getLocalTargetSymbol()?.getDeclarations() as LocalTargetDeclarations[] ?? [];
  }

  /**
   * Removes the export specifier.
   */
  remove() {
    const exportDeclaration = this.getExportDeclaration();
    const exportClause = exportDeclaration.compilerNode.exportClause;
    const namedExportsCount = exportClause != null && ts.isNamedExports(exportClause) ? exportClause.elements.length : 0;
    const hasNamespaceExport = exportClause != null && ts.isNamespaceExport(exportClause);

    if (namedExportsCount > 1 || !hasNamespaceExport)
      removeCommaSeparatedChild(this);
    else
      exportDeclaration.toNamespaceExport();
  }

  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   */
  set(structure: Partial<ExportSpecifierStructure>) {
    callBaseSet(ExportSpecifierBase.prototype, this, structure);
    return this;
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): ExportSpecifierStructure {
    return callBaseGetStructure<Pick<ExportSpecifierSpecificStructure, "kind" | "name">>(ExportSpecifierBase.prototype, this, {
      kind: StructureKind.ExportSpecifier,
      name: getCompilerNodeText(this.compilerNode.propertyName ?? this.compilerNode.name, this._sourceFile.compilerNode),
    }) as ExportSpecifierStructure;
  }
}
