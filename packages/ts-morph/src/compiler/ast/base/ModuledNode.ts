import { ArrayUtils, errors, SyntaxKind, ts } from "@ts-morph/common";
import { FormattingKind, removeChildrenWithFormatting } from "../../../manipulation";
import {
  ExportAssignmentStructure,
  ExportDeclarationStructure,
  ImportDeclarationStructure,
  ImportEqualsDeclarationStructure,
  OptionalKind,
} from "../../../structures";
import { Constructor } from "../../../types";
import { getNotFoundErrorMessageForNameOrFindFunction } from "../../../utils";
import { Symbol } from "../../symbols";
import { ExportedDeclarations } from "../aliases";
import { Node } from "../common";
import { ExportAssignment, ExportDeclaration, ImportDeclaration, ImportEqualsDeclaration } from "../module";
import { StatementedNode } from "../statement";
import { isComment } from "../utils";

export type ModuledNodeExtensionType = Node<ts.SourceFile | ts.ModuleDeclaration> & StatementedNode;

export interface ModuledNode {
  /**
   * Adds an import.
   * @param structure - Structure that represents the import.
   */
  addImportDeclaration(structure: OptionalKind<ImportDeclarationStructure>): ImportDeclaration;
  /**
   * Adds imports.
   * @param structures - Structures that represent the imports.
   */
  addImportDeclarations(structures: ReadonlyArray<OptionalKind<ImportDeclarationStructure>>): ImportDeclaration[];
  /**
   * Insert an import.
   * @param index - Child index to insert at.
   * @param structure - Structure that represents the import.
   */
  insertImportDeclaration(index: number, structure: OptionalKind<ImportDeclarationStructure>): ImportDeclaration;
  /**
   * Inserts imports.
   * @param index - Child index to insert at.
   * @param structures - Structures that represent the imports to insert.
   */
  insertImportDeclarations(index: number, structures: ReadonlyArray<OptionalKind<ImportDeclarationStructure>>): ImportDeclaration[];
  /**
   * Gets the first import declaration that matches a condition, or undefined if it doesn't exist.
   * @param condition - Condition to get the import declaration by.
   */
  getImportDeclaration(condition: (importDeclaration: ImportDeclaration) => boolean): ImportDeclaration | undefined;
  /**
   * Gets the first import declaration that matches a module specifier, or undefined if it doesn't exist.
   * @param module - Module specifier to get the import declaration by.
   */
  getImportDeclaration(moduleSpecifier: string): ImportDeclaration | undefined;
  /** @internal */
  getImportDeclaration(conditionOrModuleSpecifier: string | ((importDeclaration: ImportDeclaration) => boolean)): ImportDeclaration | undefined;
  /**
   * Gets the first import declaration that matches a condition, or throws if it doesn't exist.
   * @param condition - Condition to get the import declaration by.
   */
  getImportDeclarationOrThrow(condition: (importDeclaration: ImportDeclaration) => boolean): ImportDeclaration;
  /**
   * Gets the first import declaration that matches a module specifier, or throws if it doesn't exist.
   * @param module - Module specifier to get the import declaration by.
   */
  getImportDeclarationOrThrow(moduleSpecifier: string): ImportDeclaration;
  /** @internal */
  getImportDeclarationOrThrow(conditionOrModuleSpecifier: string | ((importDeclaration: ImportDeclaration) => boolean)): ImportDeclaration;
  /**
   * Get the module's import declarations.
   */
  getImportDeclarations(): ImportDeclaration[];
  /**
   * Adds an import equals declaration.
   * @param structure - Structure that represents the import equals declaration.
   */
  addImportEqualsDeclaration(structure: OptionalKind<ImportEqualsDeclarationStructure>): ImportEqualsDeclaration;
  /**
   * Adds import equals declarations.
   * @param structures - Structures that represent the import equals declarations.
   */
  addImportEqualsDeclarations(structures: ReadonlyArray<OptionalKind<ImportEqualsDeclarationStructure>>): ImportEqualsDeclaration[];
  /**
   * Inserts an import equals declaration.
   * @param index - Child index to insert at.
   * @param structure - Structure that represents the import equals declaration.
   */
  insertImportEqualsDeclaration(index: number, structure: OptionalKind<ImportEqualsDeclarationStructure>): ImportEqualsDeclaration;
  /**
   * Inserts import equals declarations.
   * @param index - Child index to insert at.
   * @param structures - Structures that represent the import equals declarations to insert.
   */
  insertImportEqualsDeclarations(index: number, structures: ReadonlyArray<OptionalKind<ImportEqualsDeclarationStructure>>): ImportEqualsDeclaration[];
  /**
   * Gets the first import equals declaration that matches a name, or undefined if it doesn't exist.
   * @param name - Name of the import equals declaration.
   */
  getImportEqualsDeclaration(name: string): ImportEqualsDeclaration | undefined;
  /**
   * Gets the first import equals declaration that matches a condition, or undefined if it doesn't exist.
   * @param condition - Condition to get the import equals declaration by.
   */
  getImportEqualsDeclaration(condition: (declaration: ImportEqualsDeclaration) => boolean): ImportEqualsDeclaration | undefined;
  /** @internal */
  getImportEqualsDeclaration(nameOrCondition: string | ((declaration: ImportEqualsDeclaration) => boolean)): ImportEqualsDeclaration | undefined;
  /**
   * Gets the first import equals declaration that matches a name, or throws if it doesn't exist.
   * @param name - Name of the import equals declaration.
   * @param message - Optional error message.
   */
  getImportEqualsDeclarationOrThrow(name: string, message?: string | (() => string)): ImportEqualsDeclaration;
  /**
   * Gets the first import equals declaration that matches a condition, or throws if it doesn't exist.
   * @param condition - Condition to get the import equals declaration by.
   * @param message - Optional error message.
   */
  getImportEqualsDeclarationOrThrow(condition: (declaration: ImportEqualsDeclaration) => boolean, message?: string | (() => string)): ImportEqualsDeclaration;
  /** @internal */
  getImportEqualsDeclarationOrThrow(
    nameOrCondition: string | ((declaration: ImportEqualsDeclaration) => boolean),
    message?: string | (() => string),
  ): ImportEqualsDeclaration;
  /**
   * Gets the module's import equals declarations.
   */
  getImportEqualsDeclarations(): ImportEqualsDeclaration[];
  /**
   * Add export declarations.
   * @param structure - Structure that represents the export.
   */
  addExportDeclaration(structure: OptionalKind<ExportDeclarationStructure>): ExportDeclaration;
  /**
   * Add export declarations.
   * @param structures - Structures that represent the exports.
   */
  addExportDeclarations(structures: ReadonlyArray<OptionalKind<ExportDeclarationStructure>>): ExportDeclaration[];
  /**
   * Insert an export declaration.
   * @param index - Child index to insert at.
   * @param structure - Structure that represents the export.
   */
  insertExportDeclaration(index: number, structure: OptionalKind<ExportDeclarationStructure>): ExportDeclaration;
  /**
   * Insert export declarations.
   * @param index - Child index to insert at.
   * @param structures - Structures that represent the exports to insert.
   */
  insertExportDeclarations(index: number, structures: ReadonlyArray<OptionalKind<ExportDeclarationStructure>>): ExportDeclaration[];
  /*
   * Gets the first export declaration that matches a condition, or undefined if it doesn't exist.
   * @param condition - Condition to get the export declaration by.
   */
  getExportDeclaration(condition: (exportDeclaration: ExportDeclaration) => boolean, message?: string | (() => string)): ExportDeclaration | undefined;
  /**
   * Gets the first export declaration that matches a module specifier, or undefined if it doesn't exist.
   * @param module - Module specifier to get the export declaration by.
   */
  getExportDeclaration(moduleSpecifier: string): ExportDeclaration | undefined;
  /** @internal */
  getExportDeclaration(conditionOrModuleSpecifier: string | ((exportDeclaration: ExportDeclaration) => boolean)): ExportDeclaration | undefined;
  /**
   * Gets the first export declaration that matches a condition, or throws if it doesn't exist.
   * @param condition - Condition to get the export declaration by.
   */
  getExportDeclarationOrThrow(condition: (exportDeclaration: ExportDeclaration) => boolean, message?: string | (() => string)): ExportDeclaration;
  /**
   * Gets the first export declaration that matches a module specifier, or throws if it doesn't exist.
   * @param module - Module specifier to get the export declaration by.
   */
  getExportDeclarationOrThrow(moduleSpecifier: string, message?: string | (() => string)): ExportDeclaration;
  /** @internal */
  getExportDeclarationOrThrow(
    conditionOrModuleSpecifier: string | ((exportDeclaration: ExportDeclaration) => boolean),
    message?: string | (() => string),
  ): ExportDeclaration;
  /**
   * Get the export declarations.
   */
  getExportDeclarations(): ExportDeclaration[];
  /**
   * Add export assignments.
   * @param structure - Structure that represents the export.
   */
  addExportAssignment(structure: OptionalKind<ExportAssignmentStructure>): ExportAssignment;
  /**
   * Add export assignments.
   * @param structures - Structures that represent the exports.
   */
  addExportAssignments(structures: ReadonlyArray<OptionalKind<ExportAssignmentStructure>>): ExportAssignment[];
  /**
   * Insert an export assignment.
   * @param index - Child index to insert at.
   * @param structure - Structure that represents the export.
   */
  insertExportAssignment(index: number, structure: OptionalKind<ExportAssignmentStructure>): ExportAssignment;
  /**
   * Insert export assignments into a file.
   * @param index - Child index to insert at.
   * @param structures - Structures that represent the exports to insert.
   */
  insertExportAssignments(index: number, structures: ReadonlyArray<OptionalKind<ExportAssignmentStructure>>): ExportAssignment[];
  /**
   * Gets the first export assignment that matches a condition, or undefined if it doesn't exist.
   * @param condition - Condition to get the export assignment by.
   */
  getExportAssignment(condition: (exportAssignment: ExportAssignment) => boolean): ExportAssignment | undefined;
  /**
   * Gets the first export assignment that matches a condition, or throws if it doesn't exist.
   * @param condition - Condition to get the export assignment by.
   */
  getExportAssignmentOrThrow(condition: (exportAssignment: ExportAssignment) => boolean, message?: string | (() => string)): ExportAssignment;
  /**
   * Get the file's export assignments.
   */
  getExportAssignments(): ExportAssignment[];
  /**
   * Gets the default export symbol.
   */
  getDefaultExportSymbol(): Symbol | undefined;
  /**
   * Gets the default export symbol or throws if it doesn't exist.
   */
  getDefaultExportSymbolOrThrow(message?: string | (() => string)): Symbol;
  /**
   * Gets the export symbols.
   */
  getExportSymbols(): Symbol[];
  /**
   * Gets all the declarations that are exported from the module.
   *
   * The key is the name it's exported on and the value is the array of declarations for that name.
   *
   * This will include declarations that are transitively exported from other modules. If you mean to get the export
   * declarations then use `.getExportDeclarations()`.
   */
  getExportedDeclarations(): ReadonlyMap<string, ExportedDeclarations[]>;
  /**
   * Removes any "export default".
   */
  removeDefaultExport(defaultExportSymbol?: Symbol | undefined): this;
}

