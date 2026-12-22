import { errors, SymbolFlags, SyntaxKind, ts } from "@ts-morph/common";
import { Constructor } from "../../../../types";
import { Symbol } from "../../../symbols";
import { Node } from "../../common";

export type ExportGetableNodeExtensionType = Node;

export interface ExportGetableNode {
  /**
   * If the node has the export keyword.
   */
  hasExportKeyword(): boolean;
  /**
   * Gets the export keyword or undefined if none exists.
   */
  getExportKeyword(): Node | undefined;
  /**
   * Gets the export keyword or throws if none exists.
   */
  getExportKeywordOrThrow(message?: string | (() => string)): Node;
  /**
   * If the node has the default keyword.
   */
  hasDefaultKeyword(): boolean;
  /**
   * Gets the default keyword or undefined if none exists.
   */
  getDefaultKeyword(): Node | undefined;
  /**
   * Gets the default keyword or throws if none exists.
   */
  getDefaultKeywordOrThrow(message?: string | (() => string)): Node;
  /**
   * Gets if the node is exported from a namespace, is a default export, or is a named export.
   */
  isExported(): boolean;
  /**
   * Gets if this node is a default export of a file.
   */
  isDefaultExport(): boolean;
  /**
   * Gets if this node is a named export of a file.
   */
  isNamedExport(): boolean;
}

export function ExportGetableNode<T extends Constructor<ExportGetableNodeExtensionType>>(Base: T): Constructor<ExportGetableNode> & T {
  return class extends Base implements ExportGetableNode {
    hasExportKeyword() {
      if (this.compilerNode.kind === SyntaxKind.VariableDeclaration)
        return hasVariableStatementModifier(this, SyntaxKind.ExportKeyword);
      if (!Node.isModifierable(this))
        return throwForNotModifierableNode();
      return this.hasModifier(SyntaxKind.ExportKeyword);
    }

    getExportKeyword(): Node | undefined {
      if (Node.isVariableDeclaration(this)) {
        const variableStatement = this.getVariableStatement();
        return variableStatement?.getExportKeyword();
      }
      if (!Node.isModifierable(this))
        return throwForNotModifierableNode();
      return this.getFirstModifierByKind(SyntaxKind.ExportKeyword);
    }

    getExportKeywordOrThrow(message?: string | (() => string)) {
      return errors.throwIfNullOrUndefined(this.getExportKeyword(), message ?? "Expected to find an export keyword.", this);
    }

    hasDefaultKeyword() {
      if (this.compilerNode.kind === SyntaxKind.VariableDeclaration)
        return hasVariableStatementModifier(this, SyntaxKind.DefaultKeyword);
      if (!Node.isModifierable(this))
        return throwForNotModifierableNode();
      return this.hasModifier(SyntaxKind.DefaultKeyword);
    }

    getDefaultKeyword(): Node | undefined {
      if (Node.isVariableDeclaration(this)) {
        const variableStatement = this.getVariableStatement();
        return variableStatement?.getDefaultKeyword();
      }
      if (!Node.isModifierable(this))
        return throwForNotModifierableNode();
      return this.getFirstModifierByKind(SyntaxKind.DefaultKeyword);
    }

    getDefaultKeywordOrThrow(message?: string | (() => string)) {
      return errors.throwIfNullOrUndefined(this.getDefaultKeyword(), message ?? "Expected to find a default keyword.", this);
    }

    isExported() {
      if (this.hasExportKeyword())
        return true;

      const thisSymbol = this.getSymbol();
      const sourceFileSymbol = this.getSourceFile().getSymbol();
      if (thisSymbol == null || sourceFileSymbol == null)
        return false;

      return sourceFileSymbol.getExports().some(e => exportSymbolReferences(e, thisSymbol));
    }

    isDefaultExport() {
      if (this.hasDefaultKeyword())
        return true;

      const thisSymbol = this.getSymbol();
      if (thisSymbol == null)
        return false;

      const defaultExportSymbol = this.getSourceFile().getDefaultExportSymbol();
      if (defaultExportSymbol == null)
        return false;

      return exportSymbolReferences(defaultExportSymbol, thisSymbol);
    }

    isNamedExport() {
      const thisSymbol = this.getSymbol();
      const sourceFileSymbol = this.getSourceFile().getSymbol();
      if (thisSymbol == null || sourceFileSymbol == null)
        return false;

      return !isDefaultExport() && sourceFileSymbol.getExports().some(e => exportSymbolReferences(e, thisSymbol));

      function isDefaultExport() {
        const defaultExportSymbol = sourceFileSymbol!.getExport("default");
        if (defaultExportSymbol == null)
          return false;
        return exportSymbolReferences(defaultExportSymbol, thisSymbol!);
      }
    }
  };
}

function exportSymbolReferences(exportSymbol: Symbol, targetSymbol: Symbol) {
  if (exportSymbol === targetSymbol)
    return true;
  if (!exportSymbol.hasFlags(SymbolFlags.Alias))
    return false;
  return exportSymbol.getImmediatelyAliasedSymbol() === targetSymbol || exportSymbol.getAliasedSymbol() === targetSymbol;
}

function hasVariableStatementModifier(node: Node, kind: SyntaxKind) {
  const grandParent = node.compilerNode.parent?.parent ?? node.getParentOrThrow().getParentOrThrow().compilerNode;
  if (grandParent.kind !== SyntaxKind.VariableStatement)
    return false;
  const modifiers = (grandParent as ts.VariableStatement).modifiers;
  if (modifiers == null)
    return false;
  for (let i = 0; i < modifiers.length; i++) {
    if (modifiers[i].kind === kind)
      return true;
  }
  return false;
}

function throwForNotModifierableNode(): never {
  throw new errors.NotImplementedError(`Not implemented situation where node was not a ModifierableNode.`);
}
