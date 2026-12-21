import { KeyValueCache, nameof, StringUtils, SyntaxKind, ts } from "@ts-morph/common";
import { removeClassMembers } from "../../../manipulation";
import {
  ClassDeclarationSpecificStructure,
  ClassDeclarationStructure,
  ClassLikeDeclarationBaseSpecificStructure,
  ClassStaticBlockDeclarationStructure,
  ConstructorDeclarationStructure,
  GetAccessorDeclarationStructure,
  IndexSignatureDeclarationStructure,
  InterfaceDeclarationStructure,
  JSDocStructure,
  MethodDeclarationStructure,
  MethodSignatureStructure,
  ParameterDeclarationStructure,
  PropertyDeclarationStructure,
  PropertySignatureStructure,
  SetAccessorDeclarationStructure,
  StructureKind,
} from "../../../structures";
import { AmbientableNode, ExportableNode } from "../base";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { Node, Scope } from "../common";
import { ParameterDeclaration } from "../function";
import { ModuleChildableNode } from "../module";
import { getCompilerNodeText, hasCompilerModifier } from "../name/helpers/compilerNodeNameHelpers";
import { Statement } from "../statement";
import { ClassLikeDeclarationBase } from "./base";
import { ConstructorDeclaration } from "./ConstructorDeclaration";
import { GetAccessorDeclaration } from "./GetAccessorDeclaration";
import { MethodDeclaration } from "./MethodDeclaration";
import { PropertyDeclaration } from "./PropertyDeclaration";
import { SetAccessorDeclaration } from "./SetAccessorDeclaration";

const createBase = <T extends typeof Statement>(ctor: T) =>
  ModuleChildableNode(AmbientableNode(ExportableNode(
    ClassLikeDeclarationBase(ctor),
  )));
