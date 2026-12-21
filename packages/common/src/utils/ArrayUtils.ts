import { Comparer, StoredComparer } from "../comparers";

export class ArrayUtils {
  private constructor() {
  }

  static isReadonlyArray<T>(a: unknown): a is ReadonlyArray<T> {
    return a instanceof Array;
  }

  static isNullOrEmpty<T>(a: ReadonlyArray<T> | undefined): a is undefined {
    return !(a instanceof Array) || a.length === 0;
  }

  static getUniqueItems<T>(a: ReadonlyArray<T>) {
    const len = a.length;
    if (len <= 1)
      return len === 0 ? [] : [a[0]];
    if (len <= 16) {
      const result: T[] = [a[0]];
      outer: for (let i = 1; i < len; i++) {
        const item = a[i];
        for (let j = 0; j < result.length; j++) {
          if (result[j] === item || (item !== item && result[j] !== result[j]))
            continue outer;
        }
        result.push(item);
      }
      return result;
    }
    return Array.from(new Set(a));
  }

  static removeFirst<T>(a: T[], item: T) {
    const index = a.indexOf(item);
    if (index === -1)
      return false;
    a.splice(index, 1);
    return true;
  }

  static removeAll<T>(a: T[], isMatch: (item: T) => boolean) {
    const removedItems: T[] = [];
    let writeIndex = 0;
    for (let i = 0; i < a.length; i++) {
      const item = a[i];
      if (isMatch(item))
        removedItems.push(item);
      else
        a[writeIndex++] = item;
    }
    if (writeIndex !== a.length) {
      a.length = writeIndex;
      removedItems.reverse();
    }
    return removedItems;
  }

  static *toIterator<T>(items: ReadonlyArray<T>) {
    for (const item of items)
      yield item;
  }

  static sortByProperty<T>(items: T[], getProp: (item: T) => string | number) {
    items.sort((a, b) => getProp(a) <= getProp(b) ? -1 : 1);
    return items;
  }

  static groupBy<T>(items: ReadonlyArray<T>, getGroup: (item: T) => string | number) {
    const result: T[][] = [];
    const groups: { [key: string]: T[] } = Object.create(null);

    for (const item of items) {
      const group = getGroup(item).toString();
      let bucket = groups[group];
      if (bucket == null) {
        bucket = [];
        groups[group] = bucket;
        result.push(bucket);
      }
      bucket.push(item);
    }

    return result;
  }

  static binaryInsertWithOverwrite<T>(items: T[], newItem: T, comparer: Comparer<T>) {
    let top = items.length - 1;
    let bottom = 0;

    while (bottom <= top) {
      const mid = (top + bottom) >>> 1;
      if (comparer.compareTo(newItem, items[mid]) < 0)
        top = mid - 1;
      else
        bottom = mid + 1;
    }

    // overwrite an existing item
    if (top >= 0 && comparer.compareTo(newItem, items[top]) === 0)
      items[top] = newItem;
    else
      items.splice(top + 1, 0, newItem);
  }

  static binarySearch<T>(items: ReadonlyArray<T>, storedComparer: StoredComparer<T>) {
    let top = items.length - 1;
    let bottom = 0;

    while (bottom <= top) {
      const mid = (top + bottom) >>> 1;
      const comparisonResult = storedComparer.compareTo(items[mid]);
      if (comparisonResult === 0)
        return mid;
      else if (comparisonResult < 0)
        top = mid - 1;
      else
        bottom = mid + 1;
    }

    return -1;
  }

  static containsSubArray<T>(items: ReadonlyArray<T>, subArray: ReadonlyArray<T>) {
    let findIndex = 0;
    for (const item of items) {
      if (subArray[findIndex] === item) {
        findIndex++;
        if (findIndex === subArray.length)
          return true;
      } else {
        findIndex = 0;
      }
    }

    return false;
  }
}
