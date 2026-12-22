import { ts } from "@ts-morph/common";
import { Constructor } from "../../../../types";
import { WriterUtils } from "../../../../utils";
import { AssertionKey } from "../../aliases";
import { Node } from "../../common";
import { NamedNodeBase, NamedNodeBaseExtensionType, NamedNodeSpecificBase } from "./NamedNodeBase";
import { ReferenceFindableNode } from "./ReferenceFindableNode";
import { RenameableNode } from "./RenameableNode";

export type ImportAttributeNamedNodeExtensionType = NamedNodeBaseExtensionType<ts.ImportAttributeName>;

export interface ImportAttributeNamedNode extends ImportAttributeNamedNodeSpecific, ReferenceFindableNode, RenameableNode {
}

export type ImportAttributeNamedNodeSpecific = NamedNodeSpecificBase<AssertionKey>;

export function ImportAttributeNamedNode<T extends Constructor<ImportAttributeNamedNodeExtensionType>>(Base: T): Constructor<ImportAttributeNamedNode> & T {
  const base = ReferenceFindableNode(RenameableNode(Base));
  return NamedNodeBase<ts.ImportAttributeName, typeof base>(base, formatImportAttributeName);
}

function formatImportAttributeName(node: Node, name: string) {
  const writer = node._getWriter();
  WriterUtils.writeModuleExportName(writer, name);
  return writer.toString();
}