export const ClassDeclarationBase = createBase(Statement);
export class ClassDeclaration extends ClassDeclarationBase<ts.ClassDeclaration> {
  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   */
  set(structure: Partial<ClassDeclarationStructure>) {
    callBaseSet(ClassDeclarationBase.prototype, this, structure);

    if (structure.extends != null)
      this.setExtends(structure.extends);
    else if (structure.hasOwnProperty(nameof(structure, "extends")))
      this.removeExtends();

    removeMembersForSet(this, structure);

    if (structure.indexSignatures != null)
      this.addIndexSignatures(structure.indexSignatures);
    if (structure.ctors != null)
      this.addConstructors(structure.ctors);
    if (structure.staticBlocks != null)
      this.addStaticBlocks(structure.staticBlocks);
    if (structure.properties != null)
      this.addProperties(structure.properties);
    if (structure.getAccessors != null)
      this.addGetAccessors(structure.getAccessors);
    if (structure.setAccessors != null)
      this.addSetAccessors(structure.setAccessors);
    if (structure.methods != null)
      this.addMethods(structure.methods);

    return this;
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): ClassDeclarationStructure {
    const getExtends = this.getExtends();
    const isAmbient = this.isAmbient();
    const ctors: ConstructorDeclarationStructure[] = [];
    const staticBlocks: ClassStaticBlockDeclarationStructure[] = [];
    const methods: MethodDeclarationStructure[] = [];
    const properties: PropertyDeclarationStructure[] = [];
    const getAccessors: GetAccessorDeclarationStructure[] = [];
    const setAccessors: SetAccessorDeclarationStructure[] = [];
    const indexSignatures: IndexSignatureDeclarationStructure[] = [];

    const members = this.compilerNode.members;
    const sourceFile = this._sourceFile.compilerNode;
    const overloadInfo = collectClassMemberOverloads(members, sourceFile);
    for (let i = 0; i < members.length; i++) {
      const member = members[i];
      switch (member.kind) {
        case SyntaxKind.Constructor: {
          const ctorCompiler = member as ts.ConstructorDeclaration;
          if (ctorCompiler.body != null) {
            const overloads = overloadInfo == null || overloadInfo.ctorOverloads.length === 0
              ? []
              : overloadInfo.ctorOverloads.map(o => this._getNodeFromCompilerNode(o));
            ctors.push(this._getNodeFromCompilerNode(ctorCompiler)._getStructureWithOverloads(overloads));
          } else if (isAmbient) {
            const ctorNode = this._getNodeFromCompilerNode(ctorCompiler);
            ctors.push(
              (overloadInfo?.hasCtorImpl
                ? ctorNode._getOverloadStructure()
                : ctorNode._getStructureWithOverloads(undefined)) as ConstructorDeclarationStructure,
            );
          }
          break;
        }
        case SyntaxKind.ClassStaticBlockDeclaration:
          staticBlocks.push(this._getNodeFromCompilerNode(member as ts.ClassStaticBlockDeclaration).getStructure() as ClassStaticBlockDeclarationStructure);
          break;
        case SyntaxKind.MethodDeclaration: {
          const methodCompiler = member as ts.MethodDeclaration;
          if (methodCompiler.body != null) {
            let overloads: MethodDeclaration[];
            if (overloadInfo == null)
              overloads = [];
            else {
              const map = hasCompilerModifier(methodCompiler, SyntaxKind.StaticKeyword) ? overloadInfo.staticMethods : overloadInfo.instanceMethods;
              const group = map.get(getCompilerNodeText(methodCompiler.name, sourceFile));
              overloads = group != null && group.overloads.length > 0
                ? group.overloads.map(o => this._getNodeFromCompilerNode(o))
                : [];
            }
            methods.push(this._getNodeFromCompilerNode(methodCompiler)._getStructureWithOverloads(overloads));
          } else if (isAmbient || hasCompilerModifier(methodCompiler, SyntaxKind.AbstractKeyword)) {
            const methodNode = this._getNodeFromCompilerNode(methodCompiler);
            const map = overloadInfo == null
              ? undefined
              : (hasCompilerModifier(methodCompiler, SyntaxKind.StaticKeyword) ? overloadInfo.staticMethods : overloadInfo.instanceMethods);
            const hasImpl = map?.get(getCompilerNodeText(methodCompiler.name, sourceFile))?.hasImpl ?? false;
            methods.push(
              (hasImpl ? methodNode._getOverloadStructure() : methodNode._getStructureWithOverloads(undefined)) as MethodDeclarationStructure,
            );
          }
          break;
        }
        case SyntaxKind.PropertyDeclaration:
          properties.push(this._getNodeFromCompilerNode(member as ts.PropertyDeclaration).getStructure());
          break;
        case SyntaxKind.GetAccessor:
          getAccessors.push(this._getNodeFromCompilerNode(member as ts.GetAccessorDeclaration).getStructure());
          break;
        case SyntaxKind.SetAccessor:
          setAccessors.push(this._getNodeFromCompilerNode(member as ts.SetAccessorDeclaration).getStructure());
          break;
        case SyntaxKind.IndexSignature:
          indexSignatures.push(this._getNodeFromCompilerNode(member as ts.IndexSignatureDeclaration).getStructure());
          break;
      }
    }

    return callBaseGetStructure<ClassDeclarationSpecificStructure & ClassLikeDeclarationBaseSpecificStructure>(ClassDeclarationBase.prototype, this, {
      kind: StructureKind.Class,
      ctors,
      staticBlocks,
      methods,
      properties,
      extends: getExtends ? getExtends.getText() : undefined,
      getAccessors,
      setAccessors,
      indexSignatures,
    }) as any as ClassDeclarationStructure;
  }

