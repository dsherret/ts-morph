/**
 * Deep clones an object not maintaining references.
 * @remarks If this has a circular reference it will go forever so be careful.
 */
export function deepClone<T extends object>(objToClone: T): T {
  return cloneObject(objToClone) as T;
}

function cloneObject(obj: object) {
  const newObj = Object.create(obj.constructor.prototype) as Record<string, unknown>;

  for (const propName in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, propName))
      newObj[propName] = cloneItem((obj as Record<string, unknown>)[propName]);
  }

  return newObj;
}

function cloneArray(array: unknown[]): unknown[] {
  const result = new Array<unknown>(array.length);
  for (let i = 0; i < array.length; i++)
    result[i] = cloneItem(array[i]);
  return result;
}

function cloneItem(item: unknown) {
  if (item instanceof Array)
    return cloneArray(item);
  else if (typeof item === "object")
    return item === null ? item : cloneObject(item);
  return item;
}
