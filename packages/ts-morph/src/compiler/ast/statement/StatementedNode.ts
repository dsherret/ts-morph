import { errors, getSyntaxKindName, nameof, SyntaxKind, ts } from "@ts-morph/common";
import { CodeBlockWriter } from "../../../codeBlockWriter";
import {
  InsertIntoBracesOrSourceFileOptionsWriteInfo,
  insertIntoBracesOrSourceFileWithGetChildren,
  removeStatementedNodeChildren,
  verifyAndGetIndex,
} from "../../../manipulation";
import {
  ClassDeclarationStructure,
  EnumDeclarationStructure,
  FunctionDeclarationStructure,
  InterfaceDeclarationStructure,
  ModuleDeclarationStructure,
  OptionalKind,
  StatementedNodeStructure,
  StatementStructures,
  Structure,
  TypeAliasDeclarationStructure,
  VariableStatementStructure,
} from "../../../structures";
import { Constructor, WriterFunction } from "../../../types";
import { getNotFoundErrorMessageForNameOrFindFunction, isNodeAmbientOrInAmbientContext } from "../../../utils";
import { insertChildrenIntoConciseArrowFunction, insertStatementsIntoConciseArrowFunction, isConciseArrowFunction } from "../base/helpers";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { ClassDeclaration } from "../class";
import { Node } from "../common";
import { EnumDeclaration } from "../enum";
import { FunctionDeclaration } from "../function";
import { InterfaceDeclaration } from "../interface";
import { ImplementedKindToNodeMappings } from "../kindToNodeMappings.generated";
import { ModuleDeclaration } from "../module";
import { bindingNameMatches, compilerNodeTextEquals, getCompilerNodeText } from "../name/helpers/compilerNodeNameHelpers";
import { CommentStatement, Statement, VariableStatement } from "../statement";
import { TypeAliasDeclaration } from "../type";
import { ExtendedParser, StatementContainerNodes } from "../utils";
import { VariableDeclaration } from "../variable";

export type StatementedNodeExtensionType = Node<
  ts.SourceFile | ts.FunctionDeclaration | ts.ModuleDeclaration | ts.FunctionLikeDeclaration | ts.CaseClause | ts.DefaultClause | ts.ModuleBlock
>;

export interface KindToNodeMappingsWithCommentStatements extends ImplementedKindToNodeMappings {
  [kind: number]: Node;
  [SyntaxKind.SingleLineCommentTrivia]: CommentStatement;
  [SyntaxKind.MultiLineCommentTrivia]: CommentStatement;
}

