import { SyntaxKind, ts } from "@ts-morph/common";

/** @internal */
export function getCompilerNodeText(node: ts.Node, sourceFile: ts.SourceFile): string {
  if (node.kind === SyntaxKind.Identifier || node.kind === SyntaxKind.PrivateIdentifier)
    return (node as ts.Identifier | ts.PrivateIdentifier).text;
  const start = node.getStart(sourceFile);
  return start >= 0 && start < node.end ? sourceFile.text.substring(start, node.end) : "";
}

/** @internal */
export function compilerNodeTextEquals(node: ts.Node, text: string, sourceFile: ts.SourceFile): boolean {
  if (node.kind === SyntaxKind.Identifier || node.kind === SyntaxKind.PrivateIdentifier)
    return (node as ts.Identifier | ts.PrivateIdentifier).text === text;
  if (node.end - node.pos < text.length)
    return false;
  const start = node.getStart(sourceFile);
  return start >= 0 && node.end - start === text.length && sourceFile.text.startsWith(text, start);
}

/** @internal */
export function bindingNameMatches(name: ts.BindingName | undefined, targetName: string): boolean {
  if (name == null)
    return false;
  if (name.kind === SyntaxKind.Identifier)
    return name.text === targetName;
  if (name.kind === SyntaxKind.ArrayBindingPattern || name.kind === SyntaxKind.ObjectBindingPattern) {
    const elements = name.elements;
    for (let i = 0; i < elements.length; i++) {
      const element = elements[i];
      if (element.kind === SyntaxKind.BindingElement && bindingNameMatches(element.name, targetName))
        return true;
    }
  }
  return false;
}

/** @internal */
export function hasCompilerModifier(node: ts.Node, kind: SyntaxKind): boolean {
  const modifiers = (node as { modifiers?: ts.NodeArray<ts.ModifierLike> }).modifiers;
  if (modifiers == null)
    return false;
  for (let i = 0; i < modifiers.length; i++) {
    if (modifiers[i].kind === kind)
      return true;
  }
  return false;
}

/** @internal */
export function isParameterPropertyCompilerNode(param: ts.ParameterDeclaration): boolean {
  const modifiers = param.modifiers;
  if (modifiers == null)
    return false;
  for (let i = 0; i < modifiers.length; i++) {
    switch (modifiers[i].kind) {
      case SyntaxKind.PublicKeyword:
      case SyntaxKind.ProtectedKeyword:
      case SyntaxKind.PrivateKeyword:
      case SyntaxKind.ReadonlyKeyword:
      case SyntaxKind.OverrideKeyword:
        return true;
    }
  }
  return false;
}
