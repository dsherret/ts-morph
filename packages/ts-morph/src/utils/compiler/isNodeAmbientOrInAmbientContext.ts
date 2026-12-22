import { SyntaxKind, ts } from "@ts-morph/common";
import { Node } from "../../compiler";

export function isNodeAmbientOrInAmbientContext(node: Node) {
  let current: ts.Node | undefined = node.compilerNode;
  if (isCompilerNodeAmbient(current) || node._sourceFile.isDeclarationFile())
    return true;

  current = current.parent;
  while (current != null) {
    if (isCompilerNodeAmbient(current))
      return true;
    current = current.parent;
  }

  return false;
}

function isCompilerNodeAmbient(node: ts.Node) {
  return node.kind === SyntaxKind.InterfaceDeclaration
    || node.kind === SyntaxKind.TypeAliasDeclaration
    || (ts.getCombinedModifierFlags(node as ts.Declaration) & ts.ModifierFlags.Ambient) === ts.ModifierFlags.Ambient;
}
