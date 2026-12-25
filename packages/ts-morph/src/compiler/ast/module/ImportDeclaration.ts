import { ArrayUtils, errors, ImportPhaseModifierSyntaxKind, nameof, StringUtils, SyntaxKind, ts } from "@ts-morph/common";
import { insertIntoCommaSeparatedNodes, insertIntoParentTextRange, removeChildren, verifyAndGetIndex } from "../../../manipulation";
import {
  ImportAttributeStructure,
  ImportDeclarationSpecificStructure,
  ImportDeclarationStructure,
  ImportSpecifierStructure,
  OptionalKind,
  StructureKind,
} from "../../../structures";
import { WriterFunction } from "../../../types";
import { getNotFoundErrorMessageForNameOrFindFunction, ModuleUtils } from "../../../utils";
import { JSDocableNode } from "../base";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { Node } from "../common";
import { StringLiteral } from "../literal";
import { Statement } from "../statement";
import { ImportAttributes } from "./ImportAttributes";
import { ImportSpecifier } from "./ImportSpecifier";
import { SourceFile } from "./SourceFile";

export const ImportDeclarationBase = JSDocableNode(Statement);
export class ImportDeclaration extends ImportDeclarationBase<ts.ImportDeclaration> {
  /** Gets if this import declaration is type only. */
  isTypeOnly() {
    return this.compilerNode.importClause?.phaseModifier === SyntaxKind.TypeKeyword;
  }

  /** Sets if this import declaration is type only. */
  setIsTypeOnly(value: boolean) {
    const importClause = this.getImportClause();
    if (importClause == null) {
      if (!value)
        return this;
      else
        throw new errors.InvalidOperationError("Cannot set an import as type only when there is no import clause.");
    }

    importClause.setIsTypeOnly(value);
    return this;
  }

  /** Gets if this import declaration has a `defer` phase modifier. */
  isDeferred() {
    return this.compilerNode.importClause?.phaseModifier === SyntaxKind.DeferKeyword;
  }

  /**
   * Sets if this import declaration is a deferred import.
   * @throws When the import is not a namespace import or has a default import.
   */
  setIsDeferred(value: boolean) {
    const importClause = this.getImportClause();
    if (importClause == null) {
      if (!value)
        return this;
      else
        throw new errors.InvalidOperationError("Cannot set an import as deferred when there is no import clause.");
    }

    importClause.setIsDeferred(value);
    return this;
  }

  /** Gets the phase modifier of the import declaration. */
  getPhaseModifier(): ImportPhaseModifierSyntaxKind | undefined {
    return this.compilerNode.importClause?.phaseModifier;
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
    this.getModuleSpecifier().setLiteralValue(text);
    return this;
  }

  /**
   * Gets the module specifier.
   */
  getModuleSpecifier(): StringLiteral {
    const moduleSpecifier = this._getNodeFromCompilerNode(this.compilerNode.moduleSpecifier);
    if (!Node.isStringLiteral(moduleSpecifier))
      throw new errors.InvalidOperationError("Expected the module specifier to be a string literal.");
    return moduleSpecifier;
  }

  /**
   * Gets the module specifier string literal value.
   */
  getModuleSpecifierValue() {
    const moduleSpecifier = this.compilerNode.moduleSpecifier;
    if (!ts.isStringLiteral(moduleSpecifier))
      throw new errors.InvalidOperationError("Expected the module specifier to be a string literal.");
    return moduleSpecifier.text;
  }