  /**
   * Extracts an interface declaration structure from the class.
   * @param name - Name of the interface. Falls back to the same name as the class and then the filepath's base name.
   */
  extractInterface(name?: string): InterfaceDeclarationStructure {
    const { constructors, properties, methods, accessors } = getExtractedClassDetails(this, false);
    const extractedProperties: PropertySignatureStructure[] = [];

    for (let i = 0; i < constructors.length; i++) {
      const ctor = constructors[i];
      const params = ctor.getParameters();
      let paramJsDocComments: Map<string, string> | undefined;
      for (let j = 0; j < params.length; j++) {
        const p = params[j];
        if (!p.isParameterProperty())
          continue;
        const paramName = p.getName();
        if (paramName == null || p.getScope() !== Scope.Public)
          continue;
        paramJsDocComments ??= getParamJsDocComments(ctor);
        const jsDocComment = paramJsDocComments.get(paramName);
        extractedProperties.push({
          kind: StructureKind.PropertySignature,
          docs: jsDocComment == null ? [] : [{ kind: StructureKind.JSDoc, description: jsDocComment }] as JSDocStructure[],
          name: paramName,
          type: p.getType().getText(p),
          hasQuestionToken: p.hasQuestionToken(),
          isReadonly: p.isReadonly(),
        });
      }
    }
    for (let i = 0; i < properties.length; i++)
      extractedProperties.push(getExtractedInterfacePropertyStructure(properties[i]));
    for (let i = 0; i < accessors.length; i++)
      extractedProperties.push(getExtractedInterfaceAccessorStructure(accessors[i]));

    return {
      kind: StructureKind.Interface,
      name: getDefaultExtractedName(name, this),
      docs: this.getJsDocs().map(d => d.getStructure()),
      typeParameters: this.getTypeParameters().map(p => p.getStructure()),
      properties: extractedProperties,
      methods: methods.map(getExtractedInterfaceMethodStructure),
    };
  }

  /**
   * Extracts an interface declaration structure from the static part of the class.
   * @param name - Name of the interface.
   */
  extractStaticInterface(name: string): InterfaceDeclarationStructure {
    const { constructors, properties, methods, accessors } = getExtractedClassDetails(this, true);
    const instanceName = getDefaultExtractedName(undefined, this);
    const extractedProperties: PropertySignatureStructure[] = [];
    for (let i = 0; i < properties.length; i++)
      extractedProperties.push(getExtractedInterfacePropertyStructure(properties[i]));
    for (let i = 0; i < accessors.length; i++)
      extractedProperties.push(getExtractedInterfaceAccessorStructure(accessors[i]));

    return {
      kind: StructureKind.Interface,
      name,
      properties: extractedProperties,
      methods: methods.map(getExtractedInterfaceMethodStructure),
      constructSignatures: constructors.map(c => ({
        kind: StructureKind.ConstructSignature as StructureKind.ConstructSignature,
        docs: c.getJsDocs().map(d => d.getStructure()),
        parameters: c.getParameters().map(p => ({
          ...getExtractedInterfaceParameterStructure(p),
          scope: undefined,
          isReadonly: false,
        })),
        returnType: instanceName,
      })),
    };
  }
}

const INVALID_IDENTIFIER_CHARS_REGEX = /[^a-zA-Z0-9_$]/g;

interface MethodOverloadGroup {
  hasImpl: boolean;
  overloads: ts.MethodDeclaration[];
}

interface ClassMemberOverloadInfo {
  hasCtorImpl: boolean;
  ctorOverloads: ts.ConstructorDeclaration[];
  instanceMethods: Map<string, MethodOverloadGroup>;
  staticMethods: Map<string, MethodOverloadGroup>;
}