export interface StatementedNode {
  /**
   * Gets the node's statements.
   */
  getStatements(): Statement[];
  /**
   * Gets the node's statements with comment statements.
   */
  getStatementsWithComments(): Statement[];
  /**
   * Gets the first statement that matches the provided condition or returns undefined if it doesn't exist.
   * @param findFunction - Function to find the statement by.
   */
  getStatement<T extends Statement>(findFunction: (statement: Statement) => statement is T): T | undefined;
  /**
   * Gets the first statement that matches the provided condition or returns undefined if it doesn't exist.
   * @param findFunction - Function to find the statement by.
   */
  getStatement(findFunction: (statement: Statement) => boolean): Statement | undefined;
  /**
   * Gets the first statement that matches the provided condition or throws if it doesn't exist.
   * @param findFunction - Function to find the statement by.
   */
  getStatementOrThrow<T extends Statement>(findFunction: (statement: Statement) => statement is T): T;
  /**
   * Gets the first statement that matches the provided condition or throws if it doesn't exist.
   * @param findFunction - Function to find the statement by.
   */
  getStatementOrThrow(findFunction: (statement: Statement) => boolean): Statement;
  /**
   * Gets the first statement that matches the provided syntax kind or returns undefined if it doesn't exist.
   * @param kind - Syntax kind to find the node by.
   */
  getStatementByKind<TKind extends SyntaxKind>(kind: TKind): KindToNodeMappingsWithCommentStatements[TKind] | undefined;
  /**
   * Gets the first statement that matches the provided syntax kind or throws if it doesn't exist.
   * @param kind - Syntax kind to find the node by.
   */
  getStatementByKindOrThrow<TKind extends SyntaxKind>(kind: TKind): KindToNodeMappingsWithCommentStatements[TKind];
  /**
   * Add statements.
   * @param statements - statements to add.
   * @returns The statements that were added.
   */
  addStatements(statements: string | WriterFunction | ReadonlyArray<string | WriterFunction | StatementStructures>): Statement[];
  /**
   * Inserts statements at the specified index.
   * @param index - Child index to insert at.
   * @param statements - Statements to insert.
   * @returns The statements that were inserted.
   */
  insertStatements(index: number, statements: string | WriterFunction | ReadonlyArray<string | WriterFunction | StatementStructures>): Statement[];
  /**
   * Removes the statement at the specified index.
   * @param index - Child index to remove the statement at.
   */
  removeStatement(index: number): this;
  /**
   * Removes the statements at the specified index range.
   * @param indexRange - The start and end inclusive index range to remove.
   */
  removeStatements(indexRange: [number, number]): this;
  /**
   * Adds an class declaration as a child.
   * @param structure - Structure of the class declaration to add.
   */
  addClass(structure: OptionalKind<ClassDeclarationStructure>): ClassDeclaration;
  /**
   * Adds class declarations as a child.
   * @param structures - Structures of the class declarations to add.
   */
  addClasses(structures: ReadonlyArray<OptionalKind<ClassDeclarationStructure>>): ClassDeclaration[];
  /**
   * Inserts an class declaration as a child.
   * @param index - Child index to insert at.
   * @param structure - Structure of the class declaration to insert.
   */
  insertClass(index: number, structure: OptionalKind<ClassDeclarationStructure>): ClassDeclaration;
  /**
   * Inserts class declarations as a child.
   * @param index - Child index to insert at.
   * @param structures - Structures of the class declarations to insert.
   */
  insertClasses(index: number, structures: ReadonlyArray<OptionalKind<ClassDeclarationStructure>>): ClassDeclaration[];
  /**
   * Gets the direct class declaration children.
   */
  getClasses(): ClassDeclaration[];
  /**
   * Gets a class.
   * @param name - Name of the class.
   */
  getClass(name: string): ClassDeclaration | undefined;
  /**
   * Gets a class.
   * @param findFunction - Function to use to find the class.
   */
  getClass(findFunction: (declaration: ClassDeclaration) => boolean): ClassDeclaration | undefined;
  /**
   * Gets a class or throws if it doesn't exist.
   * @param name - Name of the class.
   */
  getClassOrThrow(name: string): ClassDeclaration;
  /**
   * Gets a class or throws if it doesn't exist.
   * @param findFunction - Function to use to find the class.
   */
  getClassOrThrow(findFunction: (declaration: ClassDeclaration) => boolean): ClassDeclaration;
  /**
   * Adds an enum declaration as a child.
   * @param structure - Structure of the enum declaration to add.
   */
  addEnum(structure: OptionalKind<EnumDeclarationStructure>): EnumDeclaration;
  /**
   * Adds enum declarations as a child.
   * @param structures - Structures of the enum declarations to add.
   */
  addEnums(structures: ReadonlyArray<OptionalKind<EnumDeclarationStructure>>): EnumDeclaration[];
  /**
   * Inserts an enum declaration as a child.
   * @param index - Child index to insert at.
   * @param structure - Structure of the enum declaration to insert.
   */
  insertEnum(index: number, structure: OptionalKind<EnumDeclarationStructure>): EnumDeclaration;
  /**
   * Inserts enum declarations as a child.
   * @param index - Child index to insert at.
   * @param structures - Structures of the enum declarations to insert.
   */
  insertEnums(index: number, structures: ReadonlyArray<OptionalKind<EnumDeclarationStructure>>): EnumDeclaration[];
  /**
   * Gets the direct enum declaration children.
   */
  getEnums(): EnumDeclaration[];
  /**
   * Gets an enum.
   * @param name - Name of the enum.
   */
  getEnum(name: string): EnumDeclaration | undefined;
  /**
   * Gets an enum.
   * @param findFunction - Function to use to find the enum.
   */
  getEnum(findFunction: (declaration: EnumDeclaration) => boolean): EnumDeclaration | undefined;
  /**
   * Gets an enum or throws if it doesn't exist.
   * @param name - Name of the enum.
   */
  getEnumOrThrow(name: string): EnumDeclaration;
  /**
   * Gets an enum or throws if it doesn't exist.
   * @param findFunction - Function to use to find the enum.
   */
  getEnumOrThrow(findFunction: (declaration: EnumDeclaration) => boolean): EnumDeclaration;
  /**
   * Adds a function declaration as a child.
   * @param structure - Structure of the function declaration to add.
   */
  addFunction(structure: OptionalKind<FunctionDeclarationStructure>): FunctionDeclaration;
  /**
   * Adds function declarations as a child.
   * @param structures - Structures of the function declarations to add.
   */
  addFunctions(structures: ReadonlyArray<OptionalKind<FunctionDeclarationStructure>>): FunctionDeclaration[];
  /**
   * Inserts an function declaration as a child.
   * @param index - Child index to insert at.
   * @param structure - Structure of the function declaration to insert.
   */
  insertFunction(index: number, structure: OptionalKind<FunctionDeclarationStructure>): FunctionDeclaration;
  /**
   * Inserts function declarations as a child.
   * @param index - Child index to insert at.
   * @param structures - Structures of the function declarations to insert.
   */
  insertFunctions(index: number, structures: ReadonlyArray<OptionalKind<FunctionDeclarationStructure>>): FunctionDeclaration[];
  /**
   * Gets the direct function declaration children.
   */
  getFunctions(): FunctionDeclaration[];
  /**
   * Gets a function.
   * @param name - Name of the function.
   */
  getFunction(name: string): FunctionDeclaration | undefined;
  /**
   * Gets a function.
   * @param findFunction - Function to use to find the function.
   */
  getFunction(findFunction: (declaration: FunctionDeclaration) => boolean): FunctionDeclaration | undefined;
  /**
   * Gets a function or throws if it doesn't exist.
   * @param name - Name of the function.
   */
  getFunctionOrThrow(name: string): FunctionDeclaration;
  /**
   * Gets a function or throws if it doesn't exist.
   * @param findFunction - Function to use to find the function.
   */
  getFunctionOrThrow(findFunction: (declaration: FunctionDeclaration) => boolean): FunctionDeclaration;
  /**
   * Adds a interface declaration as a child.
   * @param structure - Structure of the interface declaration to add.
   */
  addInterface(structure: OptionalKind<InterfaceDeclarationStructure>): InterfaceDeclaration;
  /**
   * Adds interface declarations as a child.
   * @param structures - Structures of the interface declarations to add.
   */
  addInterfaces(structures: ReadonlyArray<OptionalKind<InterfaceDeclarationStructure>>): InterfaceDeclaration[];
  /**
   * Inserts an interface declaration as a child.
   * @param index - Child index to insert at.
   * @param structure - Structure of the interface declaration to insert.
   */
  insertInterface(index: number, structure: OptionalKind<InterfaceDeclarationStructure>): InterfaceDeclaration;
  /**
   * Inserts interface declarations as a child.
   * @param index - Child index to insert at.
   * @param structures - Structures of the interface declarations to insert.
   */
  insertInterfaces(index: number, structures: ReadonlyArray<OptionalKind<InterfaceDeclarationStructure>>): InterfaceDeclaration[];
  /**
   * Gets the direct interface declaration children.
   */
  getInterfaces(): InterfaceDeclaration[];
  /**
   * Gets an interface.
   * @param name - Name of the interface.
   */
  getInterface(name: string): InterfaceDeclaration | undefined;
  /**
   * Gets an interface.
   * @param findFunction - Function to use to find the interface.
   */
  getInterface(findFunction: (declaration: InterfaceDeclaration) => boolean): InterfaceDeclaration | undefined;
  /**
   * Gets an interface or throws if it doesn't exist.
   * @param name - Name of the interface.
   */
  getInterfaceOrThrow(name: string): InterfaceDeclaration;
  /**
   * Gets an interface or throws if it doesn't exist.
   * @param findFunction - Function to use to find the interface.
   */
  getInterfaceOrThrow(findFunction: (declaration: InterfaceDeclaration) => boolean): InterfaceDeclaration;
  /**
   * Adds a module declaration as a child.
   * @param structure - Structure of the namespace declaration to add.
   */
  addModule(structure: OptionalKind<ModuleDeclarationStructure>): ModuleDeclaration;
  /**
   * Adds module declarations as a child.
   * @param structures - Structures of the namespace declarations to add.
   */
  addModules(structures: ReadonlyArray<OptionalKind<ModuleDeclarationStructure>>): ModuleDeclaration[];
  /**
   * Inserts a module declaration as a child.
   * @param index - Child index to insert at.
   * @param structure - Structure of the namespace declaration to insert.
   */
  insertModule(index: number, structure: OptionalKind<ModuleDeclarationStructure>): ModuleDeclaration;
  /**
   * Inserts module declarations as children.
   * @param index - Child index to insert at.
   * @param structures - Structures of the namespace declarations to insert.
   */
  insertModules(index: number, structures: ReadonlyArray<OptionalKind<ModuleDeclarationStructure>>): ModuleDeclaration[];
  /**
   * Gets the module declaration children.
   */
  getModules(): ModuleDeclaration[];
  /**
   * Gets a module declaration child by name.
   * @param name - Name of the namespace.
   */
  getModule(name: string): ModuleDeclaration | undefined;
  /**
   * Gets a module declaration child by condition.
   * @param findFunction - Function to use to find the namespace.
   */
  getModule(findFunction: (declaration: ModuleDeclaration) => boolean): ModuleDeclaration | undefined;
  /**
   * Gets a module declaration child by name or throws if it doesn't exist.
   * @param name - Name of the namespace.
   */
  getModuleOrThrow(name: string): ModuleDeclaration;
  /**
   * Gets a module declaration child by condition or throws if it doesn't exist.
   * @param findFunction - Function to use to find the namespace.
   */
  getModuleOrThrow(findFunction: (declaration: ModuleDeclaration) => boolean): ModuleDeclaration;
  /**
   * Adds a type alias declaration as a child.
   * @param structure - Structure of the type alias declaration to add.
   */
  addTypeAlias(structure: OptionalKind<TypeAliasDeclarationStructure>): TypeAliasDeclaration;
  /**
   * Adds type alias declarations as a child.
   * @param structures - Structures of the type alias declarations to add.
   */
  addTypeAliases(structures: ReadonlyArray<OptionalKind<TypeAliasDeclarationStructure>>): TypeAliasDeclaration[];
  /**
   * Inserts an type alias declaration as a child.
   * @param index - Child index to insert at.
   * @param structure - Structure of the type alias declaration to insert.
   */
  insertTypeAlias(index: number, structure: OptionalKind<TypeAliasDeclarationStructure>): TypeAliasDeclaration;
  /**
   * Inserts type alias declarations as a child.
   * @param index - Child index to insert at.
   * @param structures - Structures of the type alias declarations to insert.
   */
  insertTypeAliases(index: number, structures: ReadonlyArray<OptionalKind<TypeAliasDeclarationStructure>>): TypeAliasDeclaration[];
  /**
   * Gets the direct type alias declaration children.
   */
  getTypeAliases(): TypeAliasDeclaration[];
  /**
   * Gets a type alias.
   * @param name - Name of the type alias.
   */
  getTypeAlias(name: string): TypeAliasDeclaration | undefined;
  /**
   * Gets a type alias.
   * @param findFunction - Function to use to find the type alias.
   */
  getTypeAlias(findFunction: (declaration: TypeAliasDeclaration) => boolean): TypeAliasDeclaration | undefined;
  /**
   * Gets a type alias or throws if it doesn't exist.
   * @param name - Name of the type alias.
   */
  getTypeAliasOrThrow(name: string): TypeAliasDeclaration;
  /**
   * Gets a type alias or throws if it doesn't exist.
   * @param findFunction - Function to use to find the type alias.
   */
  getTypeAliasOrThrow(findFunction: (declaration: TypeAliasDeclaration) => boolean): TypeAliasDeclaration;
  /**
   * Adds a variable statement.
   * @param structure - Structure of the variable statement.
   */
  addVariableStatement(structure: OptionalKind<VariableStatementStructure>): VariableStatement;
  /**
   * Adds variable statements.
   * @param structures - Structures of the variable statements.
   */
  addVariableStatements(structures: ReadonlyArray<OptionalKind<VariableStatementStructure>>): VariableStatement[];
  /**
   * Inserts a variable statement.
   * @param structure - Structure of the variable statement.
   */
  insertVariableStatement(index: number, structure: OptionalKind<VariableStatementStructure>): VariableStatement;
  /**
   * Inserts variable statements.
   * @param structures - Structures of the variable statements.
   */
  insertVariableStatements(index: number, structures: ReadonlyArray<OptionalKind<VariableStatementStructure>>): VariableStatement[];
  /**
   * Gets the direct variable statement children.
   */
  getVariableStatements(): VariableStatement[];
  /**
   * Gets a variable statement.
   * @param name - Name of one of the variable statement's declarations.
   */
  getVariableStatement(name: string): VariableStatement | undefined;
  /**
   * Gets a variable statement.
   * @param findFunction - Function to use to find the variable statement.
   */
  getVariableStatement(findFunction: (declaration: VariableStatement) => boolean): VariableStatement | undefined;
  /** @internal */
  getVariableStatement(nameOrFindFunction: string | ((declaration: VariableStatement) => boolean)): VariableStatement | undefined;
  /**
   * Gets a variable statement or throws if it doesn't exist.
   * @param name - Name of one of the variable statement's declarations.
   */
  getVariableStatementOrThrow(name: string): VariableStatement;
  /**
   * Gets a variable statement or throws if it doesn't exist.
   * @param findFunction - Function to use to find the variable statement.
   */
  getVariableStatementOrThrow(findFunction: (declaration: VariableStatement) => boolean): VariableStatement;
  /** @internal */
  getVariableStatementOrThrow(nameOrFindFunction: string | ((declaration: VariableStatement) => boolean)): VariableStatement;
  /**
   * Gets all the variable declarations within the variable statement children.
   * @remarks This does not return the variable declarations within for statements or for of statements.
   */
  getVariableDeclarations(): VariableDeclaration[];
  /**
   * Gets a variable declaration.
   * @param name - Name of the variable declaration.
   */
  getVariableDeclaration(name: string): VariableDeclaration | undefined;
  /**
   * Gets a variable declaration.
   * @param findFunction - Function to use to find the variable declaration.
   */
  getVariableDeclaration(findFunction: (declaration: VariableDeclaration) => boolean): VariableDeclaration | undefined;
  /**
   * Gets a variable declaration or throws if it doesn't exist.
   * @param name - Name of the variable declaration.
   */
  getVariableDeclarationOrThrow(name: string): VariableDeclaration;
  /**
   * Gets a variable declaration or throws if it doesn't exist.
   * @param findFunction - Function to use to find the variable declaration.
   */
  getVariableDeclarationOrThrow(findFunction: (declaration: VariableDeclaration) => boolean): VariableDeclaration;
  /** @internal */
  _insertChildren<TNode extends Node>(opts: InsertChildrenOptions): TNode[];
  /** @internal */
  _standardWrite(
    writer: CodeBlockWriter,
    info: InsertIntoBracesOrSourceFileOptionsWriteInfo,
    writeStructures: () => void,
    opts?: StandardWriteOptions,
  ): void;
  /** @internal */
  _getCompilerStatementsWithComments(): ts.Statement[];
}

