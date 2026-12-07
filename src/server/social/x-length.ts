/** A post's length as X counts it: links count 23, wide (CJK, emoji, other astral) characters count 2. */
export function xWeightedLength(text: string): number {
  const withoutUrls = text.replace(/https?:\/\/\S+/gi, 'x'.repeat(23));
  let length = 0;
  for (const character of withoutUrls) {
    const codePoint = character.codePointAt(0) ?? 0;
    const isWide =
      codePoint >= 0x1100 &&
      (codePoint <= 0x115f ||
        codePoint === 0x2329 ||
        codePoint === 0x232a ||
        (codePoint >= 0x2e80 && codePoint <= 0xa4cf && codePoint !== 0x303f) ||
        (codePoint >= 0xac00 && codePoint <= 0xd7a3) ||
        (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
        (codePoint >= 0xfe10 && codePoint <= 0xfe19) ||
        (codePoint >= 0xfe30 && codePoint <= 0xfe6f) ||
        (codePoint >= 0xff00 && codePoint <= 0xff60) ||
        (codePoint >= 0xffe0 && codePoint <= 0xffe6) ||
        codePoint > 0xffff);
    length += isWide ? 2 : 1;
  }
  return length;
}
