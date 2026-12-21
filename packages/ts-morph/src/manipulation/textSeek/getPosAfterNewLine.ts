export function getPosAfterNewLine(text: string, pos: number) {
  if (pos >= text.length)
    return pos;
  const idx = text.indexOf("\n", pos);
  return idx === -1 ? text.length : idx + 1;
}