/** @internal */
export interface InsertChildrenOptions {
  expectedKind: SyntaxKind;
  index: number;
  structures: ReadonlyArray<Structure>;
  write: (writer: CodeBlockWriter, info: InsertIntoBracesOrSourceFileOptionsWriteInfo) => void;
}

/** @internal */
export interface StandardWriteOptions {
  previousNewLine?: (previousMember: Node) => boolean;
  nextNewLine?: (nextMember: Node) => boolean;
}

export function StatementedNode<T extends Constructor<StatementedNodeExtensionType>>(Base: T): Constructor<StatementedNode> & T {
  return class extends Base implements StatementedNode {
    /* General */
    getStatements() {
      const statements = getCompilerStatements(this);
      if (statements == null || statements.length === 0)
        return [];
      return statements.map(s => this._getNodeFromCompilerNode(s));
    }

    getStatementsWithComments() {
      return this._getCompilerStatementsWithComments().map(s => this._getNodeFromCompilerNode(s));
    }

    getStatement(findFunction: (statement: Statement) => boolean) {
      const statements = getCompilerStatements(this);
      if (statements == null)
        return undefined;
      for (let i = 0; i < statements.length; i++) {
        const statement = this._getNodeFromCompilerNode(statements[i]);
        if (findFunction(statement))
          return statement;
      }
      return undefined;
    }

    getStatementOrThrow(findFunction: (statement: Statement) => boolean, message?: string | (() => string)) {
      return errors.throwIfNullOrUndefined(this.getStatement(findFunction), message ?? "Expected to find a statement matching the provided condition.", this);
    }

    getStatementByKind<TKind extends SyntaxKind>(kind: TKind): KindToNodeMappingsWithCommentStatements[TKind] | undefined {
      const statements = kind === SyntaxKind.SingleLineCommentTrivia || kind === SyntaxKind.MultiLineCommentTrivia
        ? this._getCompilerStatementsWithComments()
        : getCompilerStatements(this);
      if (statements == null)
        return undefined;
      for (let i = 0; i < statements.length; i++) {
        if (statements[i].kind === kind)
          return this._getNodeFromCompilerNode(statements[i]) as KindToNodeMappingsWithCommentStatements[TKind];
      }
      return undefined;
    }

    getStatementByKindOrThrow<TKind extends SyntaxKind>(kind: TKind, message?: string | (() => string)) {
      return errors.throwIfNullOrUndefined(
        this.getStatementByKind(kind),
        message ?? `Expected to find a statement with syntax kind ${getSyntaxKindName(kind)}.`,
        this,
      );
    }

    addStatements(textOrWriterFunction: string | WriterFunction | ReadonlyArray<string | WriterFunction | StatementStructures>) {
      return this.insertStatements(getEndStatementIndex(this), textOrWriterFunction);
    }

    insertStatements(index: number, statements: string | WriterFunction | ReadonlyArray<string | WriterFunction | StatementStructures>) {
      if (isConciseArrowFunction(this))
        return insertStatementsIntoConciseArrowFunction(this, index, statements);

      addBodyIfNotExists(this);
      const writerFunction = (writer: CodeBlockWriter) => {
        const statementsPrinter = this._context.structurePrinterFactory.forStatement({ isAmbient: isNodeAmbientOrInAmbientContext(this) });
        statementsPrinter.printTexts(writer, statements);
      };

      return getChildSyntaxList.call(this).insertChildText(index, writerFunction) as Statement[];

      function getChildSyntaxList(this: Node) {
        const childSyntaxList = this.getChildSyntaxListOrThrow();

        // case and default clauses can optionally have blocks
        if (Node.isCaseClause(this) || Node.isDefaultClause(this)) {
          const block = childSyntaxList.getFirstChildIfKind(SyntaxKind.Block);
          if (block != null)
            return block.getChildSyntaxListOrThrow();
        }

        return childSyntaxList;
      }
    }

    removeStatement(index: number) {
      index = verifyAndGetIndex(index, this._getCompilerStatementsWithComments().length - 1);
      return this.removeStatements([index, index]);
    }

    removeStatements(indexRange: [number, number]) {
      const compilerStatements = this._getCompilerStatementsWithComments();
      errors.throwIfRangeOutOfRange(indexRange, [0, compilerStatements.length], "indexRange");

      const endIndex = Math.min(indexRange[1], compilerStatements.length - 1);
      const statementsToRemove: Statement[] = [];
      for (let i = indexRange[0]; i <= endIndex; i++)
        statementsToRemove.push(this._getNodeFromCompilerNode(compilerStatements[i]));

      removeStatementedNodeChildren(statementsToRemove);

      return this;
    }

    /* Classes */

    addClass(structure: OptionalKind<ClassDeclarationStructure>) {
      return this.addClasses([structure])[0];
    }

    addClasses(structures: ReadonlyArray<OptionalKind<ClassDeclarationStructure>>) {
      return this.insertClasses(getEndStatementIndex(this), structures);
    }

    insertClass(index: number, structure: OptionalKind<ClassDeclarationStructure>) {
      return this.insertClasses(index, [structure])[0];
    }

    insertClasses(index: number, structures: ReadonlyArray<OptionalKind<ClassDeclarationStructure>>): ClassDeclaration[] {
      return this._insertChildren<ClassDeclaration>({
        expectedKind: SyntaxKind.ClassDeclaration,
        index,
        structures,
        write: (writer, info) => {
          this._standardWrite(writer, info, () => {
            this._context.structurePrinterFactory.forClassDeclaration({ isAmbient: isNodeAmbientOrInAmbientContext(this) })
              .printTexts(writer, structures);
          });
        },
      });
    }

    getClasses(): ClassDeclaration[] {
      return getStatementsByKind<ClassDeclaration>(this, SyntaxKind.ClassDeclaration);
    }

    getClass(name: string): ClassDeclaration | undefined;
    getClass(findFunction: (declaration: ClassDeclaration) => boolean): ClassDeclaration | undefined;
    getClass(nameOrFindFunction: string | ((declaration: ClassDeclaration) => boolean)): ClassDeclaration | undefined;
    getClass(nameOrFindFunction: string | ((declaration: ClassDeclaration) => boolean)): ClassDeclaration | undefined {
      return findNamedStatementByKind<ts.ClassDeclaration, ClassDeclaration>(this, SyntaxKind.ClassDeclaration, nameOrFindFunction);
    }

    getClassOrThrow(name: string): ClassDeclaration;
    getClassOrThrow(findFunction: (declaration: ClassDeclaration) => boolean): ClassDeclaration;
    getClassOrThrow(nameOrFindFunction: string | ((declaration: ClassDeclaration) => boolean)): ClassDeclaration {
      return errors.throwIfNullOrUndefined(
        this.getClass(nameOrFindFunction),
        () => getNotFoundErrorMessageForNameOrFindFunction("class", nameOrFindFunction),
      );
    }

    /* Enums */

    addEnum(structure: OptionalKind<EnumDeclarationStructure>) {
      return this.addEnums([structure])[0];
    }

    addEnums(structures: ReadonlyArray<OptionalKind<EnumDeclarationStructure>>) {
      return this.insertEnums(getEndStatementIndex(this), structures);
    }

    insertEnum(index: number, structure: OptionalKind<EnumDeclarationStructure>) {
      return this.insertEnums(index, [structure])[0];
    }

    insertEnums(index: number, structures: ReadonlyArray<OptionalKind<EnumDeclarationStructure>>): EnumDeclaration[] {
      return this._insertChildren<EnumDeclaration>({
        expectedKind: SyntaxKind.EnumDeclaration,
        index,
        structures,
        write: (writer, info) => {
          this._standardWrite(writer, info, () => {
            this._context.structurePrinterFactory.forEnumDeclaration().printTexts(writer, structures);
          });
        },
      });
    }

    getEnums(): EnumDeclaration[] {
      return getStatementsByKind<EnumDeclaration>(this, SyntaxKind.EnumDeclaration);
    }

    getEnum(name: string): EnumDeclaration | undefined;
    getEnum(findFunction: (declaration: EnumDeclaration) => boolean): EnumDeclaration | undefined;
    getEnum(nameOrFindFunction: string | ((declaration: EnumDeclaration) => boolean)): EnumDeclaration | undefined;
    getEnum(nameOrFindFunction: string | ((declaration: EnumDeclaration) => boolean)): EnumDeclaration | undefined {
      return findNamedStatementByKind<ts.EnumDeclaration, EnumDeclaration>(this, SyntaxKind.EnumDeclaration, nameOrFindFunction);
    }

    getEnumOrThrow(name: string): EnumDeclaration;
    getEnumOrThrow(findFunction: (declaration: EnumDeclaration) => boolean): EnumDeclaration;
    getEnumOrThrow(nameOrFindFunction: string | ((declaration: EnumDeclaration) => boolean)): EnumDeclaration {
      return errors.throwIfNullOrUndefined(
        this.getEnum(nameOrFindFunction),
        () => getNotFoundErrorMessageForNameOrFindFunction("enum", nameOrFindFunction),
      );
    }

    /* Functions */

    addFunction(structure: OptionalKind<FunctionDeclarationStructure>) {
      return this.addFunctions([structure])[0];
    }

    addFunctions(structures: ReadonlyArray<OptionalKind<FunctionDeclarationStructure>>) {
      return this.insertFunctions(getEndStatementIndex(this), structures);
    }

    insertFunction(index: number, structure: OptionalKind<FunctionDeclarationStructure>) {
      return this.insertFunctions(index, [structure])[0];
    }

    insertFunctions(index: number, structures: ReadonlyArray<OptionalKind<FunctionDeclarationStructure>>): FunctionDeclaration[] {
      return this._insertChildren<FunctionDeclaration>({
        expectedKind: SyntaxKind.FunctionDeclaration,
        index,
        structures,
        write: (writer, info) => {
          this._standardWrite(writer, info, () => {
            this._context.structurePrinterFactory.forFunctionDeclaration({
              isAmbient: isNodeAmbientOrInAmbientContext(this),
            }).printTexts(writer, structures);
          }, {
            previousNewLine: previousMember =>
              structures[0].hasDeclareKeyword === true
              && Node.isFunctionDeclaration(previousMember)
              && previousMember.getBody() == null,
            nextNewLine: nextMember =>
              structures[structures.length - 1].hasDeclareKeyword === true
              && Node.isFunctionDeclaration(nextMember)
              && nextMember.getBody() == null,
          });
        },
      });
    }

    getFunctions(): FunctionDeclaration[] {
      const statements = getCompilerStatements(this);
      if (statements == null || statements.length === 0)
        return [];

      const result: FunctionDeclaration[] = [];
      let isContainerAmbient: boolean | undefined;
      for (let i = 0; i < statements.length; i++) {
        const statement = statements[i];
        if (statement.kind !== SyntaxKind.FunctionDeclaration)
          continue;
        const fn = statement as ts.FunctionDeclaration;
        if (
          fn.body != null || (ts.getCombinedModifierFlags(fn) & ts.ModifierFlags.Ambient) !== 0
          || (isContainerAmbient ??= isNodeAmbientOrInAmbientContext(this))
        ) {
          result.push(this._getNodeFromCompilerNode(fn));
        }
      }
      return result;
    }

    getFunction(name: string): FunctionDeclaration | undefined;
    getFunction(findFunction: (declaration: FunctionDeclaration) => boolean): FunctionDeclaration | undefined;
    getFunction(nameOrFindFunction: string | ((declaration: FunctionDeclaration) => boolean)): FunctionDeclaration | undefined;
    getFunction(nameOrFindFunction: string | ((declaration: FunctionDeclaration) => boolean)): FunctionDeclaration | undefined {
      const statements = getCompilerStatements(this);
      if (statements == null || statements.length === 0)
        return undefined;

      const isString = typeof nameOrFindFunction === "string";
      const sourceFile = this._sourceFile.compilerNode;
      let isContainerAmbient: boolean | undefined;

      for (let i = 0; i < statements.length; i++) {
        const statement = statements[i];
        if (statement.kind !== SyntaxKind.FunctionDeclaration)
          continue;
        const fn = statement as ts.FunctionDeclaration;
        if (
          fn.body == null && (ts.getCombinedModifierFlags(fn) & ts.ModifierFlags.Ambient) === 0
          && !(isContainerAmbient ??= isNodeAmbientOrInAmbientContext(this))
        ) {
          continue;
        }
        if (isString) {
          if (fn.name != null && compilerNodeTextEquals(fn.name, nameOrFindFunction, sourceFile))
            return this._getNodeFromCompilerNode(fn);
        } else {
          const node = this._getNodeFromCompilerNode(fn);
          if (nameOrFindFunction(node))
            return node;
        }
      }
      return undefined;
    }

    getFunctionOrThrow(name: string): FunctionDeclaration;
    getFunctionOrThrow(findFunction: (declaration: FunctionDeclaration) => boolean): FunctionDeclaration;
    getFunctionOrThrow(nameOrFindFunction: string | ((declaration: FunctionDeclaration) => boolean)): FunctionDeclaration {
      return errors.throwIfNullOrUndefined(
        this.getFunction(nameOrFindFunction),
        () => getNotFoundErrorMessageForNameOrFindFunction("function", nameOrFindFunction),
      );
    }

    /* Interfaces */

    addInterface(structure: OptionalKind<InterfaceDeclarationStructure>) {
      return this.addInterfaces([structure])[0];
    }

    addInterfaces(structures: ReadonlyArray<OptionalKind<InterfaceDeclarationStructure>>) {
      return this.insertInterfaces(getEndStatementIndex(this), structures);
    }

    insertInterface(index: number, structure: OptionalKind<InterfaceDeclarationStructure>) {
      return this.insertInterfaces(index, [structure])[0];
    }

    insertInterfaces(index: number, structures: ReadonlyArray<OptionalKind<InterfaceDeclarationStructure>>): InterfaceDeclaration[] {
      return this._insertChildren<InterfaceDeclaration>({
        expectedKind: SyntaxKind.InterfaceDeclaration,
        index,
        structures,
        write: (writer, info) => {
          this._standardWrite(writer, info, () => {
            this._context.structurePrinterFactory.forInterfaceDeclaration().printTexts(writer, structures);
          });
        },
      });
    }

    getInterfaces(): InterfaceDeclaration[] {
      return getStatementsByKind<InterfaceDeclaration>(this, SyntaxKind.InterfaceDeclaration);
    }

    getInterface(name: string): InterfaceDeclaration | undefined;
    getInterface(findFunction: (declaration: InterfaceDeclaration) => boolean): InterfaceDeclaration | undefined;
    getInterface(nameOrFindFunction: string | ((declaration: InterfaceDeclaration) => boolean)): InterfaceDeclaration | undefined;
    getInterface(nameOrFindFunction: string | ((declaration: InterfaceDeclaration) => boolean)): InterfaceDeclaration | undefined {
      return findNamedStatementByKind<ts.InterfaceDeclaration, InterfaceDeclaration>(this, SyntaxKind.InterfaceDeclaration, nameOrFindFunction);
    }

    getInterfaceOrThrow(name: string): InterfaceDeclaration;
    getInterfaceOrThrow(findFunction: (declaration: InterfaceDeclaration) => boolean): InterfaceDeclaration;
    getInterfaceOrThrow(nameOrFindFunction: string | ((declaration: InterfaceDeclaration) => boolean)): InterfaceDeclaration {
      return errors.throwIfNullOrUndefined(
        this.getInterface(nameOrFindFunction),
        () => getNotFoundErrorMessageForNameOrFindFunction("interface", nameOrFindFunction),
      );
    }

    /* Namespaces */

    addModule(structure: OptionalKind<ModuleDeclarationStructure>) {
      return this.addModules([structure])[0];
    }

    addModules(structures: ReadonlyArray<OptionalKind<ModuleDeclarationStructure>>) {
      return this.insertModules(getEndStatementIndex(this), structures);
    }

    insertModule(index: number, structure: OptionalKind<ModuleDeclarationStructure>) {
      return this.insertModules(index, [structure])[0];
    }

    insertModules(index: number, structures: ReadonlyArray<OptionalKind<ModuleDeclarationStructure>>): ModuleDeclaration[] {
      return this._insertChildren<ModuleDeclaration>({
        expectedKind: SyntaxKind.ModuleDeclaration,
        index,
        structures,
        write: (writer, info) => {
          this._standardWrite(writer, info, () => {
            this._context.structurePrinterFactory.forModuleDeclaration({ isAmbient: isNodeAmbientOrInAmbientContext(this) })
              .printTexts(writer, structures);
          });
        },
      });
    }

    getModules(): ModuleDeclaration[] {
      return getStatementsByKind<ModuleDeclaration>(this, SyntaxKind.ModuleDeclaration);
    }

    getModule(name: string): ModuleDeclaration | undefined;
    getModule(findFunction: (declaration: ModuleDeclaration) => boolean): ModuleDeclaration | undefined;
    getModule(nameOrFindFunction: string | ((declaration: ModuleDeclaration) => boolean)): ModuleDeclaration | undefined;
    getModule(nameOrFindFunction: string | ((declaration: ModuleDeclaration) => boolean)): ModuleDeclaration | undefined {
      const statements = getCompilerStatements(this);
      if (statements == null || statements.length === 0)
        return undefined;

      const isString = typeof nameOrFindFunction === "string";
      const sourceFile = this._sourceFile.compilerNode;
      for (let i = 0; i < statements.length; i++) {
        const statement = statements[i];
        if (statement.kind !== SyntaxKind.ModuleDeclaration)
          continue;
        if (isString) {
          if (moduleDeclarationNameMatches(statement as ts.ModuleDeclaration, nameOrFindFunction, sourceFile))
            return this._getNodeFromCompilerNode(statement as ts.ModuleDeclaration);
        } else {
          const node = this._getNodeFromCompilerNode(statement as ts.ModuleDeclaration);
          if (nameOrFindFunction(node))
            return node;
        }
      }
      return undefined;
    }

    getModuleOrThrow(name: string): ModuleDeclaration;
    getModuleOrThrow(findFunction: (declaration: ModuleDeclaration) => boolean): ModuleDeclaration;
    getModuleOrThrow(nameOrFindFunction: string | ((declaration: ModuleDeclaration) => boolean)): ModuleDeclaration {
      return errors.throwIfNullOrUndefined(
        this.getModule(nameOrFindFunction),
        () => getNotFoundErrorMessageForNameOrFindFunction("module", nameOrFindFunction),
      );
    }

    /* Type aliases */

    addTypeAlias(structure: OptionalKind<TypeAliasDeclarationStructure>) {
      return this.addTypeAliases([structure])[0];
    }

    addTypeAliases(structures: ReadonlyArray<OptionalKind<TypeAliasDeclarationStructure>>) {
      return this.insertTypeAliases(getEndStatementIndex(this), structures);
    }

    insertTypeAlias(index: number, structure: OptionalKind<TypeAliasDeclarationStructure>) {
      return this.insertTypeAliases(index, [structure])[0];
    }

    insertTypeAliases(index: number, structures: ReadonlyArray<OptionalKind<TypeAliasDeclarationStructure>>): TypeAliasDeclaration[] {
      return this._insertChildren<TypeAliasDeclaration>({
        expectedKind: SyntaxKind.TypeAliasDeclaration,
        index,
        structures,
        write: (writer, info) => {
          this._standardWrite(writer, info, () => {
            this._context.structurePrinterFactory.forTypeAliasDeclaration().printTexts(writer, structures);
          }, {
            previousNewLine: previousMember => Node.isTypeAliasDeclaration(previousMember),
            nextNewLine: nextMember => Node.isTypeAliasDeclaration(nextMember),
          });
        },
      });
    }

    getTypeAliases(): TypeAliasDeclaration[] {
      return getStatementsByKind<TypeAliasDeclaration>(this, SyntaxKind.TypeAliasDeclaration);
    }

    getTypeAlias(name: string): TypeAliasDeclaration | undefined;
    getTypeAlias(findFunction: (declaration: TypeAliasDeclaration) => boolean): TypeAliasDeclaration | undefined;
    getTypeAlias(nameOrFindFunction: string | ((declaration: TypeAliasDeclaration) => boolean)): TypeAliasDeclaration | undefined;
    getTypeAlias(nameOrFindFunction: string | ((declaration: TypeAliasDeclaration) => boolean)): TypeAliasDeclaration | undefined {
      return findNamedStatementByKind<ts.TypeAliasDeclaration, TypeAliasDeclaration>(this, SyntaxKind.TypeAliasDeclaration, nameOrFindFunction);
    }

    getTypeAliasOrThrow(name: string): TypeAliasDeclaration;
    getTypeAliasOrThrow(findFunction: (declaration: TypeAliasDeclaration) => boolean): TypeAliasDeclaration;
    getTypeAliasOrThrow(nameOrFindFunction: string | ((declaration: TypeAliasDeclaration) => boolean)): TypeAliasDeclaration {
      return errors.throwIfNullOrUndefined(
        this.getTypeAlias(nameOrFindFunction),
        () => getNotFoundErrorMessageForNameOrFindFunction("type alias", nameOrFindFunction),
      );
    }

    /* Variable statements */

    getVariableStatements(): VariableStatement[] {
      return getStatementsByKind<VariableStatement>(this, SyntaxKind.VariableStatement);
    }

    getVariableStatement(nameOrFindFunction: string | ((statement: VariableStatement) => boolean)): VariableStatement | undefined {
      const statements = getCompilerStatements(this);
      if (statements == null || statements.length === 0)
        return undefined;

      if (typeof nameOrFindFunction === "string") {
        for (let i = 0; i < statements.length; i++) {
          const statement = statements[i];
          if (statement.kind !== SyntaxKind.VariableStatement)
            continue;
          const declarations = (statement as ts.VariableStatement).declarationList.declarations;
          for (let j = 0; j < declarations.length; j++) {
            if (bindingNameMatches(declarations[j].name, nameOrFindFunction))
              return this._getNodeFromCompilerNode(statement as ts.VariableStatement);
          }
        }
        return undefined;
      }

      for (let i = 0; i < statements.length; i++) {
        const statement = statements[i];
        if (statement.kind !== SyntaxKind.VariableStatement)
          continue;
        const node = this._getNodeFromCompilerNode(statement as ts.VariableStatement);
        if (nameOrFindFunction(node))
          return node;
      }
      return undefined;
    }

    getVariableStatementOrThrow(
      nameOrFindFunction: string | ((statement: VariableStatement) => boolean),
      message?: string | (() => string),
    ): VariableStatement {
      return errors.throwIfNullOrUndefined(
        this.getVariableStatement(nameOrFindFunction),
        message ?? "Expected to find a variable statement that matched the provided condition.",
        this,
      );
    }

    addVariableStatement(structure: OptionalKind<VariableStatementStructure>) {
      return this.addVariableStatements([structure])[0];
    }

    addVariableStatements(structures: ReadonlyArray<OptionalKind<VariableStatementStructure>>) {
      return this.insertVariableStatements(getEndStatementIndex(this), structures);
    }

    insertVariableStatement(index: number, structure: OptionalKind<VariableStatementStructure>) {
      return this.insertVariableStatements(index, [structure])[0];
    }

    insertVariableStatements(index: number, structures: ReadonlyArray<OptionalKind<VariableStatementStructure>>): VariableStatement[] {
      return this._insertChildren<VariableStatement>({
        expectedKind: SyntaxKind.VariableStatement,
        index,
        structures,
        write: (writer, info) => {
          this._standardWrite(writer, info, () => {
            this._context.structurePrinterFactory.forVariableStatement().printTexts(writer, structures);
          }, {
            previousNewLine: previousMember => Node.isVariableStatement(previousMember),
            nextNewLine: nextMember => Node.isVariableStatement(nextMember),
          });
        },
      });
    }

    /* Variable declarations */

    getVariableDeclarations(): VariableDeclaration[] {
      const statements = getCompilerStatements(this);
      if (statements == null || statements.length === 0)
        return [];

      const variables: VariableDeclaration[] = [];
      for (let i = 0; i < statements.length; i++) {
        const statement = statements[i];
        if (statement.kind !== SyntaxKind.VariableStatement)
          continue;
        const declarations = (statement as ts.VariableStatement).declarationList.declarations;
        for (let j = 0; j < declarations.length; j++)
          variables.push(this._getNodeFromCompilerNode(declarations[j]));
      }
      return variables;
    }

    getVariableDeclaration(name: string): VariableDeclaration | undefined;
    getVariableDeclaration(findFunction: (declaration: VariableDeclaration) => boolean): VariableDeclaration | undefined;
    getVariableDeclaration(nameOrFindFunction: string | ((declaration: VariableDeclaration) => boolean)): VariableDeclaration | undefined;
    getVariableDeclaration(nameOrFindFunction: string | ((declaration: VariableDeclaration) => boolean)): VariableDeclaration | undefined {
      const statements = getCompilerStatements(this);
      if (statements == null || statements.length === 0)
        return undefined;

      const isString = typeof nameOrFindFunction === "string";
      for (let i = 0; i < statements.length; i++) {
        const statement = statements[i];
        if (statement.kind !== SyntaxKind.VariableStatement)
          continue;
        const declarations = (statement as ts.VariableStatement).declarationList.declarations;
        for (let j = 0; j < declarations.length; j++) {
          const decl = declarations[j];
          if (isString) {
            if (bindingNameMatches(decl.name, nameOrFindFunction))
              return this._getNodeFromCompilerNode(decl);
          } else {
            const node = this._getNodeFromCompilerNode(decl);
            if (nameOrFindFunction(node))
              return node;
          }
        }
      }
      return undefined;
    }

    getVariableDeclarationOrThrow(name: string): VariableDeclaration;
    getVariableDeclarationOrThrow(findFunction: (declaration: VariableDeclaration) => boolean): VariableDeclaration;
    getVariableDeclarationOrThrow(nameOrFindFunction: string | ((declaration: VariableDeclaration) => boolean)): VariableDeclaration {
      return errors.throwIfNullOrUndefined(
        this.getVariableDeclaration(nameOrFindFunction),
        () => getNotFoundErrorMessageForNameOrFindFunction("variable declaration", nameOrFindFunction),
      );
    }

    getStructure() {
      const structure: Pick<StatementedNodeStructure, "statements"> = {};
      if (Node.isBodyable(this) && !this.hasBody())
        structure.statements = undefined;
      else {
        const statements = getCompilerStatements(this);
        const result: (string | StatementStructures)[] = [];
        if (statements != null && statements.length > 0) {
          const sourceFile = this._sourceFile.compilerNode;
          const functionOverloads = collectFunctionOverloads(statements, sourceFile);
          for (let i = 0; i < statements.length; i++) {
            const compilerStmt = statements[i];
            if (compilerStmt.kind === SyntaxKind.FunctionDeclaration) {
              const fnCompiler = compilerStmt as ts.FunctionDeclaration;
              if (fnCompiler.body == null) {
                const group = functionOverloads?.get(getFunctionOverloadKey(fnCompiler, sourceFile));
                if (group?.hasImpl)
                  continue;
                result.push(this._getNodeFromCompilerNode(fnCompiler)._getStructureWithOverloads(undefined));
                continue;
              }
              const fnNode = this._getNodeFromCompilerNode(fnCompiler);
              let overloads: FunctionDeclaration[];
              if (functionOverloads == null)
                overloads = [];
              else {
                const group = functionOverloads.get(getFunctionOverloadKey(fnCompiler, sourceFile));
                overloads = group != null && group.overloads.length > 0
                  ? group.overloads.map(o => this._getNodeFromCompilerNode(o))
                  : [];
              }
              result.push(fnNode._getStructureWithOverloads(overloads));
              continue;
            }
            const s = this._getNodeFromCompilerNode(compilerStmt);
            if (Node.hasStructure(s))
              result.push(s.getStructure() as any); // todo: resolve this
            else
              result.push(s.getText({ trimLeadingIndentation: true }));
          }
        }
        structure.statements = result;
      }

      return callBaseGetStructure<any>(Base.prototype, this, structure);
    }

    set(structure: Partial<StatementedNodeStructure>) {
      // todo: I don't think it's necessary to do this in two steps anymore and this could probably
      // be changed to set the body text in one go instead (for performance reasons)
      if (Node.isBodyable(this) && structure.statements == null && structure.hasOwnProperty(nameof(structure, "statements")))
        this.removeBody();
      else if (structure.statements != null) {
        const statementCount = this._getCompilerStatementsWithComments().length;
        if (statementCount > 0)
          this.removeStatements([0, statementCount - 1]);
      }

      callBaseSet(Base.prototype, this, structure);

      // add the text after if necessary
      if (structure.statements != null)
        this.addStatements(structure.statements);

      return this;
    }

    _getCompilerStatementsWithComments(): ts.Statement[] {
      const statementsContainer = this._getCompilerStatementsContainer();
      if (statementsContainer == null)
        return [] as any as ts.Statement[];
      else {
        // will always return an array of statements
        return ExtendedParser.getContainerArray(statementsContainer, this._sourceFile.compilerNode) as any as ts.Statement[];
      }
    }

    _getCompilerStatementsContainer(): StatementContainerNodes | undefined {
      const compilerNode = this.compilerNode;
      if (
        ts.isSourceFile(compilerNode)
        || ts.isCaseClause(compilerNode)
        || ts.isDefaultClause(compilerNode)
        || ts.isBlock(compilerNode)
        || ts.isModuleBlock(compilerNode)
      ) {
        return compilerNode;
      } else if (ts.isModuleDeclaration(compilerNode)) {
        // need to get the inner-most body for namespaces
        let body: ts.ModuleBody | ts.JSDocNamespaceDeclaration | undefined = compilerNode.body;
        while (body != null && body.kind === SyntaxKind.ModuleDeclaration)
          body = body.body;
        return body != null && ts.isModuleBlock(body) ? body : undefined;
      } else if (Node.isBodyable(this) || Node.isBodied(this)) {
        const body = (compilerNode as ts.FunctionLikeDeclaration | ts.ClassStaticBlockDeclaration).body;
        return body != null && ts.isBlock(body) ? body : undefined;
      } else {
        throw new errors.NotImplementedError(`Could not find the statements for node kind: ${this.getKindName()}, text: ${this.getText()}`);
      }
    }

    _insertChildren<TNode extends Node>(opts: InsertChildrenOptions) {
      if (opts.structures.length === 0)
        return [];
      if (isConciseArrowFunction(this))
        return insertChildrenIntoConciseArrowFunction<TNode>(this, opts);

      addBodyIfNotExists(this);

      return insertIntoBracesOrSourceFileWithGetChildren<TNode>({
        expectedKind: opts.expectedKind,
        getIndexedChildren: () => this.getStatementsWithComments(),
        index: opts.index,
        parent: this,
        structures: opts.structures,
        write: (writer, info) => opts.write(writer, info),
      });
    }

    _standardWrite(
      writer: CodeBlockWriter,
      info: InsertIntoBracesOrSourceFileOptionsWriteInfo,
      writeStructures: () => void,
      opts: StandardWriteOptions = {},
    ) {
      if (
        info.previousMember != null && (opts.previousNewLine == null || !opts.previousNewLine(info.previousMember))
        && !Node.isCommentNode(info.previousMember)
      ) {
        writer.blankLine();
      } else if (!info.isStartOfFile) {
        writer.newLineIfLastNot();
      }

      writeStructures();

      if (info.nextMember != null && (opts.nextNewLine == null || !opts.nextNewLine(info.nextMember)))
        writer.blankLine();
      else
        writer.newLineIfLastNot();
    }
  };
}

