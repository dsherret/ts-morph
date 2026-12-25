import { Node } from "../../compiler";

export function getNodeByNameOrFindFunction<T extends Node>(items: T[], nameOrFindFunc: ((declaration: T) => boolean) | string) {
  if (typeof nameOrFindFunc === "string") {
    for (let i = 0; i < items.length; i++) {
      if (nodeHasName(items[i], nameOrFindFunc))
        return items[i];
    }
    return undefined;
  }

  for (let i = 0; i < items.length; i++) {
    if (nameOrFindFunc(items[i]))
      return items[i];
  }
  return undefined;
}

export function nodeHasName(node: Node, name: string): boolean {
  if ((node as any).getNameNode == null)
    return false;
  // an elision in an array binding pattern has no name to match against
  if (Node.isBindingElement(node) && node.isElision())
    return false;
  const nameNode = (node as any).getNameNode() as Node;
  if (nameNode == null)
    return false;
  if (Node.isArrayBindingPattern(nameNode) || Node.isObjectBindingPattern(nameNode)) {
    const elements = nameNode.getElements();
    for (let i = 0; i < elements.length; i++) {
      if (nodeHasName(elements[i], name))
        return true;
    }
    return false;
  }
  const nodeName = (node as any).getName != null ? (node as any).getName() : nameNode.getText();
  return nodeName === name;
}

export function getNotFoundErrorMessageForNameOrFindFunction(findName: string, nameOrFindFunction: string | Function) {
  if (typeof nameOrFindFunction === "string")
    return `Expected to find ${findName} named '${nameOrFindFunction}'.`;
  return `Expected to find ${findName} that matched the provided condition.`;
}
