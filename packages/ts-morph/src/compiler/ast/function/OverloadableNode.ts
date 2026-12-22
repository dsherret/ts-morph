import { errors, SyntaxKind, ts } from "@ts-morph/common";
import { CodeBlockWriter } from "../../../codeBlockWriter";
import { getRangeWithoutCommentsFromArray, insertIntoParentTextRange, verifyAndGetIndex } from "../../../manipulation";
import { Structure } from "../../../structures";
import { Constructor } from "../../../types";
import { withStructureDefaults } from "../../../utils";
import { BodyableNode } from "../base";
import { Node } from "../common";
import { compilerNodeTextEquals, getCompilerNodeText, hasCompilerModifier } from "../name/helpers/compilerNodeNameHelpers";

export type OverloadableNodeExtensionType = Node & BodyableNode;

/**
 * Node that supports overloads.
 */
export interface OverloadableNode {
  /**
   * Gets all the overloads associated with this node.
   */
  getOverloads(): this[];
  /**
   * Gets the implementation or undefined if it doesn't exist.
   */
  getImplementation(): this | undefined;
  /**
   * Gets the implementation or throws if it doesn't exist.
   */
  getImplementationOrThrow(message?: string | (() => string)): this;
  /**
   * Gets if this is not the implementation.
   */
  isOverload(): boolean;
  /**
   * Gets if this is the implementation.
   */
  isImplementation(): boolean;
}

export function OverloadableNode<T extends Constructor<OverloadableNodeExtensionType>>(Base: T): Constructor<OverloadableNode> & T {
  return class extends Base implements OverloadableNode {
    getOverloads(): this[] {
      return getMatchingSiblings(this, false) as this[];
    }

    getImplementation(): this | undefined {
      if (this.isImplementation())
        return this;
      return findMatchingImplementation(this) as this | undefined;
    }

    getImplementationOrThrow(message?: string | (() => string)): this {
      return errors.throwIfNullOrUndefined(this.getImplementation(), message ?? "Expected to find a corresponding implementation for the overload.", this);
    }

    isOverload() {
      return !this.isImplementation();
    }

    isImplementation() {
      return (this.compilerNode as ts.FunctionLikeDeclaration).body != null;
    }
  };
}

function getMatchingSiblings(node: OverloadableNodeExtensionType & OverloadableNode, wantImplementation: boolean) {
  const compilerParent = getCompilerParentOrThrow(node);
  const kind = node.compilerNode.kind;
  const sourceFile = node._sourceFile.compilerNode;
  const compilerName = (node.compilerNode as { name?: ts.PropertyName }).name;
  const name = compilerName != null ? getCompilerNodeText(compilerName, sourceFile) : undefined;
  const checkStatic = kind === SyntaxKind.MethodDeclaration;
  const isStatic = checkStatic && hasCompilerModifier(node.compilerNode, SyntaxKind.StaticKeyword);

  const result: (OverloadableNodeExtensionType & OverloadableNode)[] = [];
  const list = getDirectSiblingList(compilerParent);
  if (list != null) {
    for (let i = 0; i < list.length; i++) {
      const child = list[i];
      if (isMatchingOverloadSibling(child, kind, wantImplementation, name, checkStatic, isStatic, sourceFile))
        result.push(node._getNodeFromCompilerNode(child) as OverloadableNodeExtensionType & OverloadableNode);
    }
    return result;
  }

  compilerParent.forEachChild(child => {
    if (isMatchingOverloadSibling(child, kind, wantImplementation, name, checkStatic, isStatic, sourceFile))
      result.push(node._getNodeFromCompilerNode(child) as OverloadableNodeExtensionType & OverloadableNode);
  });
  return result;
}

function findMatchingImplementation(node: OverloadableNodeExtensionType & OverloadableNode) {
  const compilerParent = getCompilerParentOrThrow(node);
  const kind = node.compilerNode.kind;
  const sourceFile = node._sourceFile.compilerNode;
  const compilerName = (node.compilerNode as { name?: ts.PropertyName }).name;
  const name = compilerName != null ? getCompilerNodeText(compilerName, sourceFile) : undefined;
  const checkStatic = kind === SyntaxKind.MethodDeclaration;
  const isStatic = checkStatic && hasCompilerModifier(node.compilerNode, SyntaxKind.StaticKeyword);

  const list = getDirectSiblingList(compilerParent);
  if (list != null) {
    for (let i = 0; i < list.length; i++) {
      const child = list[i];
      if (isMatchingOverloadSibling(child, kind, true, name, checkStatic, isStatic, sourceFile))
        return node._getNodeFromCompilerNode(child) as OverloadableNodeExtensionType & OverloadableNode;
    }
    return undefined;
  }

  const found = compilerParent.forEachChild(child => isMatchingOverloadSibling(child, kind, true, name, checkStatic, isStatic, sourceFile) ? child : undefined);
  return found != null ? node._getNodeFromCompilerNode(found) as OverloadableNodeExtensionType & OverloadableNode : undefined;
}

