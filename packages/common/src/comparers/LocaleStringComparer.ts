import { Comparer } from "./Comparer";

// always use en-us so everyone gets the same behaviour
const collator = new Intl.Collator("en-us-u-kf-upper");

/**
 * Compares two strings by en-us-u-kf-upper locale.
 */
export class LocaleStringComparer implements Comparer<string> {
  /** Static instance for reuse. */
  static readonly instance = new LocaleStringComparer();

  /** @inheritdoc */
  compareTo(a: string, b: string) {
    if (a === b)
      return 0;
    const comparisonResult = collator.compare(a, b);
    return comparisonResult < 0 ? -1 : comparisonResult > 0 ? 1 : 0;
  }
}
