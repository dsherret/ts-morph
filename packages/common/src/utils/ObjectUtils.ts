export class ObjectUtils {
  private constructor() {
  }

  static clone<T>(obj: T): T {
    // todo: make this an actual deep clone... good enough for now...
    if (obj == null)
      return undefined as any as T;
    if (obj instanceof Array) {
      const result = new Array(obj.length);
      for (let i = 0; i < obj.length; i++)
        result[i] = ObjectUtils.clone(obj[i]);
      return result as any as T;
    }
    return Object.assign({}, obj);
  }
}
