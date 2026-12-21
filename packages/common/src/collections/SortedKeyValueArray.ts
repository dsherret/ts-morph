import { Comparer } from "../comparers";

/**
 * An array where the values are sorted by a key of one of the values.
 */
export class SortedKeyValueArray<TKey, TValue> {
  readonly #array: TValue[] = [];
  readonly #getKey: (value: TValue) => TKey;
  readonly #comparer: Comparer<TKey>;

  constructor(getKey: (value: TValue) => TKey, comparer: Comparer<TKey>) {
    this.#getKey = getKey;
    this.#comparer = comparer;
  }

  set(value: TValue) {
    const array = this.#array;
    if (array.length === 0) {
      array.push(value);
      return;
    }

    const getKey = this.#getKey;
    const comparer = this.#comparer;
    const newKey = getKey(value);
    let top = array.length - 1;
    let bottom = 0;

    while (bottom <= top) {
      const mid = (top + bottom) >>> 1;
      const comparisonResult = comparer.compareTo(newKey, getKey(array[mid]));
      if (comparisonResult === 0) {
        array[mid] = value;
        return;
      } else if (comparisonResult < 0)
        top = mid - 1;
      else
        bottom = mid + 1;
    }

    if (bottom === array.length)
      array.push(value);
    else
      array.splice(bottom, 0, value);
  }

  removeByValue(value: TValue) {
    this.removeByKey(this.#getKey(value));
  }

  removeByKey(key: TKey) {
    const array = this.#array;
    let top = array.length - 1;
    let bottom = 0;

    while (bottom <= top) {
      const mid = (top + bottom) >>> 1;
      const comparisonResult = this.#comparer.compareTo(key, this.#getKey(array[mid]));
      if (comparisonResult === 0) {
        array.splice(mid, 1);
        return;
      } else if (comparisonResult < 0)
        top = mid - 1;
      else
        bottom = mid + 1;
    }
  }

  getArrayCopy() {
    return this.#array.slice();
  }

  hasItems() {
    return this.#array.length > 0;
  }

  *entries() {
    yield* this.#array;
  }
}