function collectClassMemberOverloads(
  members: ts.NodeArray<ts.ClassElement>,
  sourceFile: ts.SourceFile,
): ClassMemberOverloadInfo | undefined {
  let hasBodyless = false;
  for (let i = 0; i < members.length; i++) {
    const member = members[i];
    if (
      (member.kind === SyntaxKind.MethodDeclaration && (member as ts.MethodDeclaration).body == null)
      || (member.kind === SyntaxKind.Constructor && (member as ts.ConstructorDeclaration).body == null)
    ) {
      hasBodyless = true;
      break;
    }
  }
  if (!hasBodyless)
    return undefined;

  let hasCtorImpl = false;
  const ctorOverloads: ts.ConstructorDeclaration[] = [];
  const instanceMethods = new Map<string, MethodOverloadGroup>();
  const staticMethods = new Map<string, MethodOverloadGroup>();

  for (let i = 0; i < members.length; i++) {
    const member = members[i];
    if (member.kind === SyntaxKind.Constructor) {
      const ctor = member as ts.ConstructorDeclaration;
      if (ctor.body != null)
        hasCtorImpl = true;
      else
        ctorOverloads.push(ctor);
    } else if (member.kind === SyntaxKind.MethodDeclaration) {
      const method = member as ts.MethodDeclaration;
      const map = hasCompilerModifier(method, SyntaxKind.StaticKeyword) ? staticMethods : instanceMethods;
      const name = getCompilerNodeText(method.name, sourceFile);
      let group = map.get(name);
      if (group == null) {
        group = { hasImpl: false, overloads: [] };
        map.set(name, group);
      }
      if (method.body != null)
        group.hasImpl = true;
      else
        group.overloads.push(method);
    }
  }

  return { hasCtorImpl, ctorOverloads, instanceMethods, staticMethods };
}

function removeMembersForSet(classDec: ClassDeclaration, structure: Partial<ClassDeclarationStructure>) {
  const removeIndexSignatures = structure.indexSignatures != null;
  const removeCtors = structure.ctors != null;
  const removeStaticBlocks = structure.staticBlocks != null;
  const removeProperties = structure.properties != null;
  const removeGetAccessors = structure.getAccessors != null;
  const removeSetAccessors = structure.setAccessors != null;
  const removeMethods = structure.methods != null;

  if (!removeIndexSignatures && !removeCtors && !removeStaticBlocks && !removeProperties && !removeGetAccessors && !removeSetAccessors && !removeMethods)
    return;

  const compilerMembers = classDec.compilerNode.members;
  if (compilerMembers.length === 0)
    return;

  const isAmbient = classDec.isAmbient();
  const sourceFile = classDec._sourceFile.compilerNode;
  const overloadInfo = (removeCtors || removeMethods) && !isAmbient ? collectClassMemberOverloads(compilerMembers, sourceFile) : undefined;
  const toRemove = new Set<ts.Node>();

  for (let i = 0; i < compilerMembers.length; i++) {
    const member = compilerMembers[i];
    switch (member.kind) {
      case SyntaxKind.IndexSignature:
        if (removeIndexSignatures)
          toRemove.add(member);
        break;
      case SyntaxKind.Constructor:
        if (removeCtors && (isAmbient || (member as ts.ConstructorDeclaration).body != null || overloadInfo?.hasCtorImpl))
          toRemove.add(member);
        break;
      case SyntaxKind.ClassStaticBlockDeclaration:
        if (removeStaticBlocks)
          toRemove.add(member);
        break;
      case SyntaxKind.PropertyDeclaration:
        if (removeProperties)
          toRemove.add(member);
        break;
      case SyntaxKind.GetAccessor:
        if (removeGetAccessors)
          toRemove.add(member);
        break;
      case SyntaxKind.SetAccessor:
        if (removeSetAccessors)
          toRemove.add(member);
        break;
      case SyntaxKind.MethodDeclaration:
        if (removeMethods) {
          const method = member as ts.MethodDeclaration;
          if (isAmbient || method.body != null || hasCompilerModifier(method, SyntaxKind.AbstractKeyword))
            toRemove.add(member);
          else if (overloadInfo != null) {
            const map = hasCompilerModifier(method, SyntaxKind.StaticKeyword) ? overloadInfo.staticMethods : overloadInfo.instanceMethods;
            if (map.get(getCompilerNodeText(method.name, sourceFile))?.hasImpl)
              toRemove.add(member);
          }
        }
        break;
    }
  }

  if (toRemove.size === 0)
    return;

  const syntaxList = classDec.getChildSyntaxListOrThrow();
  const children = syntaxList._getCompilerChildren();
  const runs: Node[][] = [];
  let currentRun: Node[] = [];

  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (toRemove.has(child))
      currentRun.push(classDec._getNodeFromCompilerNode(child));
    else if (currentRun.length > 0) {
      runs.push(currentRun);
      currentRun = [];
    }
  }
  if (currentRun.length > 0)
    runs.push(currentRun);

  for (let i = runs.length - 1; i >= 0; i--)
    removeClassMembers(runs[i]);
}

