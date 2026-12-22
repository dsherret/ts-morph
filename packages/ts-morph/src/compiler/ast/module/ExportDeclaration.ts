import { ArrayUtils, errors, nameof, StringUtils, SyntaxKind, ts } from "@ts-morph/common";
import { insertIntoCommaSeparatedNodes, insertIntoParentTextRange, removeChildren, verifyAndGetIndex } from "../../../manipulation";
import {
  ExportDeclarationSpecificStructure,
  ExportDeclarationStructure,
  ExportSpecifierStructure,
  ImportAttributeStructure,
  OptionalKind,
  StructureKind,
} from "../../../structures";
import { WriterFunction } from "../../../types";
import { getNotFoundErrorMessageForNameOrFindFunction, ModuleUtils, WriterUtils } from "../../../utils";
import { JSDocableNode } from "../base";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { Node } from "../common";
import { StringLiteral } from "../literal";
import { getCompilerNodeText } from "../name/helpers/compilerNodeNameHelpers";
import { Statement } from "../statement";
import { ExportSpecifier } from "./ExportSpecifier";
import { ImportAttributes } from "./ImportAttributes";
import { SourceFile } from "./SourceFile";

export const ExportDeclarationBase = JSDocableNode(Statement);
export class ExportDeclaration extends ExportDeclarationBase<ts.ExportDeclaration> {
  /** Gets if this export declaration is type only. */
  isTypeOnly() {
    return this.compilerNode.isTypeOnly;
  }

  /** Sets if this export declaration is type only. */
  setIsTypeOnly(value: boolean) {
    if (this.isTypeOnly() === value)
      return this;

    if (value) {
      insertIntoParentTextRange({
        parent: this,
        insertPos: (this.getNodeProperty("exportClause") ?? this.getFirstChildByKindOrThrow(SyntaxKind.AsteriskToken)).getStart(),
        newText: "type ",
      });
    } else {
      const typeKeyword = this.getFirstChildByKindOrThrow(ts.SyntaxKind.TypeKeyword);
      removeChildren({
        children: [typeKeyword],
        removeFollowingSpaces: true,
      });
    }

    return this;
  }

  /** Gets the namespace export or returns undefined if it doesn't exist. (ex. `* as ns`, but not `*`). */
  getNamespaceExport() {
    const exportClause = this.compilerNode.exportClause;
    return exportClause != null && ts.isNamespaceExport(exportClause) ? this._getNodeFromCompilerNode(exportClause) : undefined;
  }

