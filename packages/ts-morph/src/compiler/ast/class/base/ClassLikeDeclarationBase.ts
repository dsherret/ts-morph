import { ArrayUtils, errors, StringUtils, SyntaxKind, ts } from "@ts-morph/common";
import { CodeBlockWriter } from "../../../../codeBlockWriter";
import {
  InsertIntoBracesOrSourceFileOptionsWriteInfo,
  insertIntoBracesOrSourceFileWithGetChildren,
  insertIntoBracesOrSourceFileWithGetChildrenWithComments,
  insertIntoParentTextRange,
} from "../../../../manipulation";
import {
  ClassMemberStructures,
  ClassStaticBlockDeclarationStructure,
  ConstructorDeclarationStructure,
  GetAccessorDeclarationStructure,
  IndexSignatureDeclarationStructure,
  MethodDeclarationStructure,
  OptionalKind,
  PropertyDeclarationStructure,
  SetAccessorDeclarationStructure,
  Structure,
  Structures,
} from "../../../../structures";
import { Constructor } from "../../../../types";
import { WriterFunction } from "../../../../types";
import { getNotFoundErrorMessageForNameOrFindFunction, isNodeAmbientOrInAmbientContext } from "../../../../utils";
import { Type } from "../../../types";
import {
  DecoratableNode,
  HeritageClauseableNode,
  ImplementsClauseableNode,
  JSDocableNode,
  ModifierableNode,
  NameableNode,
  TextInsertableNode,
  TypeParameteredNode,
} from "../../base";
import { Node } from "../../common";
import { ParameterDeclaration } from "../../function";
import { getTextWithQueuedChildIndentation } from "../../general/helpers/writerHelpers";
import { IndexSignatureDeclaration } from "../../interface";
import { bindingNameMatches, compilerNodeTextEquals, hasCompilerModifier, isParameterPropertyCompilerNode } from "../../name/helpers/compilerNodeNameHelpers";
import { ExpressionWithTypeArguments } from "../../type";
import { ExtendedParser } from "../../utils";
import { ClassDeclaration } from "../ClassDeclaration";
import { ClassStaticBlockDeclaration } from "../ClassStaticBlockDeclaration";
import { CommentClassElement } from "../CommentClassElement";
import { ConstructorDeclaration } from "../ConstructorDeclaration";
import { GetAccessorDeclaration } from "../GetAccessorDeclaration";
import { MethodDeclaration } from "../MethodDeclaration";
import { PropertyDeclaration } from "../PropertyDeclaration";
import { SetAccessorDeclaration } from "../SetAccessorDeclaration";
import { AbstractableNode } from "./AbstractableNode";

export type ClassPropertyTypes = PropertyDeclaration | GetAccessorDeclaration | SetAccessorDeclaration;
export type ClassInstancePropertyTypes = ClassPropertyTypes | ParameterDeclaration;
export type ClassInstanceMemberTypes = MethodDeclaration | ClassInstancePropertyTypes;
export type ClassStaticPropertyTypes = PropertyDeclaration | GetAccessorDeclaration | SetAccessorDeclaration;
export type ClassStaticMemberTypes = MethodDeclaration | ClassStaticBlockDeclaration | ClassStaticPropertyTypes;
export type ClassMemberTypes =
  | MethodDeclaration
  | PropertyDeclaration
  | GetAccessorDeclaration
  | SetAccessorDeclaration
  | ConstructorDeclaration
  | ClassStaticBlockDeclaration
  | IndexSignatureDeclaration;

export type ClassLikeDeclarationBaseExtensionType = Node<ts.ClassLikeDeclarationBase>;

export interface ClassLikeDeclarationBase
  extends
    NameableNode,
    TextInsertableNode,
    ImplementsClauseableNode,
    HeritageClauseableNode,
    AbstractableNode,
    JSDocableNode,
    TypeParameteredNode,
    DecoratableNode,
    ModifierableNode,
    ClassLikeDeclarationBaseSpecific
{
}

export function ClassLikeDeclarationBase<T extends Constructor<ClassLikeDeclarationBaseExtensionType>>(Base: T): Constructor<ClassLikeDeclarationBase> & T {
  return ClassLikeDeclarationBaseSpecific(NameableNode(TextInsertableNode(ImplementsClauseableNode(HeritageClauseableNode(
    AbstractableNode(JSDocableNode(TypeParameteredNode(DecoratableNode(ModifierableNode(Base))))),
  )))));
}

export type ClassLikeDeclarationBaseSpecificExtensionType = Node<ts.ClassLikeDeclarationBase> & HeritageClauseableNode & ModifierableNode & NameableNode;