function getParamJsDocComments(ctor: ConstructorDeclaration): Map<string, string> {
  const map = new Map<string, string>();
  const jsDocs = ctor.getJsDocs();
  for (let i = 0; i < jsDocs.length; i++) {
    const tags = jsDocs[i].getTags();
    for (let j = 0; j < tags.length; j++) {
      const tag = tags[j];
      if (Node.isJSDocParameterTag(tag) && tag.getTagName() === "param" && tag.getComment() != null) {
        const name = tag.getName();
        if (!map.has(name))
          map.set(name, tag.getCommentText()!.trim());
      }
    }
  }
  return map;
}

function getExtractedClassDetails(classDec: ClassDeclaration, isStatic: boolean) {
  const members = classDec.compilerNode.members;
  const sourceFile = classDec._sourceFile.compilerNode;
  const isAmbient = classDec.isAmbient();
  const overloadInfo = collectClassMemberOverloads(members, sourceFile);

  const constructors: ConstructorDeclaration[] = [];
  const properties: PropertyDeclaration[] = [];
  const methods: MethodDeclaration[] = [];
  const getAccessors: GetAccessorDeclaration[] = [];
  const setAccessors: SetAccessorDeclaration[] = [];

  for (let i = 0; i < members.length; i++) {
    const member = members[i];
    switch (member.kind) {
      case SyntaxKind.Constructor: {
        const ctor = member as ts.ConstructorDeclaration;
        if (ctor.body != null || isAmbient) {
          if (overloadInfo != null && overloadInfo.ctorOverloads.length > 0) {
            for (let j = 0; j < overloadInfo.ctorOverloads.length; j++)
              constructors.push(classDec._getNodeFromCompilerNode(overloadInfo.ctorOverloads[j]));
          } else {
            constructors.push(classDec._getNodeFromCompilerNode(ctor));
          }
        }
        break;
      }
      case SyntaxKind.PropertyDeclaration: {
        const prop = member as ts.PropertyDeclaration;
        if (isExtractableCompilerMember(prop, isStatic))
          properties.push(classDec._getNodeFromCompilerNode(prop));
        break;
      }
      case SyntaxKind.MethodDeclaration: {
        const method = member as ts.MethodDeclaration;
        if (method.body == null && !isAmbient && !hasCompilerModifier(method, SyntaxKind.AbstractKeyword))
          break;
        if (!isExtractableCompilerMember(method, isStatic))
          break;
        const map = overloadInfo == null ? undefined : (isStatic ? overloadInfo.staticMethods : overloadInfo.instanceMethods);
        const overloads = map?.get(getCompilerNodeText(method.name, sourceFile))?.overloads;
        if (overloads != null && overloads.length > 0) {
          for (let j = 0; j < overloads.length; j++)
            methods.push(classDec._getNodeFromCompilerNode(overloads[j]));
        } else {
          methods.push(classDec._getNodeFromCompilerNode(method));
        }
        break;
      }
      case SyntaxKind.GetAccessor: {
        const accessor = member as ts.GetAccessorDeclaration;
        if (isExtractableCompilerMember(accessor, isStatic))
          getAccessors.push(classDec._getNodeFromCompilerNode(accessor));
        break;
      }
      case SyntaxKind.SetAccessor: {
        const accessor = member as ts.SetAccessorDeclaration;
        if (isExtractableCompilerMember(accessor, isStatic))
          setAccessors.push(classDec._getNodeFromCompilerNode(accessor));
        break;
      }
    }
  }

  type GetOrSetArray = (GetAccessorDeclaration | SetAccessorDeclaration)[];
  const accessorGroups = new KeyValueCache<string, GetOrSetArray>();
  for (let i = 0; i < getAccessors.length; i++)
    accessorGroups.getOrCreate<GetOrSetArray>(getAccessors[i].getName(), () => []).push(getAccessors[i]);
  for (let i = 0; i < setAccessors.length; i++)
    accessorGroups.getOrCreate<GetOrSetArray>(setAccessors[i].getName(), () => []).push(setAccessors[i]);

  return { constructors, properties, methods, accessors: accessorGroups.getValuesAsArray() };
}