export function ModuledNode<T extends Constructor<ModuledNodeExtensionType>>(Base: T): Constructor<ModuledNode> & T {
  return class extends Base implements ModuledNode {
    addImportDeclaration(structure: OptionalKind<ImportDeclarationStructure>) {
      return this.addImportDeclarations([structure])[0];
    }

    addImportDeclarations(structures: ReadonlyArray<OptionalKind<ImportDeclarationStructure>>) {
      const compilerChildren = this._getCompilerStatementsWithComments();

      return this.insertImportDeclarations(getInsertIndex(), structures);

      function getInsertIndex() {
        let insertIndex = 0;
        let wasLastComment = true;

        for (let i = 0; i < compilerChildren.length; i++) {
          const child = compilerChildren[i];
          // Insert after any multiline comments at the beginning of the file.
          // A multi-line comment is likely a file header.
          if (wasLastComment && child.kind === SyntaxKind.MultiLineCommentTrivia)
            insertIndex = i + 1;
          else {
            wasLastComment = false;
            if (child.kind === SyntaxKind.ImportDeclaration)
              insertIndex = i + 1;
          }
        }

        return insertIndex;
      }
    }

    insertImportDeclaration(index: number, structure: OptionalKind<ImportDeclarationStructure>) {
      return this.insertImportDeclarations(index, [structure])[0];
    }

    insertImportDeclarations(index: number, structures: ReadonlyArray<OptionalKind<ImportDeclarationStructure>>): ImportDeclaration[] {
      return this._insertChildren({
        expectedKind: SyntaxKind.ImportDeclaration,
        index,
        structures,
        write: (writer, info) => {
          this._standardWrite(writer, info, () => {
            this._context.structurePrinterFactory.forImportDeclaration().printTexts(writer, structures);
          }, {
            previousNewLine: previousMember => Node.isImportDeclaration(previousMember) || isComment(previousMember.compilerNode),
            nextNewLine: nextMember => Node.isImportDeclaration(nextMember),
          });
        },
      });
    }

    getImportDeclaration(conditionOrModuleSpecifier: string | ((importDeclaration: ImportDeclaration) => boolean)) {
      const statements = getCompilerStatements(this.compilerNode);
      if (statements == null)
        return undefined;

      if (typeof conditionOrModuleSpecifier === "string") {
        for (let i = 0; i < statements.length; i++) {
          const statement = statements[i];
          if (statement.kind !== SyntaxKind.ImportDeclaration)
            continue;
          const specifier = (statement as ts.ImportDeclaration).moduleSpecifier;
          if (!ts.isStringLiteral(specifier))
            throw new errors.InvalidOperationError("Expected the module specifier to be a string literal.");
          if (specifier.text === conditionOrModuleSpecifier)
            return this._getNodeFromCompilerNode(statement as ts.ImportDeclaration);
        }
        return undefined;
      }

      for (let i = 0; i < statements.length; i++) {
        const statement = statements[i];
        if (statement.kind !== SyntaxKind.ImportDeclaration)
          continue;
        const wrapped = this._getNodeFromCompilerNode(statement as ts.ImportDeclaration);
        if (conditionOrModuleSpecifier(wrapped))
          return wrapped;
      }
      return undefined;
    }

    getImportDeclarationOrThrow(conditionOrModuleSpecifier: string | ((importDeclaration: ImportDeclaration) => boolean), message?: string | (() => string)) {
      return errors.throwIfNullOrUndefined(
        this.getImportDeclaration(conditionOrModuleSpecifier),
        message ?? "Expected to find an import with the provided condition.",
        this,
      );
    }

    getImportDeclarations(): ImportDeclaration[] {
      const statements = getCompilerStatements(this.compilerNode);
      if (statements == null || statements.length === 0)
        return [];
      const compilerFactory = this._context.compilerFactory;
      const sourceFile = this._sourceFile;
      const result: ImportDeclaration[] = [];
      for (let i = 0; i < statements.length; i++) {
        const statement = statements[i];
        if (statement.kind === SyntaxKind.ImportDeclaration)
          result.push(compilerFactory.getNodeFromCompilerNode(statement as ts.ImportDeclaration, sourceFile));
      }
      return result;
    }

    addImportEqualsDeclaration(structure: OptionalKind<ImportEqualsDeclarationStructure>) {
      return this.addImportEqualsDeclarations([structure])[0];
    }

    addImportEqualsDeclarations(structures: ReadonlyArray<OptionalKind<ImportEqualsDeclarationStructure>>) {
      if (structures.length === 0)
        return [];

      const compilerChildren = this._getCompilerStatementsWithComments();

      return this.insertImportEqualsDeclarations(getInsertIndex(), structures);

      function getInsertIndex() {
        let insertIndex = 0;
        let wasLastComment = true;

        for (let i = 0; i < compilerChildren.length; i++) {
          const child = compilerChildren[i];
          // insert after leading multiline comments since they are likely a file header
          if (wasLastComment && child.kind === SyntaxKind.MultiLineCommentTrivia)
            insertIndex = i + 1;
          else {
            wasLastComment = false;
            if (child.kind === SyntaxKind.ImportDeclaration || child.kind === SyntaxKind.ImportEqualsDeclaration)
              insertIndex = i + 1;
          }
        }

        return insertIndex;
      }
    }

    insertImportEqualsDeclaration(index: number, structure: OptionalKind<ImportEqualsDeclarationStructure>) {
      return this.insertImportEqualsDeclarations(index, [structure])[0];
    }

    insertImportEqualsDeclarations(index: number, structures: ReadonlyArray<OptionalKind<ImportEqualsDeclarationStructure>>): ImportEqualsDeclaration[] {
      if (structures.length === 0)
        return [];

      return this._insertChildren({
        expectedKind: SyntaxKind.ImportEqualsDeclaration,
        index,
        structures,
        write: (writer, info) => {
          this._standardWrite(writer, info, () => {
            this._context.structurePrinterFactory.forImportEqualsDeclaration().printTexts(writer, structures);
          }, {
            previousNewLine: previousMember =>
              Node.isImportEqualsDeclaration(previousMember) || Node.isImportDeclaration(previousMember) || isComment(previousMember.compilerNode),
            nextNewLine: nextMember => Node.isImportEqualsDeclaration(nextMember) || Node.isImportDeclaration(nextMember),
          });
        },
      });
    }

    getImportEqualsDeclaration(nameOrCondition: string | ((declaration: ImportEqualsDeclaration) => boolean)) {
      const statements = getCompilerStatements(this.compilerNode);
      if (statements == null)
        return undefined;

      if (typeof nameOrCondition === "string") {
        for (let i = 0; i < statements.length; i++) {
          const statement = statements[i];
          if (statement.kind !== SyntaxKind.ImportEqualsDeclaration)
            continue;
          if ((statement as ts.ImportEqualsDeclaration).name.text === nameOrCondition)
            return this._getNodeFromCompilerNode(statement as ts.ImportEqualsDeclaration);
        }
        return undefined;
      }

      for (let i = 0; i < statements.length; i++) {
        const statement = statements[i];
        if (statement.kind !== SyntaxKind.ImportEqualsDeclaration)
          continue;
        const wrapped = this._getNodeFromCompilerNode(statement as ts.ImportEqualsDeclaration);
        if (nameOrCondition(wrapped))
          return wrapped;
      }
      return undefined;
    }

    getImportEqualsDeclarationOrThrow(
      nameOrCondition: string | ((declaration: ImportEqualsDeclaration) => boolean),
      message?: string | (() => string),
    ): ImportEqualsDeclaration {
      const declaration = this.getImportEqualsDeclaration(nameOrCondition);
      if (declaration != null)
        return declaration;
      throw new errors.InvalidOperationError(
        typeof message === "function"
          ? message()
          : (message ?? getNotFoundErrorMessageForNameOrFindFunction("import equals declaration", nameOrCondition)),
        this,
      );
    }

    getImportEqualsDeclarations(): ImportEqualsDeclaration[] {
      const statements = getCompilerStatements(this.compilerNode);
      if (statements == null || statements.length === 0)
        return [];
      const compilerFactory = this._context.compilerFactory;
      const sourceFile = this._sourceFile;
      const result: ImportEqualsDeclaration[] = [];
      for (let i = 0; i < statements.length; i++) {
        const statement = statements[i];
        if (statement.kind === SyntaxKind.ImportEqualsDeclaration)
          result.push(compilerFactory.getNodeFromCompilerNode(statement as ts.ImportEqualsDeclaration, sourceFile));
      }
      return result;
    }

    addExportDeclaration(structure: OptionalKind<ExportDeclarationStructure>) {
      return this.addExportDeclarations([structure])[0];
    }

    addExportDeclarations(structures: ReadonlyArray<OptionalKind<ExportDeclarationStructure>>) {
      // always insert at end of module because of export {Identifier}; statements
      return this.insertExportDeclarations(this.getChildSyntaxListOrThrow().getChildCount(), structures);
    }

    insertExportDeclaration(index: number, structure: OptionalKind<ExportDeclarationStructure>) {
      return this.insertExportDeclarations(index, [structure])[0];
    }

    insertExportDeclarations(index: number, structures: ReadonlyArray<OptionalKind<ExportDeclarationStructure>>): ExportDeclaration[] {
      return this._insertChildren({
        expectedKind: SyntaxKind.ExportDeclaration,
        index,
        structures,
        write: (writer, info) => {
          this._standardWrite(writer, info, () => {
            this._context.structurePrinterFactory.forExportDeclaration().printTexts(writer, structures);
          }, {
            previousNewLine: previousMember => Node.isExportDeclaration(previousMember) || isComment(previousMember.compilerNode),
            nextNewLine: nextMember => Node.isExportDeclaration(nextMember),
          });
        },
      });
    }

    getExportDeclaration(conditionOrModuleSpecifier: string | ((exportDeclaration: ExportDeclaration) => boolean)) {
      const statements = getCompilerStatements(this.compilerNode);
      if (statements == null)
        return undefined;

      if (typeof conditionOrModuleSpecifier === "string") {
        for (let i = 0; i < statements.length; i++) {
          const statement = statements[i];
          if (statement.kind !== SyntaxKind.ExportDeclaration)
            continue;
          const specifier = (statement as ts.ExportDeclaration).moduleSpecifier;
          if (specifier == null)
            continue;
          if (!ts.isStringLiteral(specifier))
            throw new errors.InvalidOperationError("Expected the module specifier to be a string literal.");
          if (specifier.text === conditionOrModuleSpecifier)
            return this._getNodeFromCompilerNode(statement as ts.ExportDeclaration);
        }
        return undefined;
      }

      for (let i = 0; i < statements.length; i++) {
        const statement = statements[i];
        if (statement.kind !== SyntaxKind.ExportDeclaration)
          continue;
        const wrapped = this._getNodeFromCompilerNode(statement as ts.ExportDeclaration);
        if (conditionOrModuleSpecifier(wrapped))
          return wrapped;
      }
      return undefined;
    }

    getExportDeclarationOrThrow(conditionOrModuleSpecifier: string | ((exportDeclaration: ExportDeclaration) => boolean), message?: string | (() => string)) {
      return errors.throwIfNullOrUndefined(
        this.getExportDeclaration(conditionOrModuleSpecifier),
        message ?? "Expected to find an export declaration with the provided condition.",
        this,
      );
    }

    getExportDeclarations(): ExportDeclaration[] {
      const statements = getCompilerStatements(this.compilerNode);
      if (statements == null || statements.length === 0)
        return [];
      const compilerFactory = this._context.compilerFactory;
      const sourceFile = this._sourceFile;
      const result: ExportDeclaration[] = [];
      for (let i = 0; i < statements.length; i++) {
        const statement = statements[i];
        if (statement.kind === SyntaxKind.ExportDeclaration)
          result.push(compilerFactory.getNodeFromCompilerNode(statement as ts.ExportDeclaration, sourceFile));
      }
      return result;
    }

    addExportAssignment(structure: OptionalKind<ExportAssignmentStructure>) {
      return this.addExportAssignments([structure])[0];
    }

    addExportAssignments(structures: ReadonlyArray<OptionalKind<ExportAssignmentStructure>>) {
      // always insert at end of file because of export {Identifier}; statements
      return this.insertExportAssignments(this.getChildSyntaxListOrThrow().getChildCount(), structures);
    }

    insertExportAssignment(index: number, structure: OptionalKind<ExportAssignmentStructure>) {
      return this.insertExportAssignments(index, [structure])[0];
    }

    insertExportAssignments(index: number, structures: ReadonlyArray<OptionalKind<ExportAssignmentStructure>>): ExportAssignment[] {
      return this._insertChildren({
        expectedKind: SyntaxKind.ExportAssignment,
        index,
        structures,
        write: (writer, info) => {
          this._standardWrite(writer, info, () => {
            this._context.structurePrinterFactory.forExportAssignment().printTexts(writer, structures);
          }, {
            previousNewLine: previousMember => Node.isExportAssignment(previousMember) || isComment(previousMember.compilerNode),
            nextNewLine: nextMember => Node.isExportAssignment(nextMember),
          });
        },
      });
    }

    getExportAssignment(condition: (exportAssignment: ExportAssignment) => boolean): ExportAssignment | undefined {
      const statements = getCompilerStatements(this.compilerNode);
      if (statements == null)
        return undefined;

      for (let i = 0; i < statements.length; i++) {
        const statement = statements[i];
        if (statement.kind !== SyntaxKind.ExportAssignment)
          continue;
        const wrapped = this._getNodeFromCompilerNode(statement as ts.ExportAssignment);
        if (condition(wrapped))
          return wrapped;
      }
      return undefined;
    }

    getExportAssignmentOrThrow(condition: (exportAssignment: ExportAssignment) => boolean, message?: string | (() => string)): ExportAssignment {
      return errors.throwIfNullOrUndefined(
        this.getExportAssignment(condition),
        message ?? "Expected to find an export assignment with the provided condition.",
        this,
      );
    }

    getExportAssignments(): ExportAssignment[] {
      const statements = getCompilerStatements(this.compilerNode);
      if (statements == null || statements.length === 0)
        return [];
      const compilerFactory = this._context.compilerFactory;
      const sourceFile = this._sourceFile;
      const result: ExportAssignment[] = [];
      for (let i = 0; i < statements.length; i++) {
        const statement = statements[i];
        if (statement.kind === SyntaxKind.ExportAssignment)
          result.push(compilerFactory.getNodeFromCompilerNode(statement as ts.ExportAssignment, sourceFile));
      }
      return result;
    }

    getDefaultExportSymbol(): Symbol | undefined {
      const sourceFileSymbol = this.getSymbol();

      // will be undefined when the module doesn't have an export
      if (sourceFileSymbol == null)
        return undefined;

      return sourceFileSymbol.getExport("default");
    }

    getDefaultExportSymbolOrThrow(message?: string | (() => string)): Symbol {
      return errors.throwIfNullOrUndefined(this.getDefaultExportSymbol(), message ?? "Expected to find a default export symbol");
    }

    getExportSymbols(): Symbol[] {
      const symbol = this.getSymbol();
      return symbol == null ? [] : this._context.typeChecker.getExportsOfModule(symbol);
    }

    getExportedDeclarations(): ReadonlyMap<string, ExportedDeclarations[]> {
      const result = new Map<string, ExportedDeclarations[]>();

      const exports = getExports(this);
      for (let s = 0; s < exports.length; s++) {
        const { name, declarations: exportedDeclarations } = exports[s];
        if (exportedDeclarations.length === 0)
          continue;

        let targetArray = result.get(name);
        if (targetArray == null) {
          targetArray = [];
          result.set(name, targetArray);
        }

        for (let i = 0; i < exportedDeclarations.length; i++)
          collectDeclarationHandlingImportsAndExports(exportedDeclarations[i], targetArray);
      }

      return result;

      /**
       * The exported names and where each one's symbol is declared.
       *
       * A file gets both in one request, because that is the shape a codemod sweeps a
       * project in and asking per symbol costs a crossing each. Anything else — a
       * namespace, an ambient module declaration — has no file to name, so it asks
       * for the symbols and reads their declarations, which is the same answer by a
       * longer route.
       */
      function getExports(node: ModuledNodeExtensionType & ModuledNode): { name: string; declarations: Node[] }[] {
        if (Node.isSourceFile(node))
          return node._context.typeChecker._getExportedSymbolsOfFiles([node.getFilePath()])[0];

        const exportSymbols = node.getExportSymbols();
        const items = new Array<{ name: string; declarations: Node[] }>(exportSymbols.length);
        for (let i = 0; i < exportSymbols.length; i++) {
          const symbol = exportSymbols[i];
          items[i] = { name: symbol.getName(), declarations: symbol.getDeclarations() };
        }
        return items;
      }
    }

    removeDefaultExport(defaultExportSymbol?: Symbol | undefined): this {
      defaultExportSymbol = defaultExportSymbol || this.getDefaultExportSymbol();

      if (defaultExportSymbol == null)
        return this;

      const declaration = defaultExportSymbol.getDeclarations()[0];
      if (declaration.compilerNode.kind === SyntaxKind.ExportAssignment)
        removeChildrenWithFormatting({ children: [declaration], getSiblingFormatting: () => FormattingKind.Newline });
      else if (Node.isModifierable(declaration)) {
        declaration.toggleModifier("default", false);
        declaration.toggleModifier("export", false);
      }

      return this;
    }
  };
}