export interface ClassLikeDeclarationBaseSpecific {
  /**
   * Sets the extends expression.
   * @param text - Text to set as the extends expression.
   */
  setExtends(text: string | WriterFunction): this;
  /**
   * Removes the extends expression, if it exists.
   */
  removeExtends(): this;
  /**
   * Gets the extends expression or throws if it doesn't exist.
   */
  getExtendsOrThrow(message?: string | (() => string)): ExpressionWithTypeArguments;
  /**
   * Gets the extends expression or returns undefined if it doesn't exist.
   */
  getExtends(): ExpressionWithTypeArguments | undefined;
  /**
   * Inserts a class member.
   * @param member - Class member to insert.
   */
  addMember(member: string | WriterFunction | ClassMemberStructures): ClassMemberTypes | CommentClassElement;
  /**
   * Inserts class members.
   * @param members - Collection of class members to insert.
   */
  addMembers(members: string | WriterFunction | ReadonlyArray<string | WriterFunction | ClassMemberStructures>): (ClassMemberTypes | CommentClassElement)[];
  /**
   * Inserts a class member.
   * @param index - Child index to insert at.
   * @param member - Class member to insert.
   */
  insertMember(index: number, member: string | WriterFunction | ClassMemberStructures): ClassMemberTypes | CommentClassElement;
  /**
   * Inserts class members.
   * @param index - Child index to insert at.
   * @param members - Collection of class members to insert.
   */
  insertMembers(
    index: number,
    members: string | WriterFunction | ReadonlyArray<string | WriterFunction | ClassMemberStructures>,
  ): (ClassMemberTypes | CommentClassElement)[];
  /**
   * Adds a constructor.
   * @param structure - Structure of the constructor.
   */
  addConstructor(structure?: OptionalKind<ConstructorDeclarationStructure>): ConstructorDeclaration;
  /**
   * Adds constructors.
   * @param structures - Structures of the constructor.
   */
  addConstructors(structures: ReadonlyArray<OptionalKind<ConstructorDeclarationStructure>>): ConstructorDeclaration[];
  /**
   * Inserts a constructor.
   * @param index - Child index to insert at.
   * @param structure - Structure of the constructor.
   */
  insertConstructor(index: number, structure?: OptionalKind<ConstructorDeclarationStructure>): ConstructorDeclaration;
  /**
   * Inserts constructors.
   * @param index - Child index to insert at.
   * @param structures - Structures of the constructor.
   */
  insertConstructors(index: number, structures: ReadonlyArray<OptionalKind<ConstructorDeclarationStructure>>): ConstructorDeclaration[];
  /**
   * Gets the constructor declarations.
   */
  getConstructors(): ConstructorDeclaration[];
  /**
   * Adds a static block.
   * @param structure - Structure of the static block.
   */
  addStaticBlock(structure?: OptionalKind<ClassStaticBlockDeclarationStructure>): ClassStaticBlockDeclaration;
  /**
   * Adds static block.
   * @param structures - Structures of the static block.
   */
  addStaticBlocks(structures: ReadonlyArray<OptionalKind<ClassStaticBlockDeclarationStructure>>): ClassStaticBlockDeclaration[];
  /**
   * Inserts a static block.
   * @param index - Child index to insert at.
   * @param structure - Structure of the static block.
   */
  insertStaticBlock(index: number, structure?: OptionalKind<ClassStaticBlockDeclarationStructure>): ClassStaticBlockDeclaration;
  /**
   * Inserts static blocks.
   * @param index - Child index to insert at.
   * @param structures - Structures of the static blocks.
   */
  insertStaticBlocks(index: number, structures: ReadonlyArray<OptionalKind<ClassStaticBlockDeclarationStructure>>): ClassStaticBlockDeclaration[];
  /**
   * Gets the static blocks.
   */
  getStaticBlocks(): ClassStaticBlockDeclaration[];
  /**
   * Adds an index signature.
   * @param structure - Structure representing the index signature.
   */
  addIndexSignature(structure: OptionalKind<IndexSignatureDeclarationStructure>): IndexSignatureDeclaration;
  /**
   * Adds index signatures.
   * @param structures - Structures representing the index signatures.
   */
  addIndexSignatures(structures: ReadonlyArray<OptionalKind<IndexSignatureDeclarationStructure>>): IndexSignatureDeclaration[];
  /**
   * Inserts an index signature.
   * @param index - Child index to insert at.
   * @param structure - Structure representing the index signature.
   */
  insertIndexSignature(index: number, structure: OptionalKind<IndexSignatureDeclarationStructure>): IndexSignatureDeclaration;
  /**
   * Inserts index signatures.
   * @param index - Child index to insert at.
   * @param structures - Structures representing the index signatures.
   */
  insertIndexSignatures(index: number, structures: ReadonlyArray<OptionalKind<IndexSignatureDeclarationStructure>>): IndexSignatureDeclaration[];
  /**
   * Gets the first index signature by a find function.
   * @param findFunction - Function to find the index signature by.
   */
  getIndexSignature(findFunction: (member: IndexSignatureDeclaration) => boolean): IndexSignatureDeclaration | undefined;
  /**
   * Gets the first index signature by a find function or throws if not found.
   * @param findFunction - Function to find the index signature by.
   */
  getIndexSignatureOrThrow(findFunction: (member: IndexSignatureDeclaration) => boolean, message?: string | (() => string)): IndexSignatureDeclaration;
  /**
   * Gets the class index signatures.
   */
  getIndexSignatures(): IndexSignatureDeclaration[];
  /**
   * Add get accessor.
   * @param structure - Structure representing the get accessor.
   */
  addGetAccessor(structure: OptionalKind<GetAccessorDeclarationStructure>): GetAccessorDeclaration;
  /**
   * Add properties.
   * @param structures - Structures representing the properties.
   */
  addGetAccessors(structures: ReadonlyArray<OptionalKind<GetAccessorDeclarationStructure>>): GetAccessorDeclaration[];
  /**
   * Insert get accessor.
   * @param index - Child index to insert at.
   * @param structure - Structure representing the get accessor.
   */
  insertGetAccessor(index: number, structure: OptionalKind<GetAccessorDeclarationStructure>): GetAccessorDeclaration;
  /**
   * Insert properties.
   * @param index - Child index to insert at.
   * @param structures - Structures representing the properties.
   */
  insertGetAccessors(index: number, structures: ReadonlyArray<OptionalKind<GetAccessorDeclarationStructure>>): GetAccessorDeclaration[];
  /**
   * Add set accessor.
   * @param structure - Structure representing the set accessor.
   */
  addSetAccessor(structure: OptionalKind<SetAccessorDeclarationStructure>): SetAccessorDeclaration;
  /**
   * Add properties.
   * @param structures - Structures representing the properties.
   */
  addSetAccessors(structures: ReadonlyArray<OptionalKind<SetAccessorDeclarationStructure>>): SetAccessorDeclaration[];
  /**
   * Insert set accessor.
   * @param index - Child index to insert at.
   * @param structure - Structure representing the set accessor.
   */
  insertSetAccessor(index: number, structure: OptionalKind<SetAccessorDeclarationStructure>): SetAccessorDeclaration;
  /**
   * Insert properties.
   * @param index - Child index to insert at.
   * @param structures - Structures representing the properties.
   */
  insertSetAccessors(index: number, structures: ReadonlyArray<OptionalKind<SetAccessorDeclarationStructure>>): SetAccessorDeclaration[];
  /**
   * Add property.
   * @param structure - Structure representing the property.
   */
  addProperty(structure: OptionalKind<PropertyDeclarationStructure>): PropertyDeclaration;
  /**
   * Add properties.
   * @param structures - Structures representing the properties.
   */
  addProperties(structures: ReadonlyArray<OptionalKind<PropertyDeclarationStructure>>): PropertyDeclaration[];
  /**
   * Insert property.
   * @param index - Child index to insert at.
   * @param structure - Structure representing the property.
   */
  insertProperty(index: number, structure: OptionalKind<PropertyDeclarationStructure>): PropertyDeclaration;
  /**
   * Insert properties.
   * @param index - Child index to insert at.
   * @param structures - Structures representing the properties.
   */
  insertProperties(index: number, structures: ReadonlyArray<OptionalKind<PropertyDeclarationStructure>>): PropertyDeclaration[];
  /**
   * Add method.
   * @param structure - Structure representing the method.
   */
  addMethod(structure: OptionalKind<MethodDeclarationStructure>): MethodDeclaration;
  /**
   * Add methods.
   * @param structures - Structures representing the methods.
   */
  addMethods(structures: ReadonlyArray<OptionalKind<MethodDeclarationStructure>>): MethodDeclaration[];
  /**
   * Insert method.
   * @param index - Child index to insert at.
   * @param structure - Structure representing the method.
   */
  insertMethod(index: number, structure: OptionalKind<MethodDeclarationStructure>): MethodDeclaration;
  /**
   * Insert methods.
   * @param index - Child index to insert at.
   * @param structures - Structures representing the methods.
   */
  insertMethods(index: number, structures: ReadonlyArray<OptionalKind<MethodDeclarationStructure>>): MethodDeclaration[];
  /**
   * Gets the first instance property by name.
   * @param name - Name.
   */
  getInstanceProperty(name: string): ClassInstancePropertyTypes | undefined;
  /**
   * Gets the first instance property by a find function.
   * @param findFunction - Function to find an instance property by.
   */
  getInstanceProperty(findFunction: (prop: ClassInstancePropertyTypes) => boolean): ClassInstancePropertyTypes | undefined;
  /** @internal */
  getInstanceProperty(nameOrFindFunction: string | ((prop: ClassInstancePropertyTypes) => boolean)): ClassInstancePropertyTypes | undefined;
  /**
   * Gets the first instance property by name or throws if not found.
   * @param name - Name.
   */
  getInstancePropertyOrThrow(name: string): ClassInstancePropertyTypes;
  /**
   * Gets the first instance property by a find function or throws if not found.
   * @param findFunction - Function to find an instance property by.
   */
  getInstancePropertyOrThrow(findFunction: (prop: ClassInstancePropertyTypes) => boolean): ClassInstancePropertyTypes;
  /**
   * Gets the class instance property declarations.
   */
  getInstanceProperties(): ClassInstancePropertyTypes[];
  /**
   * Gets the first static property by name.
   * @param name - Name.
   */
  getStaticProperty(name: string): ClassStaticPropertyTypes | undefined;
  /**
   * Gets the first static property by a find function.
   * @param findFunction - Function to find a static property by.
   */
  getStaticProperty(findFunction: (prop: ClassStaticPropertyTypes) => boolean): ClassStaticPropertyTypes | undefined;
  /** @internal */
  getStaticProperty(nameOrFindFunction: string | ((prop: ClassStaticPropertyTypes) => boolean)): ClassStaticPropertyTypes | undefined;
  /**
   * Gets the first static property by name or throws if not found.
   * @param name - Name.
   */
  getStaticPropertyOrThrow(name: string): ClassStaticPropertyTypes;
  /**
   * Gets the first static property by a find function. or throws if not found.
   * @param findFunction - Function to find a static property by.
   */
  getStaticPropertyOrThrow(findFunction: (prop: ClassStaticPropertyTypes) => boolean): ClassStaticPropertyTypes;
  /**
   * Gets the class instance property declarations.
   */
  getStaticProperties(): ClassStaticPropertyTypes[];
  /**
   * Gets the first property declaration by name.
   * @param name - Name.
   */
  getProperty(name: string): PropertyDeclaration | undefined;
  /**
   * Gets the first property declaration by a find function.
   * @param findFunction - Function to find a property declaration by.
   */
  getProperty(findFunction: (property: PropertyDeclaration) => boolean): PropertyDeclaration | undefined;
  /** @internal */
  getProperty(nameOrFindFunction: string | ((property: PropertyDeclaration) => boolean)): PropertyDeclaration | undefined;
  /**
   * Gets the first property declaration by name or throws if it doesn't exist.
   * @param name - Name.
   */
  getPropertyOrThrow(name: string): PropertyDeclaration;
  /**
   * Gets the first property declaration by a find function or throws if it doesn't exist.
   * @param findFunction - Function to find a property declaration by.
   */
  getPropertyOrThrow(findFunction: (property: PropertyDeclaration) => boolean): PropertyDeclaration;
  /**
   * Gets the class property declarations regardless of whether it's an instance of static property.
   */
  getProperties(): PropertyDeclaration[];
  /**
   * Gets the first get accessor declaration by name.
   * @param name - Name.
   */
  getGetAccessor(name: string): GetAccessorDeclaration | undefined;
  /**
   * Gets the first get accessor declaration by a find function.
   * @param findFunction - Function to find a get accessor declaration by.
   */
  getGetAccessor(findFunction: (getAccessor: GetAccessorDeclaration) => boolean): GetAccessorDeclaration | undefined;
  /** @internal */
  getGetAccessor(nameOrFindFunction: string | ((getAccessor: GetAccessorDeclaration) => boolean)): GetAccessorDeclaration | undefined;
  /**
   * Gets the first get accessor declaration by name or throws if it doesn't exist.
   * @param name - Name.
   */
  getGetAccessorOrThrow(name: string): GetAccessorDeclaration;
  /**
   * Gets the first get accessor declaration by a find function or throws if it doesn't exist.
   * @param findFunction - Function to find a get accessor declaration by.
   */
  getGetAccessorOrThrow(findFunction: (getAccessor: GetAccessorDeclaration) => boolean): GetAccessorDeclaration;
  /**
   * Gets the class get accessor declarations regardless of whether it's an instance of static getAccessor.
   */
  getGetAccessors(): GetAccessorDeclaration[];
  /**
   * Sets the first set accessor declaration by name.
   * @param name - Name.
   */
  getSetAccessor(name: string): SetAccessorDeclaration | undefined;
  /**
   * Sets the first set accessor declaration by a find function.
   * @param findFunction - Function to find a set accessor declaration by.
   */
  getSetAccessor(findFunction: (setAccessor: SetAccessorDeclaration) => boolean): SetAccessorDeclaration | undefined;
  /** @internal */
  getSetAccessor(nameOrFindFunction: string | ((setAccessor: SetAccessorDeclaration) => boolean)): SetAccessorDeclaration | undefined;
  /**
   * Sets the first set accessor declaration by name or throws if it doesn't exist.
   * @param name - Name.
   */
  getSetAccessorOrThrow(name: string): SetAccessorDeclaration;
  /**
   * Sets the first set accessor declaration by a find function or throws if it doesn't exist.
   * @param findFunction - Function to find a set accessor declaration by.
   */
  getSetAccessorOrThrow(findFunction: (setAccessor: SetAccessorDeclaration) => boolean): SetAccessorDeclaration;
  /**
   * Sets the class set accessor declarations regardless of whether it's an instance of static setAccessor.
   */
  getSetAccessors(): SetAccessorDeclaration[];
  /**
   * Gets the first method declaration by name.
   * @param name - Name.
   */
  getMethod(name: string): MethodDeclaration | undefined;
  /**
   * Gets the first method declaration by a find function.
   * @param findFunction - Function to find a method declaration by.
   */
  getMethod(findFunction: (method: MethodDeclaration) => boolean): MethodDeclaration | undefined;
  /** @internal */
  getMethod(nameOrFindFunction: string | ((method: MethodDeclaration) => boolean)): MethodDeclaration | undefined;
  /**
   * Gets the first method declaration by name or throws if it doesn't exist.
   * @param name - Name.
   */
  getMethodOrThrow(name: string): MethodDeclaration;
  /**
   * Gets the first method declaration by a find function or throws if it doesn't exist.
   * @param findFunction - Function to find a method declaration by.
   */
  getMethodOrThrow(findFunction: (method: MethodDeclaration) => boolean): MethodDeclaration;
  /**
   * Gets the class method declarations regardless of whether it's an instance of static method.
   */
  getMethods(): MethodDeclaration[];
  /**
   * Gets the first instance method by name.
   * @param name - Name.
   */
  getInstanceMethod(name: string): MethodDeclaration | undefined;
  /**
   * Gets the first instance method by a find function.
   * @param findFunction - Function to find an instance method by.
   */
  getInstanceMethod(findFunction: (method: MethodDeclaration) => boolean): MethodDeclaration | undefined;
  /** @internal */
  getInstanceMethod(nameOrFindFunction: string | ((method: MethodDeclaration) => boolean)): MethodDeclaration | undefined;
  /**
   * Gets the first instance method by name or throws if not found.
   * @param name - Name.
   */
  getInstanceMethodOrThrow(name: string): MethodDeclaration;
  /**
   * Gets the first instance method by a find function. or throws if not found.
   * @param findFunction - Function to find an instance method by.
   */
  getInstanceMethodOrThrow(findFunction: (method: MethodDeclaration) => boolean): MethodDeclaration;
  /**
   * Gets the class instance method declarations.
   */
  getInstanceMethods(): MethodDeclaration[];
  /**
   * Gets the first static method by name.
   * @param name - Name.
   */
  getStaticMethod(name: string): MethodDeclaration | undefined;
  /**
   * Gets the first static method by a find function.
   * @param findFunction - Function to find a static method by.
   */
  getStaticMethod(findFunction: (method: MethodDeclaration) => boolean): MethodDeclaration | undefined;
  /** @internal */
  getStaticMethod(nameOrFindFunction: string | ((method: MethodDeclaration) => boolean)): MethodDeclaration | undefined;
  /**
   * Gets the first static method by name or throws if not found.
   * @param name - Name.
   */
  getStaticMethodOrThrow(name: string): MethodDeclaration;
  /**
   * Gets the first static method by a find function. or throws if not found.
   * @param findFunction - Function to find a static method by.
   */
  getStaticMethodOrThrow(findFunction: (method: MethodDeclaration) => boolean): MethodDeclaration;
  /**
   * Gets the class instance method declarations.
   */
  getStaticMethods(): MethodDeclaration[];
  /**
   * Gets the first instance member by name.
   * @param name - Name.
   */
  getInstanceMember(name: string): ClassInstanceMemberTypes | undefined;
  /**
   * Gets the first instance member by a find function.
   * @param findFunction - Function to find the instance member by.
   */
  getInstanceMember(findFunction: (member: ClassInstanceMemberTypes) => boolean): ClassInstanceMemberTypes | undefined;
  /** @internal */
  getInstanceMember(nameOrFindFunction: string | ((member: ClassInstanceMemberTypes) => boolean)): ClassInstanceMemberTypes | undefined;
  /**
   * Gets the first instance member by name or throws if not found.
   * @param name - Name.
   */
  getInstanceMemberOrThrow(name: string): ClassInstanceMemberTypes;
  /**
   * Gets the first instance member by a find function. or throws if not found.
   * @param findFunction - Function to find the instance member by.
   */
  getInstanceMemberOrThrow(findFunction: (member: ClassInstanceMemberTypes) => boolean): ClassInstanceMemberTypes;
  /**
   * Gets the instance members.
   */
  getInstanceMembers(): ClassInstanceMemberTypes[];
  /**
   * Gets the first static member by name.
   * @param name - Name.
   */
  getStaticMember(name: string): ClassStaticMemberTypes | undefined;
  /**
   * Gets the first static member by a find function.
   * @param findFunction - Function to find an static method by.
   */
  getStaticMember(findFunction: (member: ClassStaticMemberTypes) => boolean): ClassStaticMemberTypes | undefined;
  /** @internal */
  getStaticMember(nameOrFindFunction: string | ((member: ClassStaticMemberTypes) => boolean)): ClassStaticMemberTypes | undefined;
  /**
   * Gets the first static member by name or throws if not found.
   * @param name - Name.
   */
  getStaticMemberOrThrow(name: string): ClassStaticMemberTypes;
  /**
   * Gets the first static member by a find function. or throws if not found.
   * @param findFunction - Function to find an static method by.
   */
  getStaticMemberOrThrow(findFunction: (member: ClassStaticMemberTypes) => boolean): ClassStaticMemberTypes;
  /**
   * Gets the static members.
   */
  getStaticMembers(): ClassStaticMemberTypes[];
  /**
   * Gets the class members regardless of whether an instance of static member with parameter properties.
   * @internal
   */
  getMembersWithParameterProperties(): (ClassMemberTypes | ParameterDeclaration)[];
  /**
   * Gets the class' members regardless of whether it's an instance of static member.
   */
  getMembers(): ClassMemberTypes[];
  /**
   * Gets the class' members with comment class elements.
   */
  getMembersWithComments(): (ClassMemberTypes | CommentClassElement)[];
  /**
   * Gets the first member by name.
   * @param name - Name.
   */
  getMember(name: string): ClassMemberTypes | undefined;
  /**
   * Gets the first member by a find function.
   * @param findFunction - Function to find an method by.
   */
  getMember(findFunction: (member: ClassMemberTypes) => boolean): ClassMemberTypes | undefined;
  /** @internal */
  getMember(nameOrFindFunction: string | ((member: ClassMemberTypes) => boolean)): ClassMemberTypes | undefined;
  /**
   * Gets the first member by name or throws if not found.
   * @param name - Name.
   */
  getMemberOrThrow(name: string): ClassMemberTypes;
  /**
   * Gets the first member by a find function. or throws if not found.
   * @param findFunction - Function to find an method by.
   */
  getMemberOrThrow(findFunction: (member: ClassMemberTypes) => boolean): ClassMemberTypes;
  /**
   * Gets the base types.
   *
   * This is useful to use if the base could possibly be a mixin.
   */
  getBaseTypes(): Type[];
  /**
   * Gets the base class or throws.
   *
   * Note: Use getBaseTypes if you need to get the mixins.
   */
  getBaseClassOrThrow(message?: string | (() => string)): ClassDeclaration;
  /**
   * Gets the base class.
   *
   * Note: Use getBaseTypes if you need to get the mixins.
   */
  getBaseClass(): ClassDeclaration | undefined;
  /**
   * Gets all the derived classes.
   */
  getDerivedClasses(): ClassDeclaration[];
}