function isExtractableCompilerMember(
  member: ts.PropertyDeclaration | ts.MethodDeclaration | ts.GetAccessorDeclaration | ts.SetAccessorDeclaration,
  isStatic: boolean,
): boolean {
  if (member.name.kind === SyntaxKind.PrivateIdentifier)
    return false;
  const modifiers = member.modifiers;
  let memberIsStatic = false;
  if (modifiers != null) {
    for (let i = 0; i < modifiers.length; i++) {
      const kind = modifiers[i].kind;
      if (kind === SyntaxKind.PrivateKeyword || kind === SyntaxKind.ProtectedKeyword)
        return false;
      if (kind === SyntaxKind.StaticKeyword)
        memberIsStatic = true;
    }
  }
  return memberIsStatic === isStatic;
}

function getDefaultExtractedName(name: string | undefined, classDec: ClassDeclaration) {
  name = StringUtils.isNullOrWhitespace(name) ? undefined : name;
  return name || classDec.getName() || classDec.getSourceFile().getBaseNameWithoutExtension().replace(INVALID_IDENTIFIER_CHARS_REGEX, "");
}

function getExtractedInterfacePropertyStructure(prop: PropertyDeclaration): PropertySignatureStructure {
  return {
    kind: StructureKind.PropertySignature,
    docs: prop.getJsDocs().map(d => d.getStructure()),
    name: prop.getName()!,
    type: prop.getType().getText(prop),
    hasQuestionToken: prop.hasQuestionToken(),
    isReadonly: prop.isReadonly(),
  };
}

function getExtractedInterfaceAccessorStructure(getAndSet: (GetAccessorDeclaration | SetAccessorDeclaration)[]): PropertySignatureStructure {
  return {
    kind: StructureKind.PropertySignature,
    docs: getAndSet[0].getJsDocs().map(d => d.getStructure()),
    name: getAndSet[0].getName(),
    type: getAndSet[0].getType().getText(getAndSet[0]),
    hasQuestionToken: false,
    isReadonly: getAndSet.every(Node.isGetAccessorDeclaration),
  };
}

function getExtractedInterfaceMethodStructure(method: MethodDeclaration): MethodSignatureStructure {
  return {
    kind: StructureKind.MethodSignature,
    docs: method.getJsDocs().map(d => d.getStructure()),
    name: method.getName(),
    hasQuestionToken: method.hasQuestionToken(),
    returnType: method.getReturnType().getText(method),
    parameters: method.getParameters().map(getExtractedInterfaceParameterStructure),
    typeParameters: method.getTypeParameters().map(p => p.getStructure()),
  };
}

function getExtractedInterfaceParameterStructure(param: ParameterDeclaration): ParameterDeclarationStructure {
  return {
    ...param.getStructure(),
    decorators: [],
  };
}
