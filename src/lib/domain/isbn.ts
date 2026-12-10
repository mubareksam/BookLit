/**
 * ISBNs, checked rather than guessed.
 *
 * Three clients scan a book's back cover and need the same answer: is this
 * actually an ISBN, or is it the price, the publisher's batch code, or the
 * barcode's own digits? A checksum settles it in one line where a regex cannot.
 *
 * The Android and Windows clients carry the same two checks (see
 * `PageScanner.findIsbn` / `PageScan.FindIsbn`); `scripts/verify-native-apps.ts`
 * keeps them from drifting, and `scripts/verify-domain.ts` pins this copy.
 */

/** Digits (and a trailing X) only, as ISBNs are printed. */
export function normaliseIsbn(value: string): string {
  return (value ?? '').replace(/[^0-9Xx]/g, '').toUpperCase();
}

/** ISBN-13: alternating 1/3 weights over the first twelve digits. */
export function isIsbn13(value: string): boolean {
  const clean = normaliseIsbn(value);
  if (clean.length !== 13 || !/^\d{13}$/.test(clean)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) sum += Number(clean[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10 === Number(clean[12]);
}

/** ISBN-10: descending weights 10…1, with X worth ten. Divisible by eleven. */
export function isIsbn10(value: string): boolean {
  const clean = normaliseIsbn(value);
  if (clean.length !== 10) return false;
  let sum = 0;
  for (let i = 0; i < 10; i += 1) {
    const ch = clean[i];
    const digit = ch === 'X' ? 10 : /^\d$/.test(ch) ? Number(ch) : -1;
    if (digit < 0) return false;
    sum += (10 - i) * digit;
  }
  return sum % 11 === 0;
}

export function isIsbn(value: string): boolean {
  const clean = normaliseIsbn(value);
  return isIsbn13(clean) || isIsbn10(clean);
}

/** A valid ISBN-13 is ten pages of a book, not eleven: used for display. */
export function prettyIsbn(value: string): string {
  const clean = normaliseIsbn(value);
  if (clean.length !== 13) return clean;
  return `${clean.slice(0, 3)}-${clean.slice(3, 6)}-${clean.slice(6)}`;
}

/**
 * The first valid ISBN in a block of recognised text.
 *
 * Book covers print the ISBN beside the barcode in a hundred different layouts,
 * so the candidates come from a loose digit run and are then checked, never the
 * other way around.
 */
export function findIsbnInText(text: string): string | null {
  const candidates = (text ?? '').match(/(?:97[89][\s-]?)?[0-9][0-9\s-]{8,16}[0-9Xx]/g) ?? [];
  for (const candidate of candidates) {
    const clean = normaliseIsbn(candidate);
    if (isIsbn13(clean) || isIsbn10(clean)) return clean;
  }
  return null;
}
