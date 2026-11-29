import type { Prisma } from '../generated/prisma/client.js';

type TransactionClient = Prisma.TransactionClient;

/**
 * Recomputes the denormalized price bounds (min/max over ACTIVE variants)
 * for a product. MUST be called inside the same transaction that changes
 * variant prices/active flags, so the catalog stays consistent.
 */
export async function recomputePriceBounds(
  tx: TransactionClient,
  productId: string,
): Promise<{ priceMin: Prisma.Decimal | null; priceMax: Prisma.Decimal | null }> {
  const aggregate = await tx.productVariant.aggregate({
    _min: { price: true },
    _max: { price: true },
    where: { productId, isActive: true },
  });

  const priceMin = aggregate._min.price ?? null;
  const priceMax = aggregate._max.price ?? null;

  await tx.product.update({
    where: { id: productId },
    data: { priceMin, priceMax },
    select: { id: true },
  });

  return { priceMin, priceMax };
}
