import { generateUniqueSlug, slugify } from './slug.util.js';

describe('slugify', () => {
  it('produces URL-friendly lowercase slugs', () => {
    expect(slugify('Wireless Headphones!')).toBe('wireless-headphones');
    expect(slugify('  Summer  Collection  ')).toBe('summer-collection');
    expect(slugify('کالا تست')).toBe('');
  });

  it('strips diacritics', () => {
    expect(slugify('Café naïve')).toBe('cafe-naive');
  });

  it('trims to 96 characters', () => {
    const long = slugify('a'.repeat(200));
    expect(long.length).toBeLessThanOrEqual(96);
  });
});

describe('generateUniqueSlug', () => {
  it('returns the plain slug when available', async () => {
    const slug = await generateUniqueSlug('New Item', () => Promise.resolve(false));
    expect(slug).toBe('new-item');
  });

  it('appends incrementing suffixes on collisions', async () => {
    const taken = new Set(['thing', 'thing-2', 'thing-3']);
    const slug = await generateUniqueSlug('Thing', (candidate) =>
      Promise.resolve(taken.has(candidate)),
    );
    expect(slug).toBe('thing-4');
  });

  it('falls back to "item" for names without slug characters', async () => {
    const slug = await generateUniqueSlug('???', () => Promise.resolve(false));
    expect(slug).toBe('item');
  });
});