function getCompilerStatements(node: Node & { _getCompilerStatementsContainer(): StatementContainerNodes | undefined }) {
  return node._getCompilerStatementsContainer()?.statements as ts.NodeArray<ts.Statement> | undefined;
}

function getStatementsByKind<TNode extends Statement>(
  node: Node & { _getCompilerStatementsContainer(): StatementContainerNodes | undefined },
  kind: SyntaxKind,
): TNode[] {
  const statements = getCompilerStatements(node);
  if (statements == null || statements.length === 0)
    return [];
  const result: TNode[] = [];
  for (let i = 0; i < statements.length; i++) {
    if (statements[i].kind === kind)
      result.push(node._getNodeFromCompilerNode(statements[i]) as TNode);
  }
  return result;
}

function findNamedStatementByKind<TCompilerNode extends ts.Statement & { name?: ts.Identifier }, TNode extends Statement>(
  node: Node & { _getCompilerStatementsContainer(): StatementContainerNodes | undefined },
  kind: SyntaxKind,
  nameOrFindFunction: string | ((declaration: TNode) => boolean),
): TNode | undefined {
  const statements = getCompilerStatements(node);
  if (statements == null || statements.length === 0)
    return undefined;

  if (typeof nameOrFindFunction === "string") {
    const sourceFile = node._sourceFile.compilerNode;
    for (let i = 0; i < statements.length; i++) {
      const statement = statements[i];
      if (statement.kind !== kind)
        continue;
      const decl = statement as TCompilerNode;
      if (decl.name != null && compilerNodeTextEquals(decl.name, nameOrFindFunction, sourceFile))
        return node._getNodeFromCompilerNode(decl as ts.Statement) as TNode;
    }
    return undefined;
  }

  for (let i = 0; i < statements.length; i++) {
    const statement = statements[i];
    if (statement.kind !== kind)
      continue;
    const wrapped = node._getNodeFromCompilerNode(statement) as TNode;
    if (nameOrFindFunction(wrapped))
      return wrapped;
  }
  return undefined;
}

