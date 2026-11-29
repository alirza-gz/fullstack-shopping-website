import { Prisma } from '../../generated/prisma/client.js';
import { assertCompareAtPriceOrdering, moneyToString, parseMoney } from './money.util.js';

describe('parseMoney', () => {
  it('parses exact decimal strings into Prisma Decimal', () => {
    const value = parseMoney('199.99');
    expect(value).toBeInstanceOf(Prisma.Decimal);
    expect(value.toFixed(2)).toBe('199.99');
  });

  it('accepts whole amounts and trims whitespace', () => {
    expect(parseMoney(' 42 ').toFixed(2)).toBe('42.00');
  });

  it('rejects non-decimal shapes', () => {
    expect(() => parseMoney('12,99')).toThrow();
    expect(() => parseMoney('1.999')).toThrow();
    expect(() => parseMoney('-5')).toThrow();
    expect(() => parseMoney('abc')).toThrow();
  });
});

describe('moneyToString', () => {
  it('serializes Decimals with two fraction digits', () => {
    expect(moneyToString(new Prisma.Decimal('19.9'))).toBe('19.90');
    expect(moneyToString('5')).toBe('5.00');
  });

  it('maps null through unchanged', () => {
    expect(moneyToString(null)).toBeNull();
  });
});

describe('assertCompareAtPriceOrdering', () => {
  it('accepts a compare-at price strictly above the regular price', () => {
    expect(() =>
      assertCompareAtPriceOrdering(new Prisma.Decimal('99.99'), new Prisma.Decimal('149.99')),
    ).not.toThrow();
  });

  it('accepts a missing compare-at price', () => {
    expect(() => assertCompareAtPriceOrdering(new Prisma.Decimal('99.99'), null)).not.toThrow();
  });

  it('rejects compare-at prices equal to or below the regular price', () => {
    expect(() =>
      assertCompareAtPriceOrdering(new Prisma.Decimal('99.99'), new Prisma.Decimal('99.99')),
    ).toThrow(/greater than/);
    expect(() =>
      assertCompareAtPriceOrdering(new Prisma.Decimal('99.99'), new Prisma.Decimal('9.99')),
    ).toThrow(/greater than/);
  });
});
