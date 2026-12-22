/**
 * Code generation: Create Node Type Guards
 * ------------------------------------------
 * This code creates the static methods found on Node.
 *
 * It is far easier to have this created and maintained by code generation.
 *
 * Benefits:
 * 1. Lowers the chance of a mistake in maintenance.
 * 2. Generated code doesn't require unit tests because it's very low risk for being wrong.
 * 3. Forward support: Features we add in the future will be auto-implemented.
 * ------------------------------------------
 */
import { tsMorph } from "../deps.ts";
import { Mixin, TsInspector, TsMorphInspector, WrappedNode } from "../inspectors/mod.ts";
import { baseWrapperNames, getWrappedNodeType } from "./createKindToNodeMappings.ts";

// todo: this should be cleaned up as it's a mess

interface MethodInfo {
  name: string;
  wrapperName: string;
  syntaxKinds: string[];
  isMixin: boolean;
}

export function createNodeTypeGuards(inspector: TsMorphInspector, tsInspector: TsInspector) {
  const file = inspector.getProject().getSourceFileOrThrow("./src/compiler/ast/common/Node.ts");
  const nodeClass = file.getClassOrThrow("Node");
  const kindToWrapperMappings = inspector.getKindToWrapperMappings();
  const implementedNodeNames = inspector.getImplementedKindToNodeMappingsNames();

  // remove all the static methods/properties that start with "is"
  [
    ...nodeClass.getStaticMethods(),
    ...nodeClass.getStaticProperties(),
  ].filter(m => m.getName().startsWith("is")).forEach(m => m.remove());

  createIs();
  createIsNode();
  createIsCommentMethods();

  const methodInfos = getMethodInfos();
  const methodsAndProperties: Array<tsMorph.MethodDeclarationStructure | tsMorph.PropertyDeclarationStructure> = [];
  methodInfos.filter(n => isAllowedClass(n.name.replace(/^is/, ""))).forEach(method => {
    const description = `Gets if the node is ${(method.name[0] === "A" || method.name[0] === "E") ? "an" : "a"} ${method.name}.`;
    const common = {
      name: `is${method.name.endsWith("TypeNode") ? method.name : method.name.replace(/Node$/, "")}`,
      isStatic: true,
    };
    const isImplementedNodeName = implementedNodeNames.has(method.name);
    const hasSingleSyntaxKind = method.syntaxKinds.length == 1;
    if (isImplementedNodeName && !method.isMixin && hasSingleSyntaxKind) {
      const propertyStructure: tsMorph.PropertyDeclarationStructure = {
        ...common,
        kind: tsMorph.StructureKind.Property,
        docs: [{ description }],
        initializer: `createKindGuard(SyntaxKind.${method.name})`,
        type: `(node: compiler.Node | undefined) => node is ${getNodeType(method)}`,
        isReadonly: true,
      };
      methodsAndProperties.push(propertyStructure);
    } else {
      const methodStructure: tsMorph.MethodDeclarationStructure = {
        ...common,
        kind: tsMorph.StructureKind.Method,
        docs: [{
          description,
        }],
        typeParameters: method.isMixin ? [{ name: "T", constraint: "compiler.Node" }] : [],
        parameters: [{ name: "node", type: method.isMixin ? "T | undefined" : "compiler.Node | undefined" }],
        returnType: `node is ${getNodeType(method)}`,
        statements: writer => {
          if (method.syntaxKinds.length === 0)
            throw new Error(`For some reason ${method.name} had no syntax kinds.`);

          // keyword types do not have TypeNode wrapper subclasses,
          // and VoidKeyword also appears as the operator token of a VoidExpression;
          // all comment container nodes implement ChildOrderableNode
          const fallback = method.name === "TypeNode"
            ? "node != null && ts.isTypeNode(node.compilerNode) && node.compilerNode.parent?.kind !== SyntaxKind.VoidExpression"
            : method.name === "ChildOrderableNode"
            ? "Node.isCommentNode(node)"
            : undefined;
          writeSyntaxKinds(writer, method.syntaxKinds, fallback);
        },
      };
      methodsAndProperties.push(methodStructure);
    }
  });

  for (const methodOrProp of methodsAndProperties) {
    if (methodOrProp.kind == tsMorph.StructureKind.Method)
      nodeClass.addMethod(methodOrProp);
    else if (methodOrProp.kind == tsMorph.StructureKind.Property)
      nodeClass.addProperty(methodOrProp);
    else
      throw new Error(`Expected only properties and methods.`);
  }
  nodeClass.forgetDescendants();
  updateHasStructure();

  function getNodeType(method: MethodInfo) {
    if (!method.isMixin && method.syntaxKinds.length === 1 && method.name !== method.wrapperName)
      return getWrappedNodeType(tsInspector, method.wrapperName, method.syntaxKinds[0]);
    return `compiler.${method.wrapperName}` + (method.isMixin ? ` & compiler.${method.name}ExtensionType & T` : "");
  }

  function getMethodInfos() {
    const methodInfos = new Map<string, MethodInfo>();
    const wrappedNodes = inspector.getWrappedNodes();
    const wrappedNodesByName = new Map(wrappedNodes.map(n => [n.getName(), n]));
    // ts AST interfaces with multiple base classes that JS single inheritance cannot represent directly
    const additionalBaseNames = new Map<string, ReadonlyArray<string>>([
      ["ExpressionWithTypeArguments", ["NodeWithTypeArguments"]],
    ]);

    for (const node of wrappedNodes) {
      // todo: what is going on here? Why does this need to be filled
      getMethodInfoForNode(node); // fill this
      const nodeBase = node.getBase();
      if (nodeBase != null)
        fillBase(node, nodeBase);
      for (const additionalBaseName of additionalBaseNames.get(node.getName()) ?? []) {
        const additionalBase = wrappedNodesByName.get(additionalBaseName);
        if (additionalBase == null)
          throw new Error(`Could not find additional base '${additionalBaseName}' for '${node.getName()}'.`);
        fillBase(node, additionalBase);
      }
      fillMixinable(node, node);
    }

    for (const kindToWrapperMapping of kindToWrapperMappings.filter(v => baseWrapperNames.has(v.wrapperName))) {
      for (const syntaxKindName of kindToWrapperMapping.syntaxKindNames) {
        methodInfos.set(syntaxKindName, {
          name: syntaxKindName,
          wrapperName: kindToWrapperMapping.wrapperName,
          syntaxKinds: [syntaxKindName],
          isMixin: false,
        });
      }
    }

    return Array.from(methodInfos.values()).sort((a, b) => a.name.localeCompare(b.name, "en-us-u-kf-upper"));

    function fillBase(node: WrappedNode, nodeBase: WrappedNode) {
      if (!isAllowedName(nodeBase.getName()))
        return;
      const nodeBaseBase = nodeBase.getBase();
      if (nodeBaseBase != null)
        fillBase(node, nodeBaseBase);
      const methodInfo = getMethodInfoForNode(nodeBase);
      addSyntaxKinds(methodInfo, getSyntaxKindsForName(node.getName()));
      fillMixinable(node, nodeBase);
    }

    function fillMixinable(node: WrappedNode, mixinable: WrappedNode | Mixin) {
      for (const mixin of mixinable.getMixins()) {
        if (!isAllowedName(mixin.getName()))
          continue;
        addSyntaxKinds(getMethodInfoForMixin(mixin), getSyntaxKindsForName(node.getName()));
        fillMixinable(node, mixin);
      }
    }

    function addSyntaxKinds(methodInfo: MethodInfo, syntaxKinds: ReadonlyArray<string>) {
      for (const syntaxKind of syntaxKinds) {
        if (!methodInfo.syntaxKinds.includes(syntaxKind))
          methodInfo.syntaxKinds.push(syntaxKind);
      }
    }

    function getMethodInfoForNode(node: WrappedNode) {
      const nodeName = node.getName();
      if (methodInfos.has(nodeName))
        return methodInfos.get(nodeName)!;
      const methodInfo: MethodInfo = {
        name: nodeName,
        wrapperName: nodeName,
        syntaxKinds: [...getSyntaxKindsForName(nodeName)],
        isMixin: false,
      };
      methodInfos.set(nodeName, methodInfo);
      return methodInfo;
    }

    function getMethodInfoForMixin(mixin: Mixin) {
      const mixinName = mixin.getName();
      if (methodInfos.has(mixinName))
        return methodInfos.get(mixinName)!;
      const methodInfo: MethodInfo = {
        name: mixinName,
        wrapperName: mixinName,
        syntaxKinds: [],
        isMixin: true,
      };
      methodInfos.set(mixinName, methodInfo);
      return methodInfo;
    }

    function getSyntaxKindsForName(name: string) {
      const kindToWrapperVM = kindToWrapperMappings.find(n => n.wrapperName === name);
      return kindToWrapperVM?.syntaxKindNames ?? ([] as string[]);
    }
  }

  function updateHasStructure() {
    nodeClass.getStaticMethod("_hasStructure")?.remove();

    const syntaxKinds = new Set<string>();
    for (const node of inspector.getWrappedNodes()) {
      const getStructureMethod = node.getMethod("getStructure");
      if (getStructureMethod == null)
        continue;

      const returnType = getStructureMethod.getReturnType();
      const returnTypes = returnType.isUnion() ? returnType.getUnionTypes() : [returnType];
      // exclude helper structures without a StructureKind (ex. JsxNamespacedNameStructure)
      if (returnTypes.length === 0 || !returnTypes.every(t => t.getProperty("kind") != null))
        continue;

      const methodInfo = methodInfos.find(m => !m.isMixin && m.name === node.getName());
      if (methodInfo == null || methodInfo.syntaxKinds.length === 0)
        throw new Error(`Could not find syntax kinds for ${node.getName()}`);
      for (const syntaxKind of methodInfo.syntaxKinds)
        syntaxKinds.add(syntaxKind);
    }

    const sortedSyntaxKinds = Array.from(syntaxKinds).sort((a, b) => a.localeCompare(b, "en-us-u-kf-upper"));
    nodeClass.getStaticMethodOrThrow("hasStructure").setBodyText(writer => {
      writer.writeLine("// automatically generated: run `deno task code-generate` to update");
      writeSyntaxKinds(writer, sortedSyntaxKinds);
    });
  }

  // todo: remove these from the code generation and instead add some kind of tag to them
  // so they aren't deleted (maybe in the function body as a comment)

  function createIs() {
    nodeClass.addMethod({
      docs: [`Creates a type guard for syntax kinds.`],
      isStatic: true,
      name: "is",
      typeParameters: [
        { name: `TKind`, constraint: `keyof KindToNodeMappings` },
      ],
      parameters: [{ name: `kind`, type: `TKind` }],
      returnType: `(node: compiler.Node | undefined) => node is KindToNodeMappings[TKind]`,
      statements: writer =>
        writer.write(`return (node: compiler.Node | undefined): node is KindToNodeMappings[TKind] => `).inlineBlock(() => {
          writer.writeLine(`return node?.getKind() == kind;`);
        }).write(";"),
    });
  }

  function createIsNode() {
    nodeClass.addMethod({
      docs: ["Gets if the provided value is a Node."],
      isStatic: true,
      name: "isNode",
      returnType: `value is compiler.Node`,
      parameters: [{ name: "value", type: "unknown" }],
      statements: writer => {
        writer.writeLine("return value != null && (value as any).compilerNode != null;");
      },
    });
  }

  function createIsCommentMethods() {
    const commentMethods: tsMorph.OptionalKind<tsMorph.MethodDeclarationStructure>[] = [{
      docs: ["Gets if the provided node is a CommentStatement."],
      isStatic: true,
      name: "isCommentStatement",
      returnType: `node is compiler.CommentStatement`,
      parameters: [{ name: "node", type: "compiler.Node | undefined" }],
      statements: writer => {
        writer.writeLine(`return (node?.compilerNode as compiler.CompilerCommentStatement)?._commentKind === compiler.CommentNodeKind.Statement;`);
      },
    }, {
      docs: ["Gets if the provided node is a CommentClassElement."],
      isStatic: true,
      name: "isCommentClassElement",
      returnType: `node is compiler.CommentClassElement`,
      parameters: [{ name: "node", type: "compiler.Node | undefined" }],
      statements: writer => {
        writer.writeLine(`return (node?.compilerNode as compiler.CompilerCommentClassElement)?._commentKind === compiler.CommentNodeKind.ClassElement;`);
      },
    }, {
      docs: ["Gets if the provided value is a CommentTypeElement."],
      isStatic: true,
      name: "isCommentTypeElement",
      returnType: `node is compiler.CommentTypeElement`,
      parameters: [{ name: "node", type: "compiler.Node | undefined" }],
      statements: writer => {
        writer.writeLine(`return (node?.compilerNode as compiler.CompilerCommentTypeElement)?._commentKind === compiler.CommentNodeKind.TypeElement;`);
      },
    }, {
      docs: ["Gets if the provided node is a CommentObjectLiteralElement."],
      isStatic: true,
      name: "isCommentObjectLiteralElement",
      returnType: `node is compiler.CommentObjectLiteralElement`,
      parameters: [{ name: "node", type: "compiler.Node | undefined" }],
      statements: writer =>
        writer.writeLine(
          `return (node?.compilerNode as compiler.CompilerCommentObjectLiteralElement)?._commentKind === compiler.CommentNodeKind.ObjectLiteralElement;`,
        ),
    }, {
      docs: ["Gets if the provided node is a CommentEnumMember."],
      isStatic: true,
      name: "isCommentEnumMember",
      returnType: `node is compiler.CommentEnumMember`,
      parameters: [{ name: "node", type: "compiler.Node | undefined" }],
      statements: writer =>
        writer.writeLine(
          `return (node?.compilerNode as compiler.CompilerCommentEnumMember)?._commentKind == compiler.CommentNodeKind.EnumMember;`,
        ),
    }];

    nodeClass.addMethods([{
      docs: ["Gets if the provided node is a comment node."],
      isStatic: true,
      name: "isCommentNode",
      returnType: `node is ${commentMethods.map(c => "compiler." + c.name.replace("is", "")).join(" | ")}`,
      parameters: [{ name: "node", type: "compiler.Node | undefined" }],
      statements: writer => {
        writer.writeLine("const kind = node?.getKind();");
        writer.writeLine(`return kind === SyntaxKind.SingleLineCommentTrivia || kind === SyntaxKind.MultiLineCommentTrivia;`);
      },
    }, ...commentMethods]);
  }
}