const DOT_CHAR_CODE = 46;

function moduleDeclarationNameMatches(decl: ts.ModuleDeclaration, targetName: string, sourceFile: ts.SourceFile): boolean {
  const firstName = decl.name;
  if (firstName.kind === SyntaxKind.StringLiteral || decl.body?.kind !== SyntaxKind.ModuleDeclaration)
    return compilerNodeTextEquals(firstName, targetName, sourceFile);

  const firstText = getCompilerNodeText(firstName, sourceFile);
  if (!targetName.startsWith(firstText))
    return false;
  let pos = firstText.length;
  let current: ts.ModuleBody | ts.JSDocNamespaceDeclaration | undefined = decl.body;
  while (current != null && current.kind === SyntaxKind.ModuleDeclaration) {
    if (pos >= targetName.length || targetName.charCodeAt(pos) !== DOT_CHAR_CODE)
      return false;
    pos++;
    const segText = getCompilerNodeText(current.name, sourceFile);
    if (!targetName.startsWith(segText, pos))
      return false;
    pos += segText.length;
    current = current.body;
  }
  return pos === targetName.length;
}

function addBodyIfNotExists(node: Node) {
  if (Node.isBodyable(node) && !node.hasBody())
    node.addBody();
}

function getEndStatementIndex(node: Node & { _getCompilerStatementsWithComments(): ts.Statement[] }) {
  if (isConciseArrowFunction(node))
    return 1;
  return node._getCompilerStatementsWithComments().length;
}

