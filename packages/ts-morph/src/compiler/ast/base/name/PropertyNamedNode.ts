import { SyntaxKind, ts } from "@ts-morph/common";
import { Constructor } from "../../../../types";
import { WriterUtils } from "../../../../utils";
import { PropertyName } from "../../aliases";
import { Node } from "../../common";
import { NamedNodeBase, NamedNodeBaseExtensionType, NamedNodeSpecificBase } from "./NamedNodeBase";
import { ReferenceFindableNode } from "./ReferenceFindableNode";
import { RenameableNode } from "./RenameableNode";

export type PropertyNamedNodeExtensionType = NamedNodeBaseExtensionType<ts.PropertyName>;

export interface PropertyNamedNode extends PropertyNamedNodeSpecific, ReferenceFindableNode, RenameableNode {
}

export type PropertyNamedNodeSpecific = NamedNodeSpecificBase<PropertyName>;

export function PropertyNamedNode<T extends Constructor<PropertyNamedNodeExtensionType>>(Base: T): Constructor<PropertyNamedNode> & T {
  const base = ReferenceFindableNode(RenameableNode(Base));
  return NamedNodeBase<ts.PropertyName, typeof base>(base, formatPropertyName);
}

function formatPropertyName(node: Node, name: string) {
  const writer = node._getWriter();
  if (node.getKind() === SyntaxKind.EnumMember)
    WriterUtils.writeEnumMemberName(writer, name);
  else
    WriterUtils.writePropertyName(writer, name, { allowPrivateIdentifier: allowsPrivateIdentifier(node) });
  return writer.toString();
}

function allowsPrivateIdentifier(node: Node) {
  const kind = node.getKind();
  if (kind === SyntaxKind.PropertyDeclaration)
    return true;
  if (kind === SyntaxKind.MethodDeclaration || kind === SyntaxKind.GetAccessor || kind === SyntaxKind.SetAccessor) {
    const parentKind = node.compilerNode.parent?.kind;
    return parentKind === SyntaxKind.ClassDeclaration || parentKind === SyntaxKind.ClassExpression;
  }
  return false;
}