function getCompilerStatements(node: ts.SourceFile | ts.ModuleDeclaration): ts.NodeArray<ts.Statement> | undefined {
  if (ts.isSourceFile(node))
    return node.statements;
  let body: ts.ModuleBody | undefined = node.body;
  while (body != null && ts.isModuleDeclaration(body))
    body = body.body;
  return body != null && ts.isModuleBlock(body) ? body.statements : undefined;
}

function collectDeclarationHandlingImportsAndExports(declaration: Node, result: ExportedDeclarations[]) {
  if (Node.isExportSpecifier(declaration)) {
    const targets = declaration.getLocalTargetDeclarations();
    for (let i = 0; i < targets.length; i++)
      collectDeclarationHandlingImportsAndExports(targets[i], result);
  } else if (Node.isExportAssignment(declaration)) {
    const expression = declaration.getExpression();
    if (expression == null || expression.getKind() !== SyntaxKind.Identifier) {
      result.push(expression as ExportedDeclarations);
      return;
    }
    collectDeclarationsForSymbol(expression.getSymbol(), result);
  } else if (Node.isImportSpecifier(declaration)) {
    const symbol = declaration.getNameNode().getSymbol();
    if (symbol == null)
      return;
    collectDeclarationsForSymbol(symbol.getAliasedSymbol() || symbol, result);
  } else if (Node.isImportClause(declaration)) {
    const identifier = declaration.getDefaultImport();
    if (identifier == null)
      return;
    const symbol = identifier.getSymbol();
    if (symbol == null)
      return;
    collectDeclarationsForSymbol(symbol.getAliasedSymbol() || symbol, result);
  } else if (Node.isNamespaceImport(declaration) || Node.isNamespaceExport(declaration)) {
    const symbol = declaration.getNameNode().getSymbol();
    if (symbol == null)
      return;
    collectDeclarationsForSymbol(symbol.getAliasedSymbol() || symbol, result);
  } else {
    result.push(declaration as ExportedDeclarations);
  }
}

function collectDeclarationsForSymbol(symbol: Symbol | undefined, result: ExportedDeclarations[]) {
  if (symbol == null)
    return;
  const declarations = symbol.getDeclarations();
  for (let i = 0; i < declarations.length; i++)
    collectDeclarationHandlingImportsAndExports(declarations[i], result);
}