  /**
   * Gets the source file referenced in the module specifier or throws if it can't find it.
   */
  getModuleSpecifierSourceFileOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getModuleSpecifierSourceFile(), message ?? `A module specifier source file was expected.`, this);
  }

  /**
   * Gets the source file referenced in the module specifier or returns undefined if it can't find it.
   */
  getModuleSpecifierSourceFile() {
    const moduleSpecifier = this.getModuleSpecifier();
    const symbol = moduleSpecifier.getSymbol();
    if (symbol != null)
      return ModuleUtils.getReferencedSourceFileFromSymbol(symbol);
    return ModuleUtils.getReferencedSourceFileFromResolvedModule(moduleSpecifier);
  }

  /**
   * Gets if the module specifier starts with `./` or `../`.
   */
  isModuleSpecifierRelative() {
    return ModuleUtils.isModuleSpecifierRelative(this.getModuleSpecifierValue());
  }

  /**
   * Sets the default import.
   * @param text - Text to set as the default import.
   * @throws InvalidOperationError if the import declaration is deferred.
   * @remarks Use renameDefaultImport to rename.
   */
  setDefaultImport(text: string) {
    if (StringUtils.isNullOrWhitespace(text))
      return this.removeDefaultImport();

    if (this.isDeferred())
      throw new errors.InvalidOperationError("Cannot set a default import on a deferred import declaration.");

    const defaultImport = this.getDefaultImport();
    if (defaultImport != null) {
      defaultImport.replaceWithText(text);
      return this;
    }

    const importKeyword = this.getFirstChildByKindOrThrow(SyntaxKind.ImportKeyword);
    const importClause = this.getImportClause();
    if (importClause == null) {
      insertIntoParentTextRange({
        insertPos: importKeyword.getEnd(),
        parent: this,
        newText: ` ${text} from`,
      });
      return this;
    }

    // a namespace import or named import must exist... insert it beforehand
    const phaseModifier = importClause.getPhaseModifier();
    const insertPos = phaseModifier != null
      ? importClause.getFirstChildByKindOrThrow(phaseModifier).getEnd()
      : importKeyword.getEnd();
    insertIntoParentTextRange({
      insertPos,
      parent: importClause,
      newText: ` ${text},`,
    });
    return this;
  }

  /**
   * Renames or sets the provided default import.
   * @param text - Text to set or rename the default import with.
   */
  renameDefaultImport(text: string) {
    if (StringUtils.isNullOrWhitespace(text))
      return this.removeDefaultImport();

    const defaultImport = this.getDefaultImport();
    if (defaultImport != null) {
      defaultImport.rename(text);
      return this;
    }

    this.setDefaultImport(text);
    return this;
  }

  /**
   * Gets the default import or throws if it doesn't exit.
   */
  getDefaultImportOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getDefaultImport(), message ?? "Expected to find a default import.", this);
  }

  /**
   * Gets the default import or returns undefined if it doesn't exist.
   */
  getDefaultImport() {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.importClause?.name);
  }

  /**
   * Sets the namespace import.
   * @param text - Text to set as the namespace import.
   * @throws - InvalidOperationError if a named import exists.
   */
  setNamespaceImport(text: string) {
    if (StringUtils.isNullOrWhitespace(text))
      return this.removeNamespaceImport();

    const namespaceImport = this.getNamespaceImport();
    if (namespaceImport != null) {
      namespaceImport.rename(text);
      return this;
    }

    if (getNamedImportsCount(this) > 0)
      throw new errors.InvalidOperationError("Cannot add a namespace import to an import declaration that has named imports.");

    const importClause = this.getImportClause();
    const namedBindings = importClause?.getNamedBindings();
    if (namedBindings != null && Node.isNamedImports(namedBindings)) {
      const needsTrailingSpace = importClause!.getNextSiblingIfKind(SyntaxKind.FromKeyword)?.getStart() === namedBindings.getEnd();
      insertIntoParentTextRange({
        parent: importClause!,
        insertPos: namedBindings.getStart(),
        newText: `* as ${text}${needsTrailingSpace ? " " : ""}`,
        replacing: {
          textLength: namedBindings.getWidth(),
        },
      });
      return this;
    }

    const defaultImport = this.getDefaultImport();
    if (defaultImport != null) {
      insertIntoParentTextRange({
        insertPos: defaultImport.getEnd(),
        parent: importClause!,
        newText: `, * as ${text}`,
      });
      return this;
    }

    insertIntoParentTextRange({
      insertPos: this.getFirstChildByKindOrThrow(SyntaxKind.ImportKeyword).getEnd(),
      parent: this,
      newText: ` * as ${text} from`,
    });

    return this;
  }

  /**
   * Removes the namespace import.
   */
  removeNamespaceImport() {
    const namespaceImport = this.getNamespaceImport();
    if (namespaceImport == null)
      return this;

    const defaultImport = this.getDefaultImport();
    const importClause = this.getImportClauseOrThrow();
    if (defaultImport == null && importClause.isTypeOnly()) {
      const namedBindings = importClause.getNamedBindingsOrThrow();
      insertIntoParentTextRange({
        parent: importClause,
        newText: "{}",
        insertPos: namedBindings.getStart(),
        replacing: {
          textLength: namedBindings.getWidth(),
        },
      });
      return this;
    }

    removeChildren({
      children: getChildrenToRemove.call(this),
      removePrecedingSpaces: true,
      removePrecedingNewLines: true,
    });

    return this;

    function getChildrenToRemove(this: ImportDeclaration) {
      if (defaultImport == null)
        return [importClause, this.getLastChildByKindOrThrow(SyntaxKind.FromKeyword)];
      else
        return [defaultImport.getNextSiblingIfKindOrThrow(SyntaxKind.CommaToken), namespaceImport!];
    }
  }

  /**
   * Removes the default import.
   */
  removeDefaultImport() {
    const importClause = this.getImportClause();
    if (importClause == null)
      return this;
    const defaultImport = importClause.getDefaultImport();
    if (defaultImport == null)
      return this;

    const hasOnlyDefaultImport = importClause.getNamedBindings() == null;
    if (hasOnlyDefaultImport) {
      if (importClause.isTypeOnly()) {
        insertIntoParentTextRange({
          parent: importClause,
          newText: "{}",
          insertPos: defaultImport.getStart(),
          replacing: {
            textLength: defaultImport.getWidth(),
          },
        });
      } else {
        removeChildren({
          children: [importClause, importClause.getNextSiblingIfKindOrThrow(SyntaxKind.FromKeyword)],
          removePrecedingSpaces: true,
          removePrecedingNewLines: true,
        });
      }
    } else {
      removeChildren({
        children: [defaultImport, defaultImport.getNextSiblingIfKindOrThrow(SyntaxKind.CommaToken)],
        removePrecedingSpaces: true,
        removePrecedingNewLines: true,
      });
    }

    return this;
  }

  /**
   * Gets the namespace import if it exists or throws.
   */
  getNamespaceImportOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getNamespaceImport(), message ?? "Expected to find a namespace import.", this);
  }

  /**
   * Gets the namespace import identifier, if it exists.
   */
  getNamespaceImport() {
    const namedBindings = this.compilerNode.importClause?.namedBindings;
    if (namedBindings == null || !ts.isNamespaceImport(namedBindings))
      return undefined;
    return this._getNodeFromCompilerNode(namedBindings.name);
  }

  /**
   * Adds a named import.
   * @param namedImport - Name, structure, or writer to write the named import with.
   */
  addNamedImport(namedImport: OptionalKind<ImportSpecifierStructure> | string | WriterFunction) {
    return this.addNamedImports([namedImport])[0];
  }

  /**
   * Adds named imports.
   * @param namedImport - Structures, names, or writer function to write the named import with.
   */
  addNamedImports(namedImports: ReadonlyArray<OptionalKind<ImportSpecifierStructure> | string | WriterFunction> | WriterFunction) {
    return this.insertNamedImports(getNamedImportsCount(this), namedImports);
  }

  /**
   * Inserts a named import.
   * @param index - Child index to insert at.
   * @param namedImport - Structure, name, or writer function to write the named import with.
   */
  insertNamedImport(index: number, namedImport: OptionalKind<ImportSpecifierStructure> | string | WriterFunction) {
    return this.insertNamedImports(index, [namedImport])[0];
  }

  /**
   * Inserts named imports into the import declaration.
   * @param index - Child index to insert at.
   * @param namedImports - Structures, names, or writer function to write the named import with.
   */
  insertNamedImports(index: number, namedImports: ReadonlyArray<OptionalKind<ImportSpecifierStructure> | string | WriterFunction> | WriterFunction) {
    if (!(namedImports instanceof Function) && ArrayUtils.isNullOrEmpty(namedImports))
      return [];

    if (this.isDeferred())
      throw new errors.InvalidOperationError("Cannot add a named import to a deferred import declaration.");

    const originalNamedImports = this.getNamedImports();
    const writer = needsQueuedIndentationForNamedImports(namedImports)
      ? this._getWriterWithQueuedIndentation()
      : this._getWriter();
    const namedImportStructurePrinter = this._context.structurePrinterFactory.forNamedImportExportSpecifier({ allowStringLiteralAlias: false });
    const importClause = this.getImportClause();
    index = verifyAndGetIndex(index, originalNamedImports.length);

    if (originalNamedImports.length === 0) {
      namedImportStructurePrinter.printTextsWithBraces(writer, namedImports);
      if (importClause == null) {
        insertIntoParentTextRange({
          insertPos: this.getFirstChildByKindOrThrow(SyntaxKind.ImportKeyword).getEnd(),
          parent: this,
          newText: ` ${writer.toString()} from`,
        });
      } else if (this.getNamespaceImport() != null)
        throw getErrorWhenNamespaceImportsExist();
      else if (importClause.getNamedBindings() != null) {
        const namedBindings = importClause.getNamedBindingsOrThrow();
        insertIntoParentTextRange({
          insertPos: namedBindings.getStart(),
          replacing: {
            textLength: namedBindings.getWidth(),
          },
          parent: importClause,
          newText: writer.toString(),
        });
      } else {
        insertIntoParentTextRange({
          insertPos: this.getDefaultImport()!.getEnd(),
          parent: importClause,
          newText: `, ${writer.toString()}`,
        });
      }
    } else {
      if (importClause == null)
        throw new errors.NotImplementedError("Expected to have an import clause.");
      namedImportStructurePrinter.printTexts(writer, namedImports);

      insertIntoCommaSeparatedNodes({
        parent: importClause.getFirstChildByKindOrThrow(SyntaxKind.NamedImports).getFirstChildByKindOrThrow(SyntaxKind.SyntaxList),
        currentNodes: originalNamedImports,
        insertIndex: index,
        newText: writer.toString(),
        surroundWithSpaces: this._context.getFormatCodeSettings().insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces,
        useTrailingCommas: false,
      });
    }

    const namedBindings = this.compilerNode.importClause?.namedBindings;
    if (namedBindings == null || !ts.isNamedImports(namedBindings))
      return [];
    const newLength = namedBindings.elements.length - originalNamedImports.length;
    const result: ImportSpecifier[] = [];
    for (let i = 0; i < newLength; i++)
      result.push(this._getNodeFromCompilerNode(namedBindings.elements[index + i]));
    return result;
  }

  /**
   * Gets a named import by name or returns undefined if it doesn't exist.
   * @param name - Name of the named import.
   */
  getNamedImport(name: string): ImportSpecifier | undefined;
  /**
   * Gets a named import by a find function or returns undefined if it doesn't exist.
   * @param findFunction - Function to use to find the named import.
   */
  getNamedImport(findFunction: (importSpecifier: ImportSpecifier) => boolean): ImportSpecifier | undefined;
  /** @internal */
  getNamedImport(nameOrFindFunction: string | ((importSpecifier: ImportSpecifier) => boolean)): ImportSpecifier | undefined;
  getNamedImport(nameOrFindFunction: string | ((importSpecifier: ImportSpecifier) => boolean)): ImportSpecifier | undefined {
    const namedBindings = this.compilerNode.importClause?.namedBindings;
    if (namedBindings == null || !ts.isNamedImports(namedBindings))
      return undefined;

    const elements = namedBindings.elements;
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
   * Gets a named import by name or throws if it doesn't exist.
   * @param name - Name of the named import.
   * @param message - Optional error message.
   */
  getNamedImportOrThrow(name: string, message?: string | (() => string)): ImportSpecifier;
  /**
   * Gets a named import by a find function or throws if it doesn't exist.
   * @param findFunction - Function to use to find the named import.
   * @param message - Optional error message.
   */
  getNamedImportOrThrow(findFunction: (importSpecifier: ImportSpecifier) => boolean, message?: string | (() => string)): ImportSpecifier;
  getNamedImportOrThrow(
    nameOrFindFunction: string | ((importSpecifier: ImportSpecifier) => boolean),
    message?: string | (() => string),
  ): ImportSpecifier {
    return errors.throwIfNullOrUndefined(
      this.getNamedImport(nameOrFindFunction),
      message ?? (() => getNotFoundErrorMessageForNameOrFindFunction("import specifier", nameOrFindFunction)),
      this,
    );
  }

  /**
   * Gets the named imports.
   */
  getNamedImports(): ImportSpecifier[] {
    const namedBindings = this.compilerNode.importClause?.namedBindings;
    if (namedBindings == null || !ts.isNamedImports(namedBindings))
      return [];
    return namedBindings.elements.map(e => this._getNodeFromCompilerNode(e));
  }

  /**
   * Removes all the named imports.
   * @remarks To remove a single named import, get the named import and call `#remove()` on it.
   */
  removeNamedImports(): this {
    const importClause = this.getImportClause();
    if (importClause == null)
      return this;

    const namedImportsNode = importClause.getNamedBindings();
    if (namedImportsNode == null || namedImportsNode.getKind() !== SyntaxKind.NamedImports)
      return this;

    // ex. import defaultExport, { Export1 } from "module-name";
    const defaultImport = this.getDefaultImport();
    if (defaultImport != null) {
      const commaToken = defaultImport.getNextSiblingIfKindOrThrow(SyntaxKind.CommaToken);
      removeChildren({ children: [commaToken, namedImportsNode] });
      return this;
    }

    // ex. import { Export1 } from "module-name";
    if (importClause.isTypeOnly()) {
      if (getNamedImportsCount(this) === 0)
        return this;
      insertIntoParentTextRange({
        parent: importClause,
        newText: "{}",
        insertPos: namedImportsNode.getStart(),
        replacing: {
          textLength: namedImportsNode.getWidth(),
        },
      });
      return this;
    }

    const fromKeyword = importClause.getNextSiblingIfKindOrThrow(SyntaxKind.FromKeyword);
    removeChildren({ children: [importClause, fromKeyword], removePrecedingSpaces: true });
    return this;
  }

  /**
   * Gets the import clause or throws if it doesn't exist.
   */
  getImportClauseOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(this.getImportClause(), message ?? "Expected to find an import clause.", this);
  }

  /**
   * Gets the import clause or returns undefined if it doesn't exist.
   */
  getImportClause() {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.importClause);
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
  set(structure: Partial<ImportDeclarationStructure>) {
    const willBeDeferred = validateSetStructure(this, structure);

    callBaseSet(ImportDeclarationBase.prototype, this, structure);

    if (structure.isTypeOnly === false && !structure.isDeferred)
      this.setIsTypeOnly(false);

    if (structure.isTypeOnly && this.isDeferred())
      this.setIsTypeOnly(true);
    else if (structure.isDeferred === false)
      this.setIsDeferred(false);

    if (structure.defaultImport != null)
      this.setDefaultImport(structure.defaultImport);
    else if (structure.hasOwnProperty(nameof(structure, "defaultImport")))
      this.removeDefaultImport();

    if (structure.hasOwnProperty(nameof(structure, "namedImports")))
      this.removeNamedImports();

    if (structure.namespaceImport != null)
      this.setNamespaceImport(structure.namespaceImport);
    else if (structure.hasOwnProperty(nameof(structure, "namespaceImport")))
      this.removeNamespaceImport();

    if (hasNamedImportStructures(structure.namedImports)) {
      setEmptyNamedImport(this);
      this.addNamedImports(structure.namedImports);
    }

    if (structure.moduleSpecifier != null)
      this.setModuleSpecifier(structure.moduleSpecifier);

    if (structure.isTypeOnly)
      this.setIsTypeOnly(true);
    if (willBeDeferred)
      this.setIsDeferred(true);

    if (structure.hasOwnProperty(nameof(structure, "attributes")))
      this.setAttributes(structure.attributes);

    return this;
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): ImportDeclarationStructure {
    const importClause = this.compilerNode.importClause;
    const namedBindings = importClause?.namedBindings;
    const attributes = this.compilerNode.attributes;
    const defaultImport = importClause?.name;
    const namespaceImport = namedBindings != null && ts.isNamespaceImport(namedBindings) ? namedBindings.name : undefined;

    return callBaseGetStructure<ImportDeclarationSpecificStructure>(ImportDeclarationBase.prototype, this, {
      kind: StructureKind.ImportDeclaration,
      isTypeOnly: this.isTypeOnly(),
      isDeferred: this.isDeferred(),
      defaultImport: defaultImport?.text,
      moduleSpecifier: this.getModuleSpecifierValue(),
      namedImports: this.getNamedImports().map(node => node.getStructure()),
      namespaceImport: namespaceImport?.text,
      attributes: attributes ? attributes.attributes.map(e => this._getNodeFromCompilerNode(e).getStructure()) : undefined,
    });
  }
}