export function ClassLikeDeclarationBaseSpecific<T extends Constructor<ClassLikeDeclarationBaseSpecificExtensionType>>(
  Base: T,
): Constructor<ClassLikeDeclarationBaseSpecific> & T {
  return class extends Base implements ClassLikeDeclarationBaseSpecific {
    setExtends(text: string | WriterFunction) {
      text = getTextWithQueuedChildIndentation(this, text);

      if (StringUtils.isNullOrWhitespace(text))
        return this.removeExtends();

      const extendsClause = this.getHeritageClauseByKind(SyntaxKind.ExtendsKeyword);

      if (extendsClause != null) {
        const childSyntaxList = extendsClause.getFirstChildByKindOrThrow(SyntaxKind.SyntaxList);
        const childSyntaxListStart = childSyntaxList.getStart();
        insertIntoParentTextRange({
          parent: extendsClause,
          newText: text,
          insertPos: childSyntaxListStart,
          replacing: {
            textLength: childSyntaxList.getEnd() - childSyntaxListStart,
          },
        });
      } else {
        const implementsClause = this.getHeritageClauseByKind(SyntaxKind.ImplementsKeyword);
        let insertPos: number;
        if (implementsClause != null)
          insertPos = implementsClause.getStart();
        else
          insertPos = this.getFirstChildByKindOrThrow(SyntaxKind.OpenBraceToken).getStart();

        const isLastSpace = /\s/.test(this.getSourceFile().getFullText()[insertPos - 1]);
        let newText = `extends ${text} `;
        if (!isLastSpace)
          newText = " " + newText;

        insertIntoParentTextRange({
          parent: implementsClause == null ? this : implementsClause.getParentSyntaxListOrThrow(),
          insertPos,
          newText,
        });
      }

      return this;
    }

    removeExtends() {
      const extendsClause = this.getHeritageClauseByKind(SyntaxKind.ExtendsKeyword);
      if (extendsClause == null)
        return this;
      extendsClause.removeExpression(0);
      return this;
    }

    getExtendsOrThrow(message?: string | (() => string)) {
      return errors.throwIfNullOrUndefined(this.getExtends(), message ?? `Expected to find the extends expression for the class ${this.getName()}.`, this);
    }

    getExtends(): ExpressionWithTypeArguments | undefined {
      const heritageClauses = this.compilerNode.heritageClauses;
      if (heritageClauses == null)
        return undefined;
      for (let i = 0; i < heritageClauses.length; i++) {
        const clause = heritageClauses[i];
        if (clause.token === SyntaxKind.ExtendsKeyword) {
          // a class's `extends` names an expression, so the compiler parses it as one
          return clause.types.length === 0 ? undefined : this._getNodeFromCompilerNode(clause.types[0]) as ExpressionWithTypeArguments;
        }
      }
      return undefined;
    }

    addMembers(members: string | WriterFunction | ReadonlyArray<string | WriterFunction | ClassMemberStructures>) {
      return this.insertMembers(getMembersWithCommentsCount(this), members);
    }

    addMember(member: string | WriterFunction | ClassMemberStructures) {
      return this.insertMember(getMembersWithCommentsCount(this), member);
    }

    insertMember(index: number, member: string | WriterFunction | ClassMemberStructures) {
      return this.insertMembers(index, [member])[0];
    }

    insertMembers(
      index: number,
      members: string | WriterFunction | ReadonlyArray<string | WriterFunction | ClassMemberStructures>,
    ): (ClassMemberTypes | CommentClassElement)[] {
      const isAmbient = isNodeAmbientOrInAmbientContext(this);
      return insertIntoBracesOrSourceFileWithGetChildrenWithComments({
        getIndexedChildren: () => this.getMembersWithComments(),
        index,
        parent: this,
        write: (writer, info) => {
          const previousMemberHasBody = !isAmbient && info.previousMember != null && Node.isBodyable(info.previousMember)
            && info.previousMember.hasBody();
          const firstStructureHasBody = !isAmbient && members instanceof Array && structureHasBody(members[0]);

          if (previousMemberHasBody || info.previousMember != null && firstStructureHasBody)
            writer.blankLineIfLastNot();
          else
            writer.newLineIfLastNot();

          // create a new writer here because the class member printer will add a blank line in certain cases
          // at the front if it's not on the first line of a block
          const memberWriter = this._getWriter();
          const memberPrinter = this._context.structurePrinterFactory.forClassMember({ isAmbient });
          memberPrinter.printTexts(memberWriter, members);
          writer.write(memberWriter.toString());

          const lastStructureHasBody = !isAmbient && members instanceof Array && structureHasBody(members[members.length - 1]);
          const nextMemberHasBody = !isAmbient && info.nextMember != null && Node.isBodyable(info.nextMember) && info.nextMember.hasBody();

          if (info.nextMember != null && lastStructureHasBody || nextMemberHasBody)
            writer.blankLineIfLastNot();
          else
            writer.newLineIfLastNot();
        },
      }) as (ClassMemberTypes | CommentClassElement)[];

      function structureHasBody(value: unknown) {
        if (isAmbient || value == null || typeof (value as any).kind !== "number")
          return false;

        const structure = value as Structures;
        return Structure.isMethod(structure)
          || Structure.isGetAccessor(structure)
          || Structure.isSetAccessor(structure)
          || Structure.isConstructor(structure);
      }
    }

    addConstructor(structure: OptionalKind<ConstructorDeclarationStructure> = {}) {
      return this.insertConstructor(getMembersWithCommentsCount(this), structure);
    }

    addConstructors(structures: ReadonlyArray<OptionalKind<ConstructorDeclarationStructure>>) {
      return this.insertConstructors(getMembersWithCommentsCount(this), structures);
    }

    insertConstructor(index: number, structure: OptionalKind<ConstructorDeclarationStructure> = {}) {
      return this.insertConstructors(index, [structure])[0];
    }

    insertConstructors(index: number, structures: ReadonlyArray<OptionalKind<ConstructorDeclarationStructure>>): ConstructorDeclaration[] {
      const isAmbient = isNodeAmbientOrInAmbientContext(this);

      return insertChildren<ConstructorDeclaration>(this, {
        index,
        structures,
        expectedKind: SyntaxKind.Constructor,
        write: (writer, info) => {
          if (!isAmbient && info.previousMember != null && !Node.isCommentNode(info.previousMember))
            writer.blankLineIfLastNot();
          else
            writer.newLineIfLastNot();
          this._context.structurePrinterFactory.forConstructorDeclaration({ isAmbient }).printTexts(writer, structures);
          if (!isAmbient && info.nextMember != null)
            writer.blankLineIfLastNot();
          else
            writer.newLineIfLastNot();
        },
      });
    }

    getConstructors() {
      const members = this.compilerNode.members;
      if (members.length === 0)
        return [];
      let isAmbient: boolean | undefined;
      const result: ConstructorDeclaration[] = [];
      for (let i = 0; i < members.length; i++) {
        const m = members[i];
        if (m.kind === SyntaxKind.Constructor && ((m as ts.ConstructorDeclaration).body != null || (isAmbient ??= isNodeAmbientOrInAmbientContext(this))))
          result.push(this._getNodeFromCompilerNode(m as ts.ConstructorDeclaration));
      }
      return result;
    }

    addStaticBlock(structure: OptionalKind<ClassStaticBlockDeclarationStructure> = {}) {
      return this.insertStaticBlock(getMembersWithCommentsCount(this), structure);
    }

    addStaticBlocks(structures: ReadonlyArray<OptionalKind<ClassStaticBlockDeclarationStructure>>) {
      return this.insertStaticBlocks(getMembersWithCommentsCount(this), structures);
    }

    insertStaticBlock(index: number, structure: OptionalKind<ClassStaticBlockDeclarationStructure> = {}) {
      return this.insertStaticBlocks(index, [structure])[0];
    }

    insertStaticBlocks(index: number, structures: ReadonlyArray<OptionalKind<ClassStaticBlockDeclarationStructure>>): ClassStaticBlockDeclaration[] {
      const isAmbient = isNodeAmbientOrInAmbientContext(this);
      return insertChildren<ClassStaticBlockDeclaration>(this, {
        index,
        structures,
        expectedKind: SyntaxKind.ClassStaticBlockDeclaration,
        write: (writer, info) => {
          // might as well do this ambient stuff even though it doesn't make sense
          if (!isAmbient && info.previousMember != null && !Node.isCommentNode(info.previousMember))
            writer.blankLineIfLastNot();
          else
            writer.newLineIfLastNot();
          this._context.structurePrinterFactory.forClassStaticBlockDeclaration().printTexts(writer, structures);
          if (!isAmbient && info.nextMember != null)
            writer.blankLineIfLastNot();
          else
            writer.newLineIfLastNot();
        },
      });
    }

    getStaticBlocks() {
      return getMembersByKind<ClassStaticBlockDeclaration>(this, SyntaxKind.ClassStaticBlockDeclaration);
    }

    addIndexSignature(structure: OptionalKind<IndexSignatureDeclarationStructure>) {
      return this.addIndexSignatures([structure])[0];
    }

    addIndexSignatures(structures: ReadonlyArray<OptionalKind<IndexSignatureDeclarationStructure>>) {
      return this.insertIndexSignatures(getMembersWithCommentsCount(this), structures);
    }

    insertIndexSignature(index: number, structure: OptionalKind<IndexSignatureDeclarationStructure>) {
      return this.insertIndexSignatures(index, [structure])[0];
    }

    insertIndexSignatures(index: number, structures: ReadonlyArray<OptionalKind<IndexSignatureDeclarationStructure>>): IndexSignatureDeclaration[] {
      return insertChildren<IndexSignatureDeclaration>(this, {
        index,
        structures,
        expectedKind: SyntaxKind.IndexSignature,
        write: (writer, info) => {
          if (info.previousMember != null && Node.hasBody(info.previousMember))
            writer.blankLineIfLastNot();
          else
            writer.newLineIfLastNot();
          this._context.structurePrinterFactory.forIndexSignatureDeclaration().printTexts(writer, structures);
          if (info.nextMember != null && Node.hasBody(info.nextMember))
            writer.blankLineIfLastNot();
          else
            writer.newLineIfLastNot();
        },
      });
    }

    getIndexSignature(findFunction: (member: IndexSignatureDeclaration) => boolean) {
      const members = this.compilerNode.members;
      for (let i = 0; i < members.length; i++) {
        const m = members[i];
        if (m.kind !== SyntaxKind.IndexSignature)
          continue;
        const node = this._getNodeFromCompilerNode(m as ts.IndexSignatureDeclaration);
        if (findFunction(node))
          return node;
      }
      return undefined;
    }

    getIndexSignatureOrThrow(findFunction: (member: IndexSignatureDeclaration) => boolean, message?: string | (() => string)) {
      return errors.throwIfNullOrUndefined(
        this.getIndexSignature(findFunction),
        message ?? "Expected to find an index signature with the provided condition.",
        this,
      );
    }

    getIndexSignatures() {
      return getMembersByKind<IndexSignatureDeclaration>(this, SyntaxKind.IndexSignature);
    }

    addGetAccessor(structure: OptionalKind<GetAccessorDeclarationStructure>) {
      return this.addGetAccessors([structure])[0];
    }

    addGetAccessors(structures: ReadonlyArray<OptionalKind<GetAccessorDeclarationStructure>>) {
      return this.insertGetAccessors(getMembersWithCommentsCount(this), structures);
    }

    insertGetAccessor(index: number, structure: OptionalKind<GetAccessorDeclarationStructure>) {
      return this.insertGetAccessors(index, [structure])[0];
    }

    insertGetAccessors(index: number, structures: ReadonlyArray<OptionalKind<GetAccessorDeclarationStructure>>): GetAccessorDeclaration[] {
      return insertChildren<GetAccessorDeclaration>(this, {
        index,
        structures,
        expectedKind: SyntaxKind.GetAccessor,
        write: (writer, info) => {
          if (info.previousMember != null && !Node.isCommentNode(info.previousMember))
            writer.blankLineIfLastNot();
          else
            writer.newLineIfLastNot();

          this._context.structurePrinterFactory.forGetAccessorDeclaration({
            isAmbient: isNodeAmbientOrInAmbientContext(this),
          }).printTexts(writer, structures);

          if (info.nextMember != null)
            writer.blankLineIfLastNot();
          else
            writer.newLineIfLastNot();
        },
      });
    }

    addSetAccessor(structure: OptionalKind<SetAccessorDeclarationStructure>) {
      return this.addSetAccessors([structure])[0];
    }

    addSetAccessors(structures: ReadonlyArray<OptionalKind<SetAccessorDeclarationStructure>>) {
      return this.insertSetAccessors(getMembersWithCommentsCount(this), structures);
    }

    insertSetAccessor(index: number, structure: OptionalKind<SetAccessorDeclarationStructure>) {
      return this.insertSetAccessors(index, [structure])[0];
    }

    insertSetAccessors(index: number, structures: ReadonlyArray<OptionalKind<SetAccessorDeclarationStructure>>): SetAccessorDeclaration[] {
      return insertChildren<SetAccessorDeclaration>(this, {
        index,
        structures,
        expectedKind: SyntaxKind.SetAccessor,
        write: (writer, info) => {
          if (info.previousMember != null && !Node.isCommentNode(info.previousMember))
            writer.blankLineIfLastNot();
          else
            writer.newLineIfLastNot();

          this._context.structurePrinterFactory.forSetAccessorDeclaration({
            isAmbient: isNodeAmbientOrInAmbientContext(this),
          }).printTexts(writer, structures);

          if (info.nextMember != null)
            writer.blankLineIfLastNot();
          else
            writer.newLineIfLastNot();
        },
      });
    }

    addProperty(structure: OptionalKind<PropertyDeclarationStructure>) {
      return this.addProperties([structure])[0];
    }

    addProperties(structures: ReadonlyArray<OptionalKind<PropertyDeclarationStructure>>) {
      return this.insertProperties(getMembersWithCommentsCount(this), structures);
    }

    insertProperty(index: number, structure: OptionalKind<PropertyDeclarationStructure>) {
      return this.insertProperties(index, [structure])[0];
    }

    insertProperties(index: number, structures: ReadonlyArray<OptionalKind<PropertyDeclarationStructure>>): PropertyDeclaration[] {
      return insertChildren<PropertyDeclaration>(this, {
        index,
        structures,
        expectedKind: SyntaxKind.PropertyDeclaration,
        write: (writer, info) => {
          if (info.previousMember != null && Node.hasBody(info.previousMember))
            writer.blankLineIfLastNot();
          else
            writer.newLineIfLastNot();
          this._context.structurePrinterFactory.forPropertyDeclaration().printTexts(writer, structures);
          if (info.nextMember != null && Node.hasBody(info.nextMember))
            writer.blankLineIfLastNot();
          else
            writer.newLineIfLastNot();
        },
      });
    }

    addMethod(structure: OptionalKind<MethodDeclarationStructure>) {
      return this.addMethods([structure])[0];
    }

    addMethods(structures: ReadonlyArray<OptionalKind<MethodDeclarationStructure>>) {
      return this.insertMethods(getMembersWithCommentsCount(this), structures);
    }

    insertMethod(index: number, structure: OptionalKind<MethodDeclarationStructure>) {
      return this.insertMethods(index, [structure])[0];
    }

    insertMethods(index: number, structures: ReadonlyArray<OptionalKind<MethodDeclarationStructure>>): MethodDeclaration[] {
      const isAmbient = isNodeAmbientOrInAmbientContext(this);

      // insert, fill, and get created nodes
      return insertChildren<MethodDeclaration>(this, {
        index,
        write: (writer, info) => {
          if (!isAmbient && info.previousMember != null && !Node.isCommentNode(info.previousMember))
            writer.blankLineIfLastNot();
          else
            writer.newLineIfLastNot();
          this._context.structurePrinterFactory.forMethodDeclaration({ isAmbient }).printTexts(writer, structures);
          if (!isAmbient && info.nextMember != null)
            writer.blankLineIfLastNot();
          else
            writer.newLineIfLastNot();
        },
        structures,
        expectedKind: SyntaxKind.MethodDeclaration,
      });
    }

    getInstanceProperty(name: string): ClassInstancePropertyTypes | undefined;
    getInstanceProperty(findFunction: (prop: ClassInstancePropertyTypes) => boolean): ClassInstancePropertyTypes | undefined;
    getInstanceProperty(nameOrFindFunction: string | ((prop: ClassInstancePropertyTypes) => boolean)): ClassInstancePropertyTypes | undefined;
    getInstanceProperty(nameOrFindFunction: string | ((prop: ClassInstancePropertyTypes) => boolean)): ClassInstancePropertyTypes | undefined {
      return findInstanceMember(this, nameOrFindFunction, true) as ClassInstancePropertyTypes | undefined;
    }

    getInstancePropertyOrThrow(name: string): ClassInstancePropertyTypes;
    getInstancePropertyOrThrow(findFunction: (prop: ClassInstancePropertyTypes) => boolean): ClassInstancePropertyTypes;
    getInstancePropertyOrThrow(nameOrFindFunction: string | ((prop: ClassInstancePropertyTypes) => boolean)): ClassInstancePropertyTypes {
      return errors.throwIfNullOrUndefined(
        this.getInstanceProperty(nameOrFindFunction),
        () => getNotFoundErrorMessageForNameOrFindFunction("class instance property", nameOrFindFunction),
      );
    }

    getInstanceProperties(): ClassInstancePropertyTypes[] {
      const members = this.compilerNode.members;
      if (members.length === 0)
        return [];

      const result: ClassInstancePropertyTypes[] = [];
      for (let i = 0; i < members.length; i++) {
        const m = members[i];
        if (m.kind === SyntaxKind.Constructor) {
          if ((m as ts.ConstructorDeclaration).body != null) {
            const params = (m as ts.ConstructorDeclaration).parameters;
            for (let j = 0; j < params.length; j++) {
              if (isParameterPropertyCompilerNode(params[j]))
                result.push(this._getNodeFromCompilerNode(params[j]));
            }
          }
        } else if (isClassPropertyKind(m.kind) && !hasCompilerModifier(m, SyntaxKind.StaticKeyword)) {
          result.push(this._getNodeFromCompilerNode(m) as ClassInstancePropertyTypes);
        }
      }
      return result;
    }

    getStaticProperty(name: string): ClassStaticPropertyTypes | undefined;
    getStaticProperty(findFunction: (prop: ClassStaticPropertyTypes) => boolean): ClassStaticPropertyTypes | undefined;
    getStaticProperty(nameOrFindFunction: string | ((prop: ClassStaticPropertyTypes) => boolean)): ClassStaticPropertyTypes | undefined;
    getStaticProperty(nameOrFindFunction: string | ((prop: ClassStaticPropertyTypes) => boolean)): ClassStaticPropertyTypes | undefined {
      return findStaticMember(this, nameOrFindFunction, true) as ClassStaticPropertyTypes | undefined;
    }

    getStaticPropertyOrThrow(name: string): ClassStaticPropertyTypes;
    getStaticPropertyOrThrow(findFunction: (prop: ClassStaticPropertyTypes) => boolean): ClassStaticPropertyTypes;
    getStaticPropertyOrThrow(nameOrFindFunction: string | ((prop: ClassStaticPropertyTypes) => boolean)): ClassStaticPropertyTypes {
      return errors.throwIfNullOrUndefined(
        this.getStaticProperty(nameOrFindFunction),
        () => getNotFoundErrorMessageForNameOrFindFunction("class static property", nameOrFindFunction),
      );
    }

    getStaticProperties(): ClassStaticPropertyTypes[] {
      const members = this.compilerNode.members;
      if (members.length === 0)
        return [];

      const result: ClassStaticPropertyTypes[] = [];
      for (let i = 0; i < members.length; i++) {
        const m = members[i];
        if (isClassPropertyKind(m.kind) && hasCompilerModifier(m, SyntaxKind.StaticKeyword))
          result.push(this._getNodeFromCompilerNode(m) as ClassStaticPropertyTypes);
      }
      return result;
    }

    getProperty(name: string): PropertyDeclaration | undefined;
    getProperty(findFunction: (property: PropertyDeclaration) => boolean): PropertyDeclaration | undefined;
    getProperty(nameOrFindFunction: string | ((property: PropertyDeclaration) => boolean)): PropertyDeclaration | undefined;
    getProperty(nameOrFindFunction: string | ((property: PropertyDeclaration) => boolean)): PropertyDeclaration | undefined {
      return findNamedMemberByKind<ts.PropertyDeclaration, PropertyDeclaration>(this, SyntaxKind.PropertyDeclaration, nameOrFindFunction);
    }

    getPropertyOrThrow(name: string): PropertyDeclaration;
    getPropertyOrThrow(findFunction: (property: PropertyDeclaration) => boolean): PropertyDeclaration;
    getPropertyOrThrow(nameOrFindFunction: string | ((property: PropertyDeclaration) => boolean)): PropertyDeclaration {
      return errors.throwIfNullOrUndefined(
        this.getProperty(nameOrFindFunction),
        () => getNotFoundErrorMessageForNameOrFindFunction("class property declaration", nameOrFindFunction),
      );
    }

    getProperties() {
      return getMembersByKind<PropertyDeclaration>(this, SyntaxKind.PropertyDeclaration);
    }

    getGetAccessor(name: string): GetAccessorDeclaration | undefined;
    getGetAccessor(findFunction: (getAccessor: GetAccessorDeclaration) => boolean): GetAccessorDeclaration | undefined;
    getGetAccessor(nameOrFindFunction: string | ((getAccessor: GetAccessorDeclaration) => boolean)): GetAccessorDeclaration | undefined;
    getGetAccessor(nameOrFindFunction: string | ((getAccessor: GetAccessorDeclaration) => boolean)): GetAccessorDeclaration | undefined {
      return findNamedMemberByKind<ts.GetAccessorDeclaration, GetAccessorDeclaration>(this, SyntaxKind.GetAccessor, nameOrFindFunction);
    }

    getGetAccessorOrThrow(name: string): GetAccessorDeclaration;
    getGetAccessorOrThrow(findFunction: (getAccessor: GetAccessorDeclaration) => boolean): GetAccessorDeclaration;
    getGetAccessorOrThrow(nameOrFindFunction: string | ((getAccessor: GetAccessorDeclaration) => boolean)): GetAccessorDeclaration {
      return errors.throwIfNullOrUndefined(
        this.getGetAccessor(nameOrFindFunction),
        () => getNotFoundErrorMessageForNameOrFindFunction("class getAccessor declaration", nameOrFindFunction),
      );
    }

    getGetAccessors() {
      return getMembersByKind<GetAccessorDeclaration>(this, SyntaxKind.GetAccessor);
    }

    getSetAccessor(name: string): SetAccessorDeclaration | undefined;
    getSetAccessor(findFunction: (setAccessor: SetAccessorDeclaration) => boolean): SetAccessorDeclaration | undefined;
    getSetAccessor(nameOrFindFunction: string | ((setAccessor: SetAccessorDeclaration) => boolean)): SetAccessorDeclaration | undefined;
    getSetAccessor(nameOrFindFunction: string | ((setAccessor: SetAccessorDeclaration) => boolean)): SetAccessorDeclaration | undefined {
      return findNamedMemberByKind<ts.SetAccessorDeclaration, SetAccessorDeclaration>(this, SyntaxKind.SetAccessor, nameOrFindFunction);
    }

    getSetAccessorOrThrow(name: string): SetAccessorDeclaration;
    getSetAccessorOrThrow(findFunction: (setAccessor: SetAccessorDeclaration) => boolean): SetAccessorDeclaration;
    getSetAccessorOrThrow(nameOrFindFunction: string | ((setAccessor: SetAccessorDeclaration) => boolean)): SetAccessorDeclaration {
      return errors.throwIfNullOrUndefined(
        this.getSetAccessor(nameOrFindFunction),
        () => getNotFoundErrorMessageForNameOrFindFunction("class setAccessor declaration", nameOrFindFunction),
      );
    }

    getSetAccessors() {
      return getMembersByKind<SetAccessorDeclaration>(this, SyntaxKind.SetAccessor);
    }

    getMethod(name: string): MethodDeclaration | undefined;
    getMethod(findFunction: (method: MethodDeclaration) => boolean): MethodDeclaration | undefined;
    getMethod(nameOrFindFunction: string | ((method: MethodDeclaration) => boolean)): MethodDeclaration | undefined;
    getMethod(nameOrFindFunction: string | ((method: MethodDeclaration) => boolean)): MethodDeclaration | undefined {
      return findMethod(this, nameOrFindFunction, undefined);
    }

    getMethodOrThrow(name: string): MethodDeclaration;
    getMethodOrThrow(findFunction: (method: MethodDeclaration) => boolean): MethodDeclaration;
    getMethodOrThrow(nameOrFindFunction: string | ((method: MethodDeclaration) => boolean)): MethodDeclaration {
      return errors.throwIfNullOrUndefined(
        this.getMethod(nameOrFindFunction),
        () => getNotFoundErrorMessageForNameOrFindFunction("class method declaration", nameOrFindFunction),
      );
    }

    getMethods() {
      return getMethodsFiltered(this, undefined);
    }

    getInstanceMethod(name: string): MethodDeclaration | undefined;
    getInstanceMethod(findFunction: (method: MethodDeclaration) => boolean): MethodDeclaration | undefined;
    getInstanceMethod(nameOrFindFunction: string | ((method: MethodDeclaration) => boolean)): MethodDeclaration | undefined;
    getInstanceMethod(nameOrFindFunction: string | ((method: MethodDeclaration) => boolean)): MethodDeclaration | undefined {
      return findMethod(this, nameOrFindFunction, false);
    }

    getInstanceMethodOrThrow(name: string): MethodDeclaration;
    getInstanceMethodOrThrow(findFunction: (method: MethodDeclaration) => boolean): MethodDeclaration;
    getInstanceMethodOrThrow(nameOrFindFunction: string | ((method: MethodDeclaration) => boolean)): MethodDeclaration {
      return errors.throwIfNullOrUndefined(
        this.getInstanceMethod(nameOrFindFunction),
        () => getNotFoundErrorMessageForNameOrFindFunction("class instance method", nameOrFindFunction),
      );
    }

    getInstanceMethods(): MethodDeclaration[] {
      return getMethodsFiltered(this, false);
    }

    getStaticMethod(name: string): MethodDeclaration | undefined;
    getStaticMethod(findFunction: (method: MethodDeclaration) => boolean): MethodDeclaration | undefined;
    getStaticMethod(nameOrFindFunction: string | ((method: MethodDeclaration) => boolean)): MethodDeclaration | undefined;
    getStaticMethod(nameOrFindFunction: string | ((method: MethodDeclaration) => boolean)): MethodDeclaration | undefined {
      return findMethod(this, nameOrFindFunction, true);
    }

    getStaticMethodOrThrow(name: string): MethodDeclaration;
    getStaticMethodOrThrow(findFunction: (method: MethodDeclaration) => boolean): MethodDeclaration;
    getStaticMethodOrThrow(nameOrFindFunction: string | ((method: MethodDeclaration) => boolean)): MethodDeclaration {
      return errors.throwIfNullOrUndefined(
        this.getStaticMethod(nameOrFindFunction),
        () => getNotFoundErrorMessageForNameOrFindFunction("class static method", nameOrFindFunction),
      );
    }

    getStaticMethods(): MethodDeclaration[] {
      return getMethodsFiltered(this, true);
    }

    getInstanceMember(name: string): ClassInstanceMemberTypes | undefined;
    getInstanceMember(findFunction: (member: ClassInstanceMemberTypes) => boolean): ClassInstanceMemberTypes | undefined;
    getInstanceMember(nameOrFindFunction: string | ((member: ClassInstanceMemberTypes) => boolean)): ClassInstanceMemberTypes | undefined;
    getInstanceMember(nameOrFindFunction: string | ((member: ClassInstanceMemberTypes) => boolean)): ClassInstanceMemberTypes | undefined {
      return findInstanceMember(this, nameOrFindFunction, false);
    }

    getInstanceMemberOrThrow(name: string): ClassInstanceMemberTypes;
    getInstanceMemberOrThrow(findFunction: (member: ClassInstanceMemberTypes) => boolean): ClassInstanceMemberTypes;
    getInstanceMemberOrThrow(nameOrFindFunction: string | ((member: ClassInstanceMemberTypes) => boolean)): ClassInstanceMemberTypes {
      return errors.throwIfNullOrUndefined(
        this.getInstanceMember(nameOrFindFunction),
        () => getNotFoundErrorMessageForNameOrFindFunction("class instance member", nameOrFindFunction),
      );
    }

    getInstanceMembers() {
      const members = this.compilerNode.members;
      if (members.length === 0)
        return [];

      let isAmbient: boolean | undefined;
      const result: ClassInstanceMemberTypes[] = [];
      for (let i = 0; i < members.length; i++) {
        const m = members[i];
        if (m.kind === SyntaxKind.Constructor) {
          if ((m as ts.ConstructorDeclaration).body != null) {
            const params = (m as ts.ConstructorDeclaration).parameters;
            for (let j = 0; j < params.length; j++) {
              if (isParameterPropertyCompilerNode(params[j]))
                result.push(this._getNodeFromCompilerNode(params[j]));
            }
          }
          continue;
        }
        if (m.kind === SyntaxKind.IndexSignature || m.kind === SyntaxKind.ClassStaticBlockDeclaration || !isSupportedClassMemberKind(m.kind))
          continue;
        if (hasCompilerModifier(m, SyntaxKind.StaticKeyword))
          continue;
        if (isExcludedMethod(m) && !(isAmbient ??= isNodeAmbientOrInAmbientContext(this)))
          continue;
        result.push(this._getNodeFromCompilerNode(m) as ClassInstanceMemberTypes);
      }
      return result;
    }

    getStaticMember(name: string): ClassStaticMemberTypes | undefined;
    getStaticMember(findFunction: (member: ClassStaticMemberTypes) => boolean): ClassStaticMemberTypes | undefined;
    getStaticMember(nameOrFindFunction: string | ((member: ClassStaticMemberTypes) => boolean)): ClassStaticMemberTypes | undefined;
    getStaticMember(nameOrFindFunction: string | ((member: ClassStaticMemberTypes) => boolean)): ClassStaticMemberTypes | undefined {
      return findStaticMember(this, nameOrFindFunction, false);
    }

    getStaticMemberOrThrow(name: string): ClassStaticMemberTypes;
    getStaticMemberOrThrow(findFunction: (member: ClassStaticMemberTypes) => boolean): ClassStaticMemberTypes;
    getStaticMemberOrThrow(nameOrFindFunction: string | ((member: ClassStaticMemberTypes) => boolean)): ClassStaticMemberTypes {
      return errors.throwIfNullOrUndefined(
        this.getStaticMember(nameOrFindFunction),
        () => getNotFoundErrorMessageForNameOrFindFunction("class static member", nameOrFindFunction),
      );
    }

    getStaticMembers() {
      const members = this.compilerNode.members;
      if (members.length === 0)
        return [];

      let isAmbient: boolean | undefined;
      const result: ClassStaticMemberTypes[] = [];
      for (let i = 0; i < members.length; i++) {
        const m = members[i];
        if (m.kind === SyntaxKind.Constructor || m.kind === SyntaxKind.IndexSignature || !isSupportedClassMemberKind(m.kind))
          continue;
        if (m.kind !== SyntaxKind.ClassStaticBlockDeclaration && !hasCompilerModifier(m, SyntaxKind.StaticKeyword))
          continue;
        if (isExcludedMethod(m) && !(isAmbient ??= isNodeAmbientOrInAmbientContext(this)))
          continue;
        result.push(this._getNodeFromCompilerNode(m) as ClassStaticMemberTypes);
      }
      return result;
    }

    getMembersWithParameterProperties() {
      const compilerMembers = this.compilerNode.members;
      if (compilerMembers.length === 0)
        return [];

      let isAmbient: boolean | undefined;
      const result: (ClassMemberTypes | ParameterDeclaration)[] = [];
      for (let i = 0; i < compilerMembers.length; i++) {
        const m = compilerMembers[i];
        if (!isSupportedClassMemberKind(m.kind))
          continue;
        if (m.kind === SyntaxKind.Constructor) {
          const hasBody = (m as ts.ConstructorDeclaration).body != null;
          if (!hasBody && !(isAmbient ??= isNodeAmbientOrInAmbientContext(this)))
            continue;
          result.push(this._getNodeFromCompilerNode(m as ts.ConstructorDeclaration));
          if (hasBody) {
            const params = (m as ts.ConstructorDeclaration).parameters;
            for (let j = 0; j < params.length; j++) {
              if (isParameterPropertyCompilerNode(params[j]))
                result.push(this._getNodeFromCompilerNode(params[j]));
            }
          }
          continue;
        }
        if (isExcludedMethod(m) && !(isAmbient ??= isNodeAmbientOrInAmbientContext(this)))
          continue;
        result.push(this._getNodeFromCompilerNode(m) as ClassMemberTypes);
      }
      return result;
    }

    getMembers() {
      return getSupportedMembers(this, this.compilerNode.members, false) as ClassMemberTypes[];
    }

    getMembersWithComments() {
      const compilerNode = this.compilerNode as ts.ClassExpression | ts.ClassDeclaration;
      const members = ExtendedParser.getContainerArray(compilerNode, this._sourceFile.compilerNode);
      return getSupportedMembers(this, members, true) as (ClassMemberTypes | CommentClassElement)[];
    }

    getMember(name: string): ClassMemberTypes | undefined;
    getMember(findFunction: (member: ClassMemberTypes) => boolean): ClassMemberTypes | undefined;
    getMember(nameOrFindFunction: string | ((member: ClassMemberTypes) => boolean)): ClassMemberTypes | undefined;
    getMember(nameOrFindFunction: string | ((member: ClassMemberTypes) => boolean)): ClassMemberTypes | undefined {
      const members = this.compilerNode.members;
      if (members.length === 0)
        return undefined;

      const isString = typeof nameOrFindFunction === "string";
      const sourceFile = this._sourceFile.compilerNode;
      let isAmbient: boolean | undefined;
      for (let i = 0; i < members.length; i++) {
        const m = members[i];
        if (!isSupportedClassMemberKind(m.kind))
          continue;
        if (isString) {
          if (m.kind === SyntaxKind.Constructor || m.kind === SyntaxKind.ClassStaticBlockDeclaration || m.kind === SyntaxKind.IndexSignature)
            continue;
          if (isExcludedMethod(m) && !(isAmbient ??= isNodeAmbientOrInAmbientContext(this)))
            continue;
          if (compilerNodeTextEquals((m as { name?: ts.PropertyName }).name!, nameOrFindFunction, sourceFile))
            return this._getNodeFromCompilerNode(m) as ClassMemberTypes;
        } else {
          if (m.kind === SyntaxKind.Constructor && (m as ts.ConstructorDeclaration).body == null && !(isAmbient ??= isNodeAmbientOrInAmbientContext(this)))
            continue;
          if (isExcludedMethod(m) && !(isAmbient ??= isNodeAmbientOrInAmbientContext(this)))
            continue;
          const node = this._getNodeFromCompilerNode(m) as ClassMemberTypes;
          if (nameOrFindFunction(node))
            return node;
        }
      }
      return undefined;
    }

    getMemberOrThrow(name: string): ClassMemberTypes;
    getMemberOrThrow(findFunction: (member: ClassMemberTypes) => boolean): ClassMemberTypes;
    getMemberOrThrow(nameOrFindFunction: string | ((member: ClassMemberTypes) => boolean)): ClassMemberTypes {
      return errors.throwIfNullOrUndefined(
        this.getMember(nameOrFindFunction),
        () => getNotFoundErrorMessageForNameOrFindFunction("class member", nameOrFindFunction),
      );
    }

    getBaseTypes(): Type[] {
      return this.getType().getBaseTypes();
    }

    getBaseClassOrThrow(message?: string | (() => string)) {
      return errors.throwIfNullOrUndefined(this.getBaseClass(), message ?? `Expected to find the base class of ${this.getName()}.`, this);
    }

    getBaseClass() {
      let baseClass: ClassDeclaration | undefined;
      const baseTypes = this.getBaseTypes();
      for (let i = 0; i < baseTypes.length; i++) {
        const baseType = baseTypes[i];
        if (baseType.isIntersection()) {
          const intersectionTypes = baseType.getIntersectionTypes();
          for (let j = 0; j < intersectionTypes.length; j++) {
            const match = collectSingleClassDeclaration(intersectionTypes[j], baseClass);
            if (match === null)
              return undefined;
            baseClass = match;
          }
        } else {
          const match = collectSingleClassDeclaration(baseType, baseClass);
          if (match === null)
            return undefined;
          baseClass = match;
        }
      }
      return baseClass;
    }

    getDerivedClasses() {
      const classes = getImmediateDerivedClasses(this);
      const seen = new Set<ClassDeclaration>(classes);
      seen.add(this as unknown as ClassDeclaration);

      for (let i = 0; i < classes.length; i++) {
        const derivedClasses = getImmediateDerivedClasses(classes[i]);
        for (let j = 0; j < derivedClasses.length; j++) {
          const derivedClass = derivedClasses[j];
          // don't allow circular references
          if (!seen.has(derivedClass)) {
            seen.add(derivedClass);
            classes.push(derivedClass);
          }
        }
      }

      return classes;
    }
  };
}