function writeSyntaxKinds(writer: tsMorph.CodeBlockWriter, kinds: string[], fallback = "false") {
  if (kinds.length === 1 && fallback === "false") {
    writer.writeLine(`return node?.getKind() === SyntaxKind.${kinds[0]};`);
    return;
  }

  writer.write("switch (node?.getKind())").block(() => {
    for (const syntaxKindName of kinds)
      writer.writeLine(`case SyntaxKind.${syntaxKindName}:`);
    writer.indent().write("return true;").newLine();
    writer.writeLine("default:")
      .indent().write(`return ${fallback};`).newLine();
  });
}

function isAllowedName(name: string) {
  if (name === "Node" || name.endsWith("Specific") || name.endsWith("SpecificBase"))
    return false;

  switch (name) {
    case "CommonIdentifierBase":
    case "ImportOrExportSpecifierBase":
      return false;
    default:
      return true;
  }
}

function isAllowedClass(name: string) {
  switch (name) {
    case "Node":
    case "FunctionOrConstructorTypeNodeBase":
    case "BaseExpressionedNode":
    case "CommentStatement":
    case "CommentClassElement":
    case "CommentTypeElement":
    case "CommentObjectLiteralElement":
    case "CommentEnumMember":
    // todo: should support these classes eventually (they probably need to be customly implemented)
    case "ObjectDestructuringAssignment":
    case "ArrayDestructuringAssignment":
    case "AssignmentExpression":
    case "SuperElementAccessExpression":
    case "SuperPropertyAccessExpression":
    case "SuperExpressionedNode":
    // ignore these for now because they're not implemented properly
    case "ClassElement":
    case "ObjectLiteralElement":
      return false;
    default:
      return true;
  }
}