function validateSetStructure(node: ImportDeclaration, structure: Partial<ImportDeclarationStructure>) {
  if (structure.isTypeOnly && structure.isDeferred)
    throw new errors.InvalidOperationError("An import declaration cannot be both type-only and deferred.");

  const willBeDeferred = structure.isDeferred === true
    || (node.isDeferred() && structure.isDeferred !== false && !structure.isTypeOnly);
  if (!willBeDeferred)
    return false;

  const hasNamespaceImport = structure.namespaceImport != null
    ? !StringUtils.isNullOrWhitespace(structure.namespaceImport)
    : structure.hasOwnProperty(nameof(structure, "namespaceImport"))
    ? false
    : node.getNamespaceImport() != null;
  const hasDefaultImport = structure.defaultImport != null
    ? !StringUtils.isNullOrWhitespace(structure.defaultImport)
    : structure.hasOwnProperty(nameof(structure, "defaultImport"))
    ? false
    : node.getDefaultImport() != null;
  const hasNamedImports = hasNamedImportStructures(structure.namedImports)
    ? true
    : structure.hasOwnProperty(nameof(structure, "namedImports"))
    ? false
    : getNamedImportsCount(node) > 0;

  if (!hasNamespaceImport) {
    if (!hasDefaultImport && !hasNamedImports && node.getImportClause() == null)
      throw new errors.InvalidOperationError("Cannot set an import as deferred when there is no import clause.");
    throw new errors.InvalidOperationError("Cannot set an import as deferred when not a namespace import.");
  }

  if (hasDefaultImport)
    throw new errors.InvalidOperationError("Cannot set an import as deferred when a default import exists.");

  if (hasNamedImports)
    throw getErrorWhenNamespaceImportsExist();

  return true;
}