function getSupportedMembers(
  classDec: Node<ts.ClassLikeDeclarationBase>,
  compilerMembers: readonly ts.Node[],
  includeComments: boolean,
) {
  if (compilerMembers.length === 0)
    return [];

  let isAmbient: boolean | undefined;
  const result: Node[] = [];
  for (let i = 0; i < compilerMembers.length; i++) {
    const m = compilerMembers[i];
    if (!isSupportedClassMemberKind(m.kind) && (!includeComments || !isCommentClassElementKind(m.kind)))
      continue;
    if (m.kind === SyntaxKind.Constructor && (m as ts.ConstructorDeclaration).body == null && !(isAmbient ??= isNodeAmbientOrInAmbientContext(classDec)))
      continue;
    if (isExcludedMethod(m) && !(isAmbient ??= isNodeAmbientOrInAmbientContext(classDec)))
      continue;
    result.push(classDec._getNodeFromCompilerNode(m));
  }
  return result;
}

function getMembersWithCommentsCount(classDec: Node<ts.ClassLikeDeclarationBase>) {
  const compilerNode = classDec.compilerNode as ts.ClassExpression | ts.ClassDeclaration;
  const compilerMembers = ExtendedParser.getContainerArray(compilerNode, classDec._sourceFile.compilerNode);
  let isAmbient: boolean | undefined;
  let count = 0;
  for (let i = 0; i < compilerMembers.length; i++) {
    const m = compilerMembers[i];
    if (!isSupportedClassMemberKind(m.kind) && !isCommentClassElementKind(m.kind))
      continue;
    if (m.kind === SyntaxKind.Constructor && (m as ts.ConstructorDeclaration).body == null && !(isAmbient ??= isNodeAmbientOrInAmbientContext(classDec)))
      continue;
    if (isExcludedMethod(m) && !(isAmbient ??= isNodeAmbientOrInAmbientContext(classDec)))
      continue;
    count++;
  }
  return count;
}