  /** Gets the namespace export or throws if it doesn't exist. (ex. `* as ns`, but not `*`) */
  getNamespaceExportOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getNamespaceExport(), message ?? "Expected to find a namespace export.", this);
  }

  /** Sets the namespace export name. */
  setNamespaceExport(name: string) {
    const exportClause = this.getNodeProperty("exportClause");
    const isEmpty = StringUtils.isNullOrWhitespace(name);
    if (exportClause != null && Node.isNamespaceExport(exportClause) && !isEmpty) {
      exportClause.setName(name);
      return this;
    }

    let newText = "*";
    if (!isEmpty) {
      const writer = this._getWriter();
      writer.write("* as ");
      WriterUtils.writeModuleExportName(writer, name);
      newText = writer.toString();
    }

    if (exportClause == null) {
      if (isEmpty)
        return this;
      const asteriskToken = this.getFirstChildByKindOrThrow(SyntaxKind.AsteriskToken);
      insertIntoParentTextRange({
        insertPos: asteriskToken.getStart(),
        parent: this,
        newText,
        replacing: {
          textLength: 1,
        },
      });
    } else {
      insertIntoParentTextRange({
        insertPos: exportClause.getStart(),
        parent: this,
        newText,
        replacing: {
          textLength: exportClause.getWidth(),
        },
      });
    }

    return this;
  }

  /**
   * Sets the import specifier.
   * @param text - Text to set as the module specifier.
   */
  setModuleSpecifier(text: string): this;
  /**
   * Sets the import specifier.
   * @param sourceFile - Source file to set the module specifier from.
   */
  setModuleSpecifier(sourceFile: SourceFile): this;
  setModuleSpecifier(textOrSourceFile: string | SourceFile) {
    const text = typeof textOrSourceFile === "string" ? textOrSourceFile : this._sourceFile.getRelativePathAsModuleSpecifierTo(textOrSourceFile);

    if (StringUtils.isNullOrEmpty(text)) {
      this.removeModuleSpecifier();
      return this;
    }

    const stringLiteral = this.getModuleSpecifier();

    if (stringLiteral == null) {
      const semiColonToken = this.getLastChildIfKind(SyntaxKind.SemicolonToken);
      const quoteKind = this._context.manipulationSettings.getQuoteKind();
      insertIntoParentTextRange({
        insertPos: semiColonToken != null ? semiColonToken.getPos() : this.getEnd(),
        parent: this,
        newText: ` from ${quoteKind}${text}${quoteKind}`,
      });
    } else {
      stringLiteral.setLiteralValue(text);
    }

    return this;
  }

  /**
   * Gets the module specifier or undefined if it doesn't exist.
   */
  getModuleSpecifier(): StringLiteral | undefined {
    const moduleSpecifier = this._getNodeFromCompilerNodeIfExists(this.compilerNode.moduleSpecifier);
    if (moduleSpecifier == null)
      return undefined;
    if (!Node.isStringLiteral(moduleSpecifier))
      throw new errors.InvalidOperationError("Expected the module specifier to be a string literal.");
    return moduleSpecifier;
  }

  /**
   * Gets the module specifier or throws if it doesn't exist.
   */
  getModuleSpecifierOrThrow(message?: string | (() => string)): StringLiteral {
    return errors.throwIfNullOrUndefined(this.getModuleSpecifier(), message ?? "Expected to find a module specifier.", this);
  }

  /**
   * Gets the module specifier value or undefined if it doesn't exist.
   */
  getModuleSpecifierValue() {
    const moduleSpecifier = this.compilerNode.moduleSpecifier;
    if (moduleSpecifier == null)
      return undefined;
    if (!ts.isStringLiteral(moduleSpecifier))
      throw new errors.InvalidOperationError("Expected the module specifier to be a string literal.");
    return moduleSpecifier.text;
  }

  /**
   * Gets the module specifier value or throws if it doesn't exist.
   */
  getModuleSpecifierValueOrThrow(message?: string | (() => string)): string {
    return this.getModuleSpecifierOrThrow(message).getLiteralValue();
  }

  /**
   * Gets the source file referenced in the module specifier or throws if it can't find it or it doesn't exist.
   */
  getModuleSpecifierSourceFileOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getModuleSpecifierSourceFile(), message ?? `A module specifier source file was expected.`, this);
  }

  /**
   * Gets the source file referenced in the module specifier.
   */
  getModuleSpecifierSourceFile() {
    const moduleSpecifier = this.compilerNode.moduleSpecifier;
    if (moduleSpecifier == null || !ts.isStringLiteral(moduleSpecifier))
      return undefined;
    const stringLiteral = this._getNodeFromCompilerNode(moduleSpecifier);
    const symbol = stringLiteral.getSymbol();
    if (symbol != null)
      return ModuleUtils.getReferencedSourceFileFromSymbol(symbol);
    return ModuleUtils.getReferencedSourceFileFromResolvedModule(stringLiteral);
  }

  /**
   * Gets if the module specifier starts with `./` or `../`.
   */
  isModuleSpecifierRelative() {
    const moduleSpecifierValue = this.getModuleSpecifierValue();
    if (moduleSpecifierValue == null)
      return false;
    return ModuleUtils.isModuleSpecifierRelative(moduleSpecifierValue);
  }

  /**
   * Removes the module specifier.
   */
  removeModuleSpecifier() {
    const moduleSpecifier = this.getModuleSpecifier();
    if (moduleSpecifier == null)
      return this;
    if (!this.hasNamedExports())
      throw new errors.InvalidOperationError(`Cannot remove the module specifier from an export declaration that has no named exports.`);

    removeChildren({
      children: [this.getFirstChildByKindOrThrow(SyntaxKind.FromKeyword), moduleSpecifier],
      removePrecedingNewLines: true,
      removePrecedingSpaces: true,
    });
    return this;
  }

  /**
   * Gets if the module specifier exists
   */
  hasModuleSpecifier() {
    return this.compilerNode.moduleSpecifier?.kind === SyntaxKind.StringLiteral;
  }

  /**
   * Gets if this export declaration is a namespace export.
   */
  isNamespaceExport() {
    return !this.hasNamedExports();
  }

  /**
   * Gets if the export declaration has named exports.
   */
  hasNamedExports() {
    return this.compilerNode.exportClause?.kind === SyntaxKind.NamedExports;
  }

  /**
   * Adds a named export.
   * @param namedExport - Structure, name, or writer function to write the named export.
   */
  addNamedExport(namedExport: OptionalKind<ExportSpecifierStructure> | string | WriterFunction) {
    return this.addNamedExports([namedExport])[0];
  }

  /**
   * Adds named exports.
   * @param namedExports - Structures, names, or writer function to write the named exports.
   */
  addNamedExports(namedExports: ReadonlyArray<OptionalKind<ExportSpecifierStructure> | string | WriterFunction> | WriterFunction) {
    const exportClause = this.compilerNode.exportClause;
    const count = exportClause != null && ts.isNamedExports(exportClause) ? exportClause.elements.length : 0;
    return this.insertNamedExports(count, namedExports);
  }

  /**
   * Inserts a named export.
   * @param index - Child index to insert at.
   * @param namedExport - Structure, name, or writer function to write the named export.
   */
  insertNamedExport(index: number, namedExport: OptionalKind<ExportSpecifierStructure> | string | WriterFunction) {
    return this.insertNamedExports(index, [namedExport])[0];
  }

  /**
   * Inserts named exports into the export declaration.
   * @param index - Child index to insert at.
   * @param namedExports - Structures, names, or writer funciton to write the named exports.
   */
  insertNamedExports(index: number, namedExports: ReadonlyArray<OptionalKind<ExportSpecifierStructure> | string | WriterFunction> | WriterFunction) {
    if (!(namedExports instanceof Function) && ArrayUtils.isNullOrEmpty(namedExports))
      return [];

    const originalNamedExports = this.getNamedExports();
    const isTopLevelUnindented = this.compilerNode.parent?.kind === SyntaxKind.SourceFile && this.getStart() === this.getStartLinePos();
    const writer = isTopLevelUnindented && !needsIndentationForNamedExports(namedExports)
      ? this._getWriter()
      : this._getWriterWithIndentation();
    const namedExportStructurePrinter = this._context.structurePrinterFactory.forNamedImportExportSpecifier();

    index = verifyAndGetIndex(index, originalNamedExports.length);

    const exportClause = this.getNodeProperty("exportClause");
    if (exportClause == null) {
      namedExportStructurePrinter.printTextsWithBraces(writer, namedExports);
      const asteriskToken = this.getFirstChildByKindOrThrow(SyntaxKind.AsteriskToken);
      insertIntoParentTextRange({
        insertPos: asteriskToken.getStart(),
        parent: this,
        newText: writer.toString(),
        replacing: {
          textLength: 1,
        },
      });
    } else if (exportClause.getKind() === SyntaxKind.NamespaceExport) {
      namedExportStructurePrinter.printTextsWithBraces(writer, namedExports);
      insertIntoParentTextRange({
        insertPos: exportClause.getStart(),
        parent: this,
        newText: writer.toString(),
        replacing: {
          textLength: exportClause.getWidth(),
        },
      });
    } else {
      namedExportStructurePrinter.printTexts(writer, namedExports);
      insertIntoCommaSeparatedNodes({
        parent: this.getFirstChildByKindOrThrow(SyntaxKind.NamedExports).getFirstChildByKindOrThrow(SyntaxKind.SyntaxList),
        currentNodes: originalNamedExports,
        insertIndex: index,
        newText: writer.toString(),
        surroundWithSpaces: this._context.getFormatCodeSettings().insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces,
        useTrailingCommas: false,
      });
    }

    const newExportClause = this.compilerNode.exportClause;
    if (newExportClause == null || !ts.isNamedExports(newExportClause))
      return [];
    const newLength = newExportClause.elements.length - originalNamedExports.length;
    const result: ExportSpecifier[] = [];
    for (let i = 0; i < newLength; i++)
      result.push(this._getNodeFromCompilerNode(newExportClause.elements[index + i]));
    return result;
  }

  /**
   * Gets a named export by name or returns undefined if it doesn't exist.
   * @param name - Name of the named export.
   */
  getNamedExport(name: string): ExportSpecifier | undefined;
  /**
   * Gets a named export by a find function or returns undefined if it doesn't exist.
   * @param findFunction - Function to use to find the named export.
   */
  getNamedExport(findFunction: (exportSpecifier: ExportSpecifier) => boolean): ExportSpecifier | undefined;
  /** @internal */
  getNamedExport(nameOrFindFunction: string | ((exportSpecifier: ExportSpecifier) => boolean)): ExportSpecifier | undefined;
  getNamedExport(nameOrFindFunction: string | ((exportSpecifier: ExportSpecifier) => boolean)): ExportSpecifier | undefined {
    const namedExports = this.compilerNode.exportClause;
    if (namedExports == null || ts.isNamespaceExport(namedExports))
      return undefined;

    const elements = namedExports.elements;
    if (typeof nameOrFindFunction === "string") {
      for (let i = 0; i < elements.length; i++) {
        const element = elements[i];
        if ((element.propertyName ?? element.name).text === nameOrFindFunction)
          return this._getNodeFromCompilerNode(element);
      }
      return undefined;
    }

    for (let i = 0; i < elements.length; i++) {
      const node = this._getNodeFromCompilerNode(elements[i]);
      if (nameOrFindFunction(node))
        return node;
    }
    return undefined;
  }

  /**
   * Gets a named export by name or throws if it doesn't exist.
   * @param name - Name of the named export.
   * @param message - Optional error message.
   */
  getNamedExportOrThrow(name: string, message?: string | (() => string)): ExportSpecifier;
  /**
   * Gets a named export by a find function or throws if it doesn't exist.
   * @param findFunction - Function to use to find the named export.
   * @param message - Optional error message.
   */
  getNamedExportOrThrow(findFunction: (exportSpecifier: ExportSpecifier) => boolean, message?: string | (() => string)): ExportSpecifier;
  getNamedExportOrThrow(
    nameOrFindFunction: string | ((exportSpecifier: ExportSpecifier) => boolean),
    message?: string | (() => string),
  ): ExportSpecifier {
    return errors.throwIfNullOrUndefined(
      this.getNamedExport(nameOrFindFunction),
      message ?? (() => getNotFoundErrorMessageForNameOrFindFunction("export specifier", nameOrFindFunction)),
      this,
    );
  }

  /**
   * Gets the named exports.
   */
  getNamedExports(): ExportSpecifier[] {
    const namedExports = this.compilerNode.exportClause;
    if (namedExports == null || ts.isNamespaceExport(namedExports))
      return [];
    return namedExports.elements.map(e => this._getNodeFromCompilerNode(e));
  }

  /**
   * Changes the export declaration to namespace export. Removes all the named exports.
   */
  toNamespaceExport(): this {
    if (!this.hasModuleSpecifier())
      throw new errors.InvalidOperationError("Cannot change to a namespace export when no module specifier exists.");

    const namedExportsNode = this.getNodeProperty("exportClause");
    if (namedExportsNode == null)
      return this;

    insertIntoParentTextRange({
      parent: this,
      newText: "*",
      insertPos: namedExportsNode.getStart(),
      replacing: {
        textLength: namedExportsNode.getWidth(),
      },
    });
    return this;
  }

  /** Sets the import attributes. */
  setAttributes(elements: ReadonlyArray<OptionalKind<ImportAttributeStructure>> | undefined) {
    let attributes = this.getAttributes();
    if (attributes) {
      if (elements)
        attributes.setElements(elements);
      else
        attributes.remove();
    } else if (elements) {
      const printer = this._context.structurePrinterFactory.forImportAttribute();
      const writer = this._context.createWriter();
      writer.space();
      printer.printAttributes(writer, elements);
      insertIntoParentTextRange({
        parent: this,
        newText: writer.toString(),
        insertPos: this.getSourceFile().getFullText()[this.getEnd() - 1] === ";" ? this.getEnd() - 1 : this.getEnd(),
      });
    }
    return this;
  }

  /** Gets the import attributes or returns undefined if it doesn't exist. */
  getAttributes() {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.attributes);
  }

  /** Gets the import attributes or throws if it doesn't exist. */
  getAttributesOrThrow(message?: string | (() => string)): ImportAttributes {
    return errors.throwIfNullOrUndefined(this.getAttributes(), message ?? "Expected to find import attributes.", this);
  }

  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   */
  set(structure: Partial<ExportDeclarationStructure>) {
    callBaseSet(ExportDeclarationBase.prototype, this, structure);

    if (structure.namedExports != null) {
      setEmptyNamedExport(this);
      this.addNamedExports(structure.namedExports);
    } else if (structure.hasOwnProperty(nameof(structure, "namedExports")) && structure.moduleSpecifier == null) {
      this.toNamespaceExport();
    }

    if (structure.moduleSpecifier != null)
      this.setModuleSpecifier(structure.moduleSpecifier);
    else if (structure.hasOwnProperty(nameof(structure, "moduleSpecifier")))
      this.removeModuleSpecifier();

    if (structure.namedExports == null && structure.hasOwnProperty(nameof(structure, "namedExports")))
      this.toNamespaceExport();

    if (structure.namespaceExport != null)
      this.setNamespaceExport(structure.namespaceExport);
    else if (structure.hasOwnProperty(nameof(structure, "namespaceExport")) && this.getNamespaceExport() != null)
      this.setNamespaceExport("");

    if (structure.isTypeOnly != null)
      this.setIsTypeOnly(structure.isTypeOnly);

    if (structure.hasOwnProperty(nameof(structure, "attributes")))
      this.setAttributes(structure.attributes);

    return this;
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): ExportDeclarationStructure {
    const exportClause = this.compilerNode.exportClause;
    const attributes = this.compilerNode.attributes;
    return callBaseGetStructure<ExportDeclarationSpecificStructure>(ExportDeclarationBase.prototype, this, {
      kind: StructureKind.ExportDeclaration,
      isTypeOnly: this.isTypeOnly(),
      moduleSpecifier: this.getModuleSpecifierValue(),
      namedExports: this.getNamedExports().map(node => node.getStructure()),
      namespaceExport: exportClause != null && ts.isNamespaceExport(exportClause)
        ? getCompilerNodeText(exportClause.name, this._sourceFile.compilerNode)
        : undefined,
      attributes: attributes ? attributes.attributes.map(e => this._getNodeFromCompilerNode(e).getStructure()) : undefined,
    });
  }
}