function hasNamedImportStructures(
  namedImports: ImportDeclarationStructure["namedImports"],
): namedImports is NonNullable<ImportDeclarationStructure["namedImports"]> {
  return namedImports != null && (namedImports instanceof Function || namedImports.length > 0);
}

function setEmptyNamedImport(node: ImportDeclaration) {
  const importClause = node.getNodeProperty("importClause");
  const writer = node._getWriter();
  const namedImportStructurePrinter = node._context.structurePrinterFactory.forNamedImportExportSpecifier({ allowStringLiteralAlias: false });
  namedImportStructurePrinter.printTextsWithBraces(writer, []);
  const emptyBracesText = writer.toString();

  if (node.getNamespaceImport() != null)
    throw getErrorWhenNamespaceImportsExist();
  if (node.isDeferred())
    throw new errors.InvalidOperationError("Cannot add a named import to a deferred import declaration.");

  if (importClause == null) {
    insertIntoParentTextRange({
      insertPos: node.getFirstChildByKindOrThrow(SyntaxKind.ImportKeyword).getEnd(),
      parent: node,
      newText: ` ${emptyBracesText} from`,
    });
    return;
  }

  const replaceNode = importClause.getNamedBindings();
  if (replaceNode != null) {
    insertIntoParentTextRange({
      parent: importClause,
      newText: emptyBracesText,
      insertPos: replaceNode.getStart(),
      replacing: {
        textLength: replaceNode.getWidth(),
      },
    });
    return;
  }

  const defaultImport = importClause.getDefaultImport();
  if (defaultImport != null) {
    insertIntoParentTextRange({
      insertPos: defaultImport.getEnd(),
      parent: importClause,
      newText: `, ${emptyBracesText}`,
    });
    return;
  }
}

function needsQueuedIndentationForNamedImports(
  namedImports: ReadonlyArray<OptionalKind<ImportSpecifierStructure> | string | WriterFunction> | WriterFunction,
): boolean {
  if (namedImports instanceof Function)
    return true;
  for (let i = 0; i < namedImports.length; i++) {
    const item = namedImports[i];
    if (typeof item === "string") {
      if (item.includes("\n") || item.includes("//"))
        return true;
      continue;
    }
    if (item instanceof Function || item == null)
      return true;
    if (item.leadingTrivia != null || item.trailingTrivia != null)
      return true;
    if (item.name.includes("\n") || item.name.includes("//"))
      return true;
    if (item.alias != null && (item.alias.includes("\n") || item.alias.includes("//")))
      return true;
  }
  return false;
}

function getNamedImportsCount(node: ImportDeclaration) {
  const namedBindings = node.compilerNode.importClause?.namedBindings;
  return namedBindings != null && ts.isNamedImports(namedBindings) ? namedBindings.elements.length : 0;
}

function getErrorWhenNamespaceImportsExist() {
  return new errors.InvalidOperationError("Cannot add a named import to an import declaration that has a namespace import.");
}
