import { Prisma } from '../../generated/prisma/client.js';

/** Money amounts are accepted as exact decimal strings ("199.99"). */
export const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
export const MONEY_MESSAGE =
  'must be a decimal amount with up to 2 fraction digits (e.g. "199.99")';

/**
 * Parses a money string into an exact Prisma Decimal.
 * JavaScript floating-point arithmetic is never used for money.
 */
export function parseMoney(value: string | number): Prisma.Decimal {
  const raw = typeof value === 'number' ? value.toFixed(2) : value.trim();
  if (!MONEY_PATTERN.test(raw)) {
    throw new Error(`Invalid money amount: "${value}"`);
  }
  return new Prisma.Decimal(raw);
}

/** Serializes a Decimal for API responses (fixed 2 fraction digits). */
export function moneyToString(value: Prisma.Decimal | string | number | null): string | null {
  if (value === null || value === undefined) return null;
  return new Prisma.Decimal(value).toFixed(2);
}

/**
 * Validates that compareAtPrice (the "was" price) is strictly greater than
 * the regular price.
 */
export function assertCompareAtPriceOrdering(
  price: Prisma.Decimal,
  compareAtPrice: Prisma.Decimal | null,
): void {
  if (compareAtPrice !== null && compareAtPrice.lessThanOrEqualTo(price)) {
    throw new Error('compareAtPrice must be greater than the regular price');
  }
}
