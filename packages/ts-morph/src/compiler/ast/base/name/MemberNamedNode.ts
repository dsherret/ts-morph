import { ts } from "@ts-morph/common";
import { Constructor } from "../../../../types";
import { MemberName } from "../../aliases";
import { NamedNodeBase, NamedNodeBaseExtensionType, NamedNodeSpecificBase } from "./NamedNodeBase";
import { ReferenceFindableNode } from "./ReferenceFindableNode";
import { RenameableNode } from "./RenameableNode";

export type MemberNamedNodeExtensionType = NamedNodeBaseExtensionType<ts.MemberName>;

export interface MemberNamedNode extends MemberNamedNodeSpecific, ReferenceFindableNode, RenameableNode {
}

export type MemberNamedNodeSpecific = NamedNodeSpecificBase<MemberName>;

export function MemberNamedNode<T extends Constructor<MemberNamedNodeExtensionType>>(Base: T): Constructor<MemberNamedNode> & T {
  const base = ReferenceFindableNode(RenameableNode(Base));
  return NamedNodeBase<ts.MemberName, typeof base>(base);
}
