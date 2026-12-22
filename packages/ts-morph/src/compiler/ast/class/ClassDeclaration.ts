import { KeyValueCache, nameof, StringUtils, SyntaxKind, ts } from "@ts-morph/common";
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
import { hasCompilerModifier } from "../name/helpers/compilerNodeNameHelpers";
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

    if (structure.indexSignatures != null) {
      this.getIndexSignatures().forEach(i => i.remove());
      this.addIndexSignatures(structure.indexSignatures);
    }
    if (structure.ctors != null) {
      this.getConstructors().forEach(c => c.remove());
      this.addConstructors(structure.ctors);
    }
    if (structure.staticBlocks != null) {
      this.getStaticBlocks().forEach(c => c.remove());
      this.addStaticBlocks(structure.staticBlocks);
    }
    if (structure.properties != null) {
      this.getProperties().forEach(p => p.remove());
      this.addProperties(structure.properties);
    }
    if (structure.getAccessors != null) {
      this.getGetAccessors().forEach(a => a.remove());
      this.addGetAccessors(structure.getAccessors);
    }
    if (structure.setAccessors != null) {
      this.getSetAccessors().forEach(a => a.remove());
      this.addSetAccessors(structure.setAccessors);
    }
    if (structure.methods != null) {
      this.getMethods().forEach(m => m.remove());
      this.addMethods(structure.methods);
    }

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
    for (let i = 0; i < members.length; i++) {
      const member = members[i];
      switch (member.kind) {
        case SyntaxKind.Constructor:
          if (isAmbient || (member as ts.ConstructorDeclaration).body != null)
            ctors.push(this._getNodeFromCompilerNode(member as ts.ConstructorDeclaration).getStructure() as ConstructorDeclarationStructure);
          break;
        case SyntaxKind.ClassStaticBlockDeclaration:
          staticBlocks.push(this._getNodeFromCompilerNode(member as ts.ClassStaticBlockDeclaration).getStructure() as ClassStaticBlockDeclarationStructure);
          break;
        case SyntaxKind.MethodDeclaration:
          if (isAmbient || (member as ts.MethodDeclaration).body != null || hasCompilerModifier(member, SyntaxKind.AbstractKeyword))
            methods.push(this._getNodeFromCompilerNode(member as ts.MethodDeclaration).getStructure() as MethodDeclarationStructure);
          break;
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
      for (let j = 0; j < params.length; j++) {
        const p = params[j];
        if (!p.isParameterProperty())
          continue;
        const paramName = p.getName();
        if (paramName == null || p.getScope() !== Scope.Public)
          continue;
        const jsDocComment = getParamJsDocComment(ctor, paramName);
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

function getParamJsDocComment(ctor: ConstructorDeclaration, paramName: string): string | undefined {
  for (const jsDoc of ctor.getJsDocs()) {
    for (const tag of jsDoc.getTags()) {
      if (Node.isJSDocParameterTag(tag) && tag.getTagName() === "param" && tag.getName() === paramName && tag.getComment() != null)
        return tag.getCommentText()!.trim();
    }
  }
  return undefined;
}

function getExtractedClassDetails(classDec: ClassDeclaration, isStatic: boolean) {
  const constructors: ConstructorDeclaration[] = [];
  for (const c of classDec.getConstructors()) {
    const overloads = c.getOverloads();
    if (overloads.length > 0)
      constructors.push(...overloads);
    else
      constructors.push(c);
  }

  const properties: PropertyDeclaration[] = [];
  for (const prop of classDec.getProperties()) {
    if (isExtractableMember(prop))
      properties.push(prop);
  }

  const methods: MethodDeclaration[] = [];
  for (const m of classDec.getMethods()) {
    if (!isExtractableMember(m))
      continue;
    const overloads = m.getOverloads();
    if (overloads.length > 0)
      methods.push(...overloads);
    else
      methods.push(m);
  }

  return { constructors, properties, methods, accessors: getAccessors() };

  function isExtractableMember(member: PropertyDeclaration | MethodDeclaration | GetAccessorDeclaration | SetAccessorDeclaration) {
    return member.isStatic() === isStatic
      && member.getScope() === Scope.Public
      && member.compilerNode.name.kind !== SyntaxKind.PrivateIdentifier;
  }

  function getAccessors() {
    type GetOrSetArray = (GetAccessorDeclaration | SetAccessorDeclaration)[];
    const result = new KeyValueCache<string, GetOrSetArray>();

    for (const accessor of classDec.getGetAccessors()) {
      if (isExtractableMember(accessor))
        result.getOrCreate<GetOrSetArray>(accessor.getName(), () => []).push(accessor);
    }
    for (const accessor of classDec.getSetAccessors()) {
      if (isExtractableMember(accessor))
        result.getOrCreate<GetOrSetArray>(accessor.getName(), () => []).push(accessor);
    }

    return result.getValuesAsArray();
  }
}

function getDefaultExtractedName(name: string | undefined, classDec: ClassDeclaration) {
  name = StringUtils.isNullOrWhitespace(name) ? undefined : name;
  return name || classDec.getName() || classDec.getSourceFile().getBaseNameWithoutExtension().replace(/[^a-zA-Z0-9_$]/g, "");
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
