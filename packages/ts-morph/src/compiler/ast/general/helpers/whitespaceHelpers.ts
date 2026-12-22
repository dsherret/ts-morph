/** @internal */
export function isWhitespaceCharCode(code: number): boolean {
  if (code <= 127)
    return code === 32 || (code >= 9 && code <= 13);
  return code === 0x00A0
    || code === 0xFEFF
    || code === 0x1680
    || (code >= 0x2000 && code <= 0x200A)
    || code === 0x2028
    || code === 0x2029
    || code === 0x202F
    || code === 0x205F
    || code === 0x3000;
}

/** @internal */
export function isWhitespaceInRange(text: string, start: number, end: number): boolean {
  for (let i = start; i < end; i++) {
    if (!isWhitespaceCharCode(text.charCodeAt(i)))
      return false;
  }
  return true;
}

/** @internal */
export function hasNewLineInRange(text: string, start: number, end: number): boolean {
  for (let i = start; i < end; i++) {
    if (text.charCodeAt(i) === 10)
      return true;
  }
  return false;
}

/** @internal */
export function hasLineBreakInRange(text: string, start: number, end: number): boolean {
  for (let i = start; i < end; i++) {
    const code = text.charCodeAt(i);
    if (code === 10 || code === 13 || code === 0x2028 || code === 0x2029)
      return true;
  }
  return false;
}