function getMembersByKind<TNode extends Node>(classDec: Node<ts.ClassLikeDeclarationBase>, kind: SyntaxKind): TNode[] {
  const members = classDec.compilerNode.members;
  if (members.length === 0)
    return [];
  const result: TNode[] = [];
  for (let i = 0; i < members.length; i++) {
    if (members[i].kind === kind)
      result.push(classDec._getNodeFromCompilerNode(members[i] as ts.Node) as TNode);
  }
  return result;
}

function findNamedMemberByKind<TCompilerNode extends ts.ClassElement & { name: ts.PropertyName }, TNode extends Node>(
  classDec: Node<ts.ClassLikeDeclarationBase>,
  kind: SyntaxKind,
  nameOrFindFunction: string | ((member: TNode) => boolean),
): TNode | undefined {
  const members = classDec.compilerNode.members;
  if (members.length === 0)
    return undefined;

  if (typeof nameOrFindFunction === "string") {
    const sourceFile = classDec._sourceFile.compilerNode;
    for (let i = 0; i < members.length; i++) {
      const m = members[i];
      if (m.kind === kind && compilerNodeTextEquals((m as TCompilerNode).name, nameOrFindFunction, sourceFile))
        return classDec._getNodeFromCompilerNode(m as ts.Node) as TNode;
    }
    return undefined;
  }

  for (let i = 0; i < members.length; i++) {
    const m = members[i];
    if (m.kind !== kind)
      continue;
    const node = classDec._getNodeFromCompilerNode(m as ts.Node) as TNode;
    if (nameOrFindFunction(node))
      return node;
  }
  return undefined;
}

