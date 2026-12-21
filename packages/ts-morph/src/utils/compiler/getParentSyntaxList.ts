import { SyntaxKind, ts } from "@ts-morph/common";
import { ExtendedParser } from "../../compiler/ast/utils";

export function getParentSyntaxList(node: ts.Node, sourceFile: ts.SourceFile) {
  if (node.kind === SyntaxKind.EndOfFileToken || node.kind === SyntaxKind.SyntaxList)
    return undefined;

  const parent = node.parent;
  if (parent == null)
    return undefined;

  const { pos, end } = node;
  const children = ExtendedParser.getCompilerChildren(parent, sourceFile);
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (child.pos > end || child === node)
      return undefined;

    if (child.kind === SyntaxKind.SyntaxList && child.pos <= pos && child.end >= end)
      return child as ts.SyntaxList;
  }

  return undefined; // shouldn't happen
}