function needsIndentationForNamedExports(
  namedExports: ReadonlyArray<OptionalKind<ExportSpecifierStructure> | string | WriterFunction> | WriterFunction,
): boolean {
  if (namedExports instanceof Function)
    return true;
  for (let i = 0; i < namedExports.length; i++) {
    const item = namedExports[i];
    if (typeof item === "string") {
      if (item.includes("\n") || item.includes("//"))
        return true;
      continue;
    }
    if (item instanceof Function || item == null)
      return true;
    if (item.leadingTrivia != null || item.trailingTrivia != null)
      return true;
    if ("docs" in item && (item as { docs?: unknown[] }).docs != null && (item as { docs?: unknown[] }).docs!.length > 0)
      return true;
    if (item.name.includes("\n") || item.name.includes("//"))
      return true;
    if (item.alias != null && (item.alias.includes("\n") || item.alias.includes("//")))
      return true;
  }
  return false;
}

function setEmptyNamedExport(node: ExportDeclaration) {
  const exportClause = node.getNodeProperty("exportClause");
  let replaceNode: Node;

  if (exportClause != null) {
    if (Node.isNamedExports(exportClause) && exportClause.compilerNode.elements.length === 0)
      return;
    replaceNode = exportClause;
  } else {
    replaceNode = node.getFirstChildByKindOrThrow(SyntaxKind.AsteriskToken);
  }

  insertIntoParentTextRange({
    parent: node,
    newText: "{ }",
    insertPos: replaceNode.getStart(),
    replacing: {
      textLength: replaceNode.getWidth(),
    },
  });
}