function getMethodsFiltered(classDec: Node<ts.ClassLikeDeclarationBase>, isStaticFilter: boolean | undefined): MethodDeclaration[] {
  const members = classDec.compilerNode.members;
  if (members.length === 0)
    return [];

  let isAmbient: boolean | undefined;
  const result: MethodDeclaration[] = [];
  for (let i = 0; i < members.length; i++) {
    const m = members[i];
    if (m.kind !== SyntaxKind.MethodDeclaration)
      continue;
    if (isStaticFilter !== undefined && hasCompilerModifier(m, SyntaxKind.StaticKeyword) !== isStaticFilter)
      continue;
    if (isExcludedMethod(m) && !(isAmbient ??= isNodeAmbientOrInAmbientContext(classDec)))
      continue;
    result.push(classDec._getNodeFromCompilerNode(m as ts.MethodDeclaration));
  }
  return result;
}

function findMethod(
  classDec: Node<ts.ClassLikeDeclarationBase>,
  nameOrFindFunction: string | ((method: MethodDeclaration) => boolean),
  isStaticFilter: boolean | undefined,
): MethodDeclaration | undefined {
  const members = classDec.compilerNode.members;
  if (members.length === 0)
    return undefined;

  const isString = typeof nameOrFindFunction === "string";
  const sourceFile = classDec._sourceFile.compilerNode;
  let isAmbient: boolean | undefined;
  for (let i = 0; i < members.length; i++) {
    const m = members[i];
    if (m.kind !== SyntaxKind.MethodDeclaration)
      continue;
    if (isStaticFilter !== undefined && hasCompilerModifier(m, SyntaxKind.StaticKeyword) !== isStaticFilter)
      continue;
    if (isExcludedMethod(m) && !(isAmbient ??= isNodeAmbientOrInAmbientContext(classDec)))
      continue;
    if (isString) {
      if (compilerNodeTextEquals((m as ts.MethodDeclaration).name, nameOrFindFunction, sourceFile))
        return classDec._getNodeFromCompilerNode(m as ts.MethodDeclaration);
    } else {
      const node = classDec._getNodeFromCompilerNode(m as ts.MethodDeclaration);
      if (nameOrFindFunction(node))
        return node;
    }
  }
  return undefined;
}

