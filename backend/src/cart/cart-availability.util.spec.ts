import { evaluateCartAvailability, hasSufficientStock } from './cart-availability.util.js';

function availableInput() {
  return {
    product: { status: 'ACTIVE' as const, brand: null, activeCategoryCount: 2 },
    variant: { isActive: true, trackInventory: true, allowBackorder: false, stockQuantity: 10 },
  };
}

describe('evaluateCartAvailability', () => {
  it('marks healthy products as available', () => {
    const result = evaluateCartAvailability(availableInput());
    expect(result).toEqual({ status: 'AVAILABLE', isAvailable: true });
  });

  it('marks inactive products as unavailable', () => {
    const result = evaluateCartAvailability({
      ...availableInput(),
      product: { ...availableInput().product, status: 'ARCHIVED' as const },
    });
    expect(result).toEqual({ status: 'PRODUCT_UNAVAILABLE', isAvailable: false });
  });

  it('marks products with an inactive brand as unavailable', () => {
    const result = evaluateCartAvailability({
      ...availableInput(),
      product: { ...availableInput().product, brand: { isActive: false } },
    });
    expect(result.status).toBe('PRODUCT_UNAVAILABLE');
  });

  it('marks products without any active category as unavailable', () => {
    const result = evaluateCartAvailability({
      ...availableInput(),
      product: { ...availableInput().product, activeCategoryCount: 0 },
    });
    expect(result.status).toBe('PRODUCT_UNAVAILABLE');
  });

  it('marks inactive variants as unavailable', () => {
    const result = evaluateCartAvailability({
      ...availableInput(),
      variant: { ...availableInput().variant, isActive: false },
    });
    expect(result.status).toBe('VARIANT_UNAVAILABLE');
  });

  it('marks out-of-stock variants as unavailable', () => {
    const result = evaluateCartAvailability({
      ...availableInput(),
      variant: { ...availableInput().variant, stockQuantity: 0 },
    });
    expect(result.status).toBe('OUT_OF_STOCK');
  });

  it('ignores stock when inventory is not tracked', () => {
    const result = evaluateCartAvailability({
      ...availableInput(),
      variant: { ...availableInput().variant, stockQuantity: 0, trackInventory: false },
    });
    expect(result.isAvailable).toBe(true);
  });

  it('allows backordered variants with zero stock', () => {
    const result = evaluateCartAvailability({
      ...availableInput(),
      variant: { ...availableInput().variant, stockQuantity: 0, allowBackorder: true },
    });
    expect(result.isAvailable).toBe(true);
  });
});

describe('hasSufficientStock', () => {
  const base = { trackInventory: true, allowBackorder: false, stockQuantity: 5 };

  it('requires tracked stock to cover the requested quantity', () => {
    expect(hasSufficientStock(base, 5)).toBe(true);
    expect(hasSufficientStock(base, 6)).toBe(false);
  });

  it('never blocks untracked inventory', () => {
    expect(hasSufficientStock({ ...base, trackInventory: false }, 999)).toBe(true);
  });

  it('allows over-stock requests when backorder is enabled', () => {
    expect(hasSufficientStock({ ...base, allowBackorder: true }, 999)).toBe(true);
  });
});
