/** Generates a URL-friendly slug from arbitrary text. */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '') // strip diacritics
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96);
}

/**
 * Generates a unique slug from a base string, appending `-2`, `-3`, … while
 * `isTaken` reports the candidate as already used.
 */
export async function generateUniqueSlug(
  base: string,
  isTaken: (candidate: string) => Promise<boolean>,
): Promise<string> {
  const root = slugify(base);
  const stem = root.length > 0 ? root : 'item';

  if (!(await isTaken(stem))) return stem;

  for (let counter = 2; ; counter += 1) {
    const candidate = `${stem}-${counter}`;
    if (!(await isTaken(candidate))) return candidate;
  }
}