function findInstanceMember(
  classDec: Node<ts.ClassLikeDeclarationBase>,
  nameOrFindFunction: string | ((member: any) => boolean),
  propertiesOnly: boolean,
): ClassInstanceMemberTypes | undefined {
  const members = classDec.compilerNode.members;
  if (members.length === 0)
    return undefined;

  const isString = typeof nameOrFindFunction === "string";
  const sourceFile = classDec._sourceFile.compilerNode;
  let isAmbient: boolean | undefined;
  for (let i = 0; i < members.length; i++) {
    const m = members[i];
    if (m.kind === SyntaxKind.Constructor) {
      if ((m as ts.ConstructorDeclaration).body != null) {
        const params = (m as ts.ConstructorDeclaration).parameters;
        for (let j = 0; j < params.length; j++) {
          const param = params[j];
          if (!isParameterPropertyCompilerNode(param))
            continue;
          if (isString) {
            if (bindingNameMatches(param.name, nameOrFindFunction))
              return classDec._getNodeFromCompilerNode(param);
          } else {
            const node = classDec._getNodeFromCompilerNode(param);
            if (nameOrFindFunction(node))
              return node;
          }
        }
      }
      continue;
    }
    if (propertiesOnly) {
      if (!isClassPropertyKind(m.kind))
        continue;
    } else if (m.kind === SyntaxKind.IndexSignature || m.kind === SyntaxKind.ClassStaticBlockDeclaration || !isSupportedClassMemberKind(m.kind)) {
      continue;
    }
    if (hasCompilerModifier(m, SyntaxKind.StaticKeyword))
      continue;
    if (isExcludedMethod(m) && !(isAmbient ??= isNodeAmbientOrInAmbientContext(classDec)))
      continue;
    if (isString) {
      if (compilerNodeTextEquals((m as { name?: ts.PropertyName }).name!, nameOrFindFunction, sourceFile))
        return classDec._getNodeFromCompilerNode(m) as ClassInstanceMemberTypes;
    } else {
      const node = classDec._getNodeFromCompilerNode(m) as ClassInstanceMemberTypes;
      if (nameOrFindFunction(node))
        return node;
    }
  }
  return undefined;
}