interface FunctionOverloadGroup {
  hasImpl: boolean;
  overloads: ts.FunctionDeclaration[];
}

function getFunctionOverloadKey(fn: ts.FunctionDeclaration, sourceFile: ts.SourceFile): string | undefined {
  return fn.name != null ? getCompilerNodeText(fn.name, sourceFile) : undefined;
}

function collectFunctionOverloads(
  statements: ts.NodeArray<ts.Statement>,
  sourceFile: ts.SourceFile,
): Map<string | undefined, FunctionOverloadGroup> | undefined {
  let hasBodylessFn = false;
  for (let i = 0; i < statements.length; i++) {
    const stmt = statements[i];
    if (stmt.kind === SyntaxKind.FunctionDeclaration && (stmt as ts.FunctionDeclaration).body == null) {
      hasBodylessFn = true;
      break;
    }
  }
  if (!hasBodylessFn)
    return undefined;

  const groups = new Map<string | undefined, FunctionOverloadGroup>();
  for (let i = 0; i < statements.length; i++) {
    const stmt = statements[i];
    if (stmt.kind !== SyntaxKind.FunctionDeclaration)
      continue;
    const fn = stmt as ts.FunctionDeclaration;
    const key = getFunctionOverloadKey(fn, sourceFile);
    let group = groups.get(key);
    if (group == null) {
      group = { hasImpl: false, overloads: [] };
      groups.set(key, group);
    }
    if (fn.body != null)
      group.hasImpl = true;
    else
      group.overloads.push(fn);
  }
  return groups;
}
