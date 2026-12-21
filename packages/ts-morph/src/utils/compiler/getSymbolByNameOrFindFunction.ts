import { Symbol } from "../../compiler/symbols/Symbol";

// todo: merge with getNamedNodeByNameOrFindFunction
export function getSymbolByNameOrFindFunction(items: Symbol[], nameOrFindFunc: ((declaration: Symbol) => boolean) | string) {
  if (typeof nameOrFindFunc === "string") {
    for (let i = 0; i < items.length; i++) {
      if (items[i].getName() === nameOrFindFunc)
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