function findStaticMember(
  classDec: Node<ts.ClassLikeDeclarationBase>,
  nameOrFindFunction: string | ((member: any) => boolean),
  propertiesOnly: boolean,
): ClassStaticMemberTypes | undefined {
  const members = classDec.compilerNode.members;
  if (members.length === 0)
    return undefined;

  const isString = typeof nameOrFindFunction === "string";
  const sourceFile = classDec._sourceFile.compilerNode;
  let isAmbient: boolean | undefined;
  for (let i = 0; i < members.length; i++) {
    const m = members[i];
    if (propertiesOnly) {
      if (!isClassPropertyKind(m.kind))
        continue;
    } else if (m.kind === SyntaxKind.Constructor || m.kind === SyntaxKind.IndexSignature || !isSupportedClassMemberKind(m.kind)) {
      continue;
    }
    if (m.kind === SyntaxKind.ClassStaticBlockDeclaration) {
      if (!isString) {
        const node = classDec._getNodeFromCompilerNode(m as ts.ClassStaticBlockDeclaration);
        if (nameOrFindFunction(node))
          return node;
      }
      continue;
    }
    if (!hasCompilerModifier(m, SyntaxKind.StaticKeyword))
      continue;
    if (isExcludedMethod(m) && !(isAmbient ??= isNodeAmbientOrInAmbientContext(classDec)))
      continue;
    if (isString) {
      if (compilerNodeTextEquals((m as { name?: ts.PropertyName }).name!, nameOrFindFunction, sourceFile))
        return classDec._getNodeFromCompilerNode(m) as ClassStaticMemberTypes;
    } else {
      const node = classDec._getNodeFromCompilerNode(m) as ClassStaticMemberTypes;
      if (nameOrFindFunction(node))
        return node;
    }
  }
  return undefined;
}

// returns null when more than one ClassDeclaration is found
function collectSingleClassDeclaration(type: Type, current: ClassDeclaration | undefined): ClassDeclaration | undefined | null {
  const symbol = type.getSymbol();
  if (symbol == null)
    return current;
  const declarations = symbol.getDeclarations();
  for (let i = 0; i < declarations.length; i++) {
    const decl = declarations[i];
    if (decl.getKind() === SyntaxKind.ClassDeclaration) {
      if (current != null)
        return null;
      current = decl as ClassDeclaration;
    }
  }
  return current;
}

function isExcludedMethod(m: ts.Node) {
  return m.kind === SyntaxKind.MethodDeclaration
    && (m as ts.MethodDeclaration).body == null
    && !hasCompilerModifier(m, SyntaxKind.AbstractKeyword);
}

function isClassPropertyKind(kind: SyntaxKind) {
  return kind === SyntaxKind.PropertyDeclaration
    || kind === SyntaxKind.GetAccessor
    || kind === SyntaxKind.SetAccessor;
}

function isSupportedClassMemberKind(kind: SyntaxKind) {
  return kind === SyntaxKind.MethodDeclaration
    || kind === SyntaxKind.PropertyDeclaration
    || kind === SyntaxKind.GetAccessor
    || kind === SyntaxKind.SetAccessor
    || kind === SyntaxKind.Constructor
    || kind === SyntaxKind.ClassStaticBlockDeclaration
    || kind === SyntaxKind.IndexSignature;
}

function isCommentClassElementKind(kind: SyntaxKind) {
  return kind === SyntaxKind.SingleLineCommentTrivia || kind === SyntaxKind.MultiLineCommentTrivia;
}

function getImmediateDerivedClasses(classDec: ClassLikeDeclarationBaseSpecific & NameableNode) {
  const classes: ClassDeclaration[] = [];
  const nameNode = classDec.getNameNode();
  if (nameNode == null)
    return classes;

  const refs = nameNode.findReferencesAsNodes();
  for (let i = 0; i < refs.length; i++) {
    let compilerNode: ts.Node = refs[i].compilerNode;
    while (compilerNode.parent != null && compilerNode.parent.kind === SyntaxKind.PropertyAccessExpression)
      compilerNode = compilerNode.parent;
    const exprWithTypeArgs = compilerNode.parent;
    if (exprWithTypeArgs == null || exprWithTypeArgs.kind !== SyntaxKind.ExpressionWithTypeArguments)
      continue;
    const heritageClause = exprWithTypeArgs.parent;
    if (heritageClause == null || !ts.isHeritageClause(heritageClause) || heritageClause.token !== SyntaxKind.ExtendsKeyword)
      continue;
    const derivedClass = heritageClause.parent;
    if (derivedClass == null || !ts.isClassDeclaration(derivedClass))
      continue;

    classes.push(refs[i]._getNodeFromCompilerNode(derivedClass));
  }

  return classes;
}

interface InsertChildrenOptions {
  write: (writer: CodeBlockWriter, info: InsertIntoBracesOrSourceFileOptionsWriteInfo) => void;
  expectedKind: SyntaxKind;
  structures: ReadonlyArray<Structure>;
  index: number;
}

function insertChildren<TNode extends Node>(classDeclaration: ClassLikeDeclarationBaseSpecific & Node, opts: InsertChildrenOptions) {
  return insertIntoBracesOrSourceFileWithGetChildren<TNode>({
    getIndexedChildren: () => classDeclaration.getMembersWithComments(),
    parent: classDeclaration,
    ...opts,
  });
}
