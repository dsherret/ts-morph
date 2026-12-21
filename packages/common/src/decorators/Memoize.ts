/** Decorator for memoizing the result of a method or get accessor. */
export function Memoize(target: any, context: any): (this: any, ...args: any[]) => any {
  if (context.kind === "getter")
    return getNewGetter(target);
  if (context.kind === "method")
    return getNewMethod(target);
  throw new Error("Not implemented.");
}

function getNewGetter(originalFunction: Function) {
  const cache = new WeakMap<object, unknown>();
  return function decorator(this: any) {
    if (cache.has(this))
      return cache.get(this);
    const returnedValue = originalFunction.call(this);
    cache.set(this, returnedValue);
    return returnedValue;
  };
}

function getNewMethod(originalFunction: Function) {
  const zeroArgCache = new WeakMap<object, unknown>();
  let argsCache: WeakMap<object, Map<string, unknown>> | undefined;

  return function decorator(this: any) {
    if (arguments.length === 0) {
      if (zeroArgCache.has(this))
        return zeroArgCache.get(this);
      const returnedValue = originalFunction.call(this);
      zeroArgCache.set(this, returnedValue);
      return returnedValue;
    }

    if (argsCache == null)
      argsCache = new WeakMap<object, Map<string, unknown>>();
    let propertyValues = argsCache.get(this);
    if (propertyValues == null) {
      propertyValues = new Map<string, unknown>();
      argsCache.set(this, propertyValues);
    }

    let propName: string;
    if (arguments.length === 1) {
      const arg0 = arguments[0];
      if (typeof arg0 === "boolean")
        propName = arg0 ? "b1" : "b0";
      else if (arg0 === undefined)
        propName = "u";
      else if (arg0 === null)
        propName = "n";
      else
        propName = "1_" + JSON.stringify(arg0);

      if (propertyValues.has(propName))
        return propertyValues.get(propName);

      const returnedValue = originalFunction.call(this, arg0);
      propertyValues.set(propName, returnedValue);
      return returnedValue;
    }

    const args = new Array(arguments.length);
    for (let i = 0; i < arguments.length; i++)
      args[i] = arguments[i];
    propName = "m_" + JSON.stringify(args);

    if (propertyValues.has(propName))
      return propertyValues.get(propName);

    const returnedValue = originalFunction.apply(this, args);
    propertyValues.set(propName, returnedValue);
    return returnedValue;
  };
}
