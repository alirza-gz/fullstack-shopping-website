import type { ProductStatus } from '../generated/prisma/client.js';

export type CartAvailabilityStatus =
  'AVAILABLE' | 'PRODUCT_UNAVAILABLE' | 'VARIANT_UNAVAILABLE' | 'OUT_OF_STOCK';

/** Row shape needed to evaluate a cart line's purchasability. */
export interface CartAvailabilityInput {
  product: {
    status: ProductStatus;
    brand: { isActive: boolean } | null;
    activeCategoryCount: number;
  };
  variant: {
    isActive: boolean;
    trackInventory: boolean;
    allowBackorder: boolean;
    stockQuantity: number;
  };
}

/**
 * Centralized cart-line availability evaluation, shared by cart retrieval,
 * add-to-cart and quantity updates:
 * - product must be ACTIVE and satisfy catalog visibility (active brand, ≥1
 *   active category),
 * - variant must be active,
 * - inventory rules: `trackInventory=false` never blocks; tracked stock must
 *   cover the request unless backorder is allowed.
 */
export function evaluateCartAvailability(input: CartAvailabilityInput): {
  status: CartAvailabilityStatus;
  isAvailable: boolean;
} {
  const { product, variant } = input;

  if (
    product.status !== 'ACTIVE' ||
    (product.brand !== null && !product.brand.isActive) ||
    product.activeCategoryCount === 0
  ) {
    return { status: 'PRODUCT_UNAVAILABLE', isAvailable: false };
  }

  if (!variant.isActive) {
    return { status: 'VARIANT_UNAVAILABLE', isAvailable: false };
  }

  if (variant.trackInventory && !variant.allowBackorder && variant.stockQuantity <= 0) {
    return { status: 'OUT_OF_STOCK', isAvailable: false };
  }

  return { status: 'AVAILABLE', isAvailable: true };
}

/**
 * Whether `requestedQuantity` can be satisfied by current inventory rules.
 */
export function hasSufficientStock(
  variant: Pick<
    CartAvailabilityInput['variant'],
    'trackInventory' | 'allowBackorder' | 'stockQuantity'
  >,
  requestedQuantity: number,
): boolean {
  return (
    !variant.trackInventory || variant.allowBackorder || variant.stockQuantity >= requestedQuantity
  );
}
