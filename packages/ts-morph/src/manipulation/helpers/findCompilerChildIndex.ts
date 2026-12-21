import { ts } from "@ts-morph/common";

/**
 * Finds the index of a compiler node in a child array ordered by `end` position,
 * using binary search for larger arrays with a linear fallback.
 */
export function findCompilerChildIndex(children: readonly ts.Node[], target: ts.Node): number {
  const len = children.length;
  if (len <= 16)
    return children.indexOf(target);

  const targetEnd = target.end;
  let low = 0;
  let high = len - 1;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (children[mid].end < targetEnd)
      low = mid + 1;
    else
      high = mid;
  }

  for (let i = low; i < len && children[i].end === targetEnd; i++) {
    if (children[i] === target)
      return i;
  }

  return children.indexOf(target);
}