function getCompilerParentOrThrow(node: Node): ts.Node {
  const parent = node.compilerNode.parent;
  if (parent == null)
    return node.getParentOrThrow().compilerNode;
  return parent;
}

function getDirectSiblingList(parent: ts.Node): ts.NodeArray<ts.Node> | undefined {
  if ((parent as ts.Block).statements != null)
    return (parent as ts.Block).statements;
  if ((parent as ts.ClassLikeDeclaration).members != null)
    return (parent as ts.ClassLikeDeclaration).members;
  if (parent.kind === SyntaxKind.ObjectLiteralExpression)
    return (parent as ts.ObjectLiteralExpression).properties;
  return undefined;
}

function isMatchingOverloadSibling(
  child: ts.Node,
  kind: SyntaxKind,
  wantImplementation: boolean,
  name: string | undefined,
  checkStatic: boolean,
  isStatic: boolean,
  sourceFile: ts.SourceFile,
): boolean {
  if (child.kind !== kind)
    return false;
  const fn = child as ts.FunctionLikeDeclaration & { name?: ts.PropertyName };
  if ((fn.body != null) !== wantImplementation)
    return false;
  if (checkStatic && hasCompilerModifier(fn, SyntaxKind.StaticKeyword) !== isStatic)
    return false;
  if (name === undefined)
    return fn.name == null;
  return fn.name != null && compilerNodeTextEquals(fn.name, name, sourceFile);
}

/**
 * @internal
 */
export interface InsertOverloadsOptions<TNode extends OverloadableNode & Node, TStructure extends Structure> {
  node: TNode;
  index: number;
  structures: ReadonlyArray<TStructure>;
  printStructure: (writer: CodeBlockWriter, structure: TStructure) => void;
  getThisStructure: (node: TNode) => TStructure;
  expectedSyntaxKind: SyntaxKind;
}

/**
 * @internal
 */
export function insertOverloads<TNode extends OverloadableNode & Node, TStructure extends Record<string, any>>(
  opts: InsertOverloadsOptions<TNode, TStructure>,
): TNode[] {
  if (opts.structures.length === 0)
    return [];

  const parentSyntaxList = opts.node.getParentSyntaxListOrThrow();
  const implementationNode = opts.node.getImplementation() || opts.node;
  const overloads = opts.node.getOverloads();
  const overloadsCount = overloads.length;
  const firstIndex = overloads.length > 0 ? overloads[0].getChildIndex() : implementationNode.getChildIndex();
  const index = verifyAndGetIndex(opts.index, overloadsCount);
  const mainIndex = firstIndex + index;

  const thisStructure = opts.getThisStructure(implementationNode);
  const structures = opts.structures.map(structure => withStructureDefaults(structure, getMissingProperties(thisStructure, structure)));
  const writer = implementationNode._getWriterWithQueuedIndentation();

  // write text
  for (const structure of structures) {
    if (writer.getLength() > 0)
      writer.newLine();
    opts.printStructure(writer, structure);
  }
  writer.newLine();
  writer.write(""); // force final indentation

  insertIntoParentTextRange({
    parent: parentSyntaxList,
    insertPos: (overloads[index] || implementationNode).getNonWhitespaceStart(),
    newText: writer.toString(),
  });

  return getRangeWithoutCommentsFromArray<TNode>(parentSyntaxList.getChildren(), mainIndex, structures.length, opts.expectedSyntaxKind);
}

// own enumerable properties, even when undefined, don't use the implementation's value
function getMissingProperties<T extends Record<string, any>>(defaults: T, structure: T) {
  const result: Partial<T> = {};
  for (const key in defaults) {
    if (Object.prototype.propertyIsEnumerable.call(defaults, key) && !Object.prototype.propertyIsEnumerable.call(structure, key))
      result[key] = defaults[key];
  }
  return result;
}
