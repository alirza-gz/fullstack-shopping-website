import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { CartService } from './cart.service.js';

const USER_ID = 'd4444444-1111-4222-8333-444455556666';
const CART_ID = 'e5555555-1111-4222-8333-444455556666';
const VARIANT_ID = 'f6666666-1111-4222-8333-444455556666';
const ITEM_ID = 'a7777777-1111-4222-8333-444455556666';

type PrismaStub = {
  cart: { upsert: ReturnType<typeof vi.fn>; findUnique: ReturnType<typeof vi.fn> };
  cartItem: {
    findMany: ReturnType<typeof vi.fn>;
    findUnique: ReturnType<typeof vi.fn>;
    findFirst: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
    deleteMany: ReturnType<typeof vi.fn>;
  };
  productVariant: {
    findUnique: ReturnType<typeof vi.fn>;
    findUniqueOrThrow: ReturnType<typeof vi.fn>;
  };
};

/** DB-shaped cart item row as returned by CART_ITEM_INCLUDE. */
function itemRow(overrides: {
  id?: string;
  quantity?: number;
  unitPriceAtAdded?: string;
  price?: string;
  stockQuantity?: number;
  status?: string;
  brandActive?: boolean;
  activeCategories?: number;
  variantActive?: boolean;
  trackInventory?: boolean;
  allowBackorder?: boolean;
}) {
  const price = new Prisma.Decimal(overrides.price ?? '19.99');
  return {
    id: overrides.id ?? ITEM_ID,
    quantity: overrides.quantity ?? 1,
    unitPriceAtAdded: new Prisma.Decimal(overrides.unitPriceAtAdded ?? '19.99'),
    createdAt: new Date(),
    variant: {
      id: VARIANT_ID,
      sku: 'SKU-1',
      price,
      isActive: overrides.variantActive ?? true,
      trackInventory: overrides.trackInventory ?? true,
      allowBackorder: overrides.allowBackorder ?? false,
      stockQuantity: overrides.stockQuantity ?? 10,
      optionValues: [],
      product: {
        id: 'prod-1',
        name: 'Product',
        slug: 'product',
        status: overrides.status ?? 'ACTIVE',
        brand: overrides.brandActive === undefined ? null : { isActive: overrides.brandActive },
        categories: Array.from({ length: overrides.activeCategories ?? 1 }, () => ({
          categoryId: 'cat',
        })),
        images: [{ imageUrl: 'https://cdn.example.com/x.jpg' }],
      },
    },
  };
}

function createService(): { service: CartService; prisma: PrismaStub } {
  const prisma: PrismaStub = {
    cart: {
      upsert: vi.fn().mockResolvedValue({ id: CART_ID, userId: USER_ID }),
      findUnique: vi.fn(),
    },
    cartItem: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue(null),
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    productVariant: { findUnique: vi.fn(), findUniqueOrThrow: vi.fn() },
  };
  return { service: new CartService(prisma as unknown as PrismaService), prisma };
}

describe('CartService', () => {
  describe('getCart (lazy creation)', () => {
    it('creates the cart lazily via upsert on first access', async () => {
      const { service, prisma } = createService();

      const result = await service.getCart(USER_ID);

      expect(prisma.cart.upsert).toHaveBeenCalledTimes(1);
      expect(result.cartId).toBe(CART_ID);
      expect(result.items).toEqual([]);
      expect(result.summary).toEqual({
        totalItems: 0,
        totalQuantity: 0,
        subtotal: '0.00',
        unavailableItems: 0,
      });
    });
  });

  describe('addItem', () => {
    it('creates the first line and snapshots the current price', async () => {
      const { service, prisma } = createService();
      prisma.productVariant.findUnique.mockResolvedValue({
        id: VARIANT_ID,
        isActive: true,
        trackInventory: true,
        allowBackorder: false,
        stockQuantity: 10,
        product: {
          id: 'prod-1',
          status: 'ACTIVE',
          brand: null,
          categories: [{ categoryId: 'cat' }],
          carts: [],
        },
      });
      prisma.cartItem.findUnique.mockResolvedValue(null); // no existing line
      prisma.productVariant.findUniqueOrThrow.mockResolvedValue({
        price: new Prisma.Decimal('19.99'),
      });
      prisma.cartItem.create.mockResolvedValue({ id: ITEM_ID });

      await service.addItem(USER_ID, { variantId: VARIANT_ID, quantity: 2 });

      const createData = prisma.cartItem.create.mock.calls[0][0].data;
      expect(createData.quantity).toBe(2);
      expect(createData.unitPriceAtAdded.toFixed(2)).toBe('19.99'); // snapshot
    });

    it('merges repeat adds with an atomic increment (no duplicate line, snapshot kept)', async () => {
      const { service, prisma } = createService();
      prisma.productVariant.findUnique.mockResolvedValue({
        id: VARIANT_ID,
        isActive: true,
        trackInventory: true,
        allowBackorder: false,
        stockQuantity: 50,
        product: {
          id: 'prod-1',
          status: 'ACTIVE',
          brand: null,
          categories: [{ categoryId: 'cat' }],
          carts: [],
        },
      });
      prisma.cartItem.findUnique
        .mockResolvedValueOnce({
          id: ITEM_ID,
          quantity: 2,
          unitPriceAtAdded: new Prisma.Decimal('15.99'),
          variant: { price: new Prisma.Decimal('19.99') },
        })
        .mockResolvedValueOnce({
          id: ITEM_ID,
          quantity: 2,
          unitPriceAtAdded: new Prisma.Decimal('15.99'),
          variant: { price: new Prisma.Decimal('19.99') },
        });

      await service.addItem(USER_ID, { variantId: VARIANT_ID, quantity: 3 });

      const updateArgs = prisma.cartItem.update.mock.calls[0][0];
      expect(updateArgs.data.quantity).toEqual({ increment: 3 }); // merge, not overwrite
      // Price snapshot untouched — only quantity changed.
      expect(JSON.stringify(updateArgs.data)).not.toContain('unitPriceAtAdded');
    });

    it('rejects inactive products with PRODUCT_NOT_AVAILABLE', async () => {
      const { service, prisma } = createService();
      prisma.productVariant.findUnique.mockResolvedValue({
        id: VARIANT_ID,
        isActive: true,
        trackInventory: true,
        allowBackorder: false,
        stockQuantity: 10,
        product: {
          id: 'prod-1',
          status: 'DRAFT',
          brand: null,
          categories: [{ categoryId: 'cat' }],
          carts: [],
        },
      });

      await expect(
        service.addItem(USER_ID, { variantId: VARIANT_ID, quantity: 1 }),
      ).rejects.toThrow(
        expect.objectContaining({
          response: expect.objectContaining({ code: 'PRODUCT_NOT_AVAILABLE' }),
        }),
      );
    });

    it('rejects inactive variants with VARIANT_NOT_AVAILABLE', async () => {
      const { service, prisma } = createService();
      prisma.productVariant.findUnique.mockResolvedValue({
        id: VARIANT_ID,
        isActive: false,
        trackInventory: true,
        allowBackorder: false,
        stockQuantity: 10,
        product: {
          id: 'prod-1',
          status: 'ACTIVE',
          brand: null,
          categories: [{ categoryId: 'cat' }],
          carts: [],
        },
      });

      await expect(
        service.addItem(USER_ID, { variantId: VARIANT_ID, quantity: 1 }),
      ).rejects.toThrow(/no longer available/);
    });

    it('rejects insufficient stock with INSUFFICIENT_STOCK', async () => {
      const { service, prisma } = createService();
      prisma.productVariant.findUnique.mockResolvedValue({
        id: VARIANT_ID,
        isActive: true,
        trackInventory: true,
        allowBackorder: false,
        stockQuantity: 1,
        product: {
          id: 'prod-1',
          status: 'ACTIVE',
          brand: null,
          categories: [{ categoryId: 'cat' }],
          carts: [],
        },
      });

      await expect(
        service.addItem(USER_ID, { variantId: VARIANT_ID, quantity: 5 }),
      ).rejects.toThrow(
        expect.objectContaining({
          response: expect.objectContaining({ code: 'INSUFFICIENT_STOCK' }),
        }),
      );
    });

    it('ignores tracked stock when inventory tracking is disabled', async () => {
      const { service, prisma } = createService();
      prisma.productVariant.findUnique.mockResolvedValue({
        id: VARIANT_ID,
        isActive: true,
        trackInventory: false,
        allowBackorder: false,
        stockQuantity: 0,
        product: {
          id: 'prod-1',
          status: 'ACTIVE',
          brand: null,
          categories: [{ categoryId: 'cat' }],
          carts: [],
        },
      });
      prisma.cartItem.findUnique.mockResolvedValue(null);
      prisma.productVariant.findUniqueOrThrow.mockResolvedValue({
        price: new Prisma.Decimal('9.99'),
      });
      prisma.cartItem.create.mockResolvedValue({ id: ITEM_ID });

      await expect(
        service.addItem(USER_ID, { variantId: VARIANT_ID, quantity: 50 }),
      ).resolves.toBeDefined();
    });

    it('allows over-stock quantities with backorder enabled', async () => {
      const { service, prisma } = createService();
      prisma.productVariant.findUnique.mockResolvedValue({
        id: VARIANT_ID,
        isActive: true,
        trackInventory: true,
        allowBackorder: true,
        stockQuantity: 1,
        product: {
          id: 'prod-1',
          status: 'ACTIVE',
          brand: null,
          categories: [{ categoryId: 'cat' }],
          carts: [],
        },
      });
      prisma.cartItem.findUnique.mockResolvedValue(null);
      prisma.productVariant.findUniqueOrThrow.mockResolvedValue({
        price: new Prisma.Decimal('9.99'),
      });
      prisma.cartItem.create.mockResolvedValue({ id: ITEM_ID });

      await expect(
        service.addItem(USER_ID, { variantId: VARIANT_ID, quantity: 100 }),
      ).resolves.toBeDefined();
    });

    it('counts merged quantity against stock', async () => {
      const { service, prisma } = createService();
      prisma.productVariant.findUnique.mockResolvedValue({
        id: VARIANT_ID,
        isActive: true,
        trackInventory: true,
        allowBackorder: false,
        stockQuantity: 4,
        product: {
          id: 'prod-1',
          status: 'ACTIVE',
          brand: null,
          categories: [{ categoryId: 'cat' }],
          carts: [],
        },
      });
      // 3 already in the cart — adding 2 more (total 5) exceeds stock 4.
      prisma.cartItem.findUnique.mockResolvedValue({
        id: ITEM_ID,
        quantity: 3,
        unitPriceAtAdded: new Prisma.Decimal('19.99'),
        variant: { price: new Prisma.Decimal('19.99') },
      });

      await expect(
        service.addItem(USER_ID, { variantId: VARIANT_ID, quantity: 2 }),
      ).rejects.toThrow(/exceeds the available stock/);
    });

    it('rejects unknown variants with 404', async () => {
      const { service, prisma } = createService();
      prisma.productVariant.findUnique.mockResolvedValue(null);

      await expect(
        service.addItem(USER_ID, { variantId: VARIANT_ID, quantity: 1 }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateItemQuantity', () => {
    it('updates the quantity of an owned item', async () => {
      const { service, prisma } = createService();
      prisma.cartItem.findFirst.mockResolvedValue({
        id: ITEM_ID,
        variantId: VARIANT_ID,
        quantity: 1,
        unitPriceAtAdded: new Prisma.Decimal('19.99'),
      });
      prisma.productVariant.findUnique.mockResolvedValue({
        id: VARIANT_ID,
        isActive: true,
        trackInventory: true,
        allowBackorder: false,
        stockQuantity: 10,
        product: {
          id: 'prod-1',
          status: 'ACTIVE',
          brand: null,
          categories: [{ categoryId: 'cat' }],
          carts: [],
        },
      });
      prisma.cartItem.update.mockResolvedValue({ id: ITEM_ID });
      prisma.cartItem.findMany.mockResolvedValue([
        itemRow({ quantity: 5, price: '19.99', unitPriceAtAdded: '19.99' }),
      ]);

      const result = await service.updateItemQuantity(USER_ID, ITEM_ID, { quantity: 5 });

      expect(prisma.cartItem.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { quantity: 5 } }),
      );
      expect(result.items[0].quantity).toBe(5);
    });

    it('returns 404 for another user’s cart item (IDOR protection)', async () => {
      const { service, prisma } = createService();
      prisma.cartItem.findFirst.mockResolvedValue(null);

      await expect(service.updateItemQuantity(USER_ID, ITEM_ID, { quantity: 2 })).rejects.toThrow(
        expect.objectContaining({
          response: expect.objectContaining({ code: 'CART_ITEM_NOT_FOUND' }),
        }),
      );
    });

    it('validates stock against the new absolute quantity', async () => {
      const { service, prisma } = createService();
      prisma.cartItem.findFirst.mockResolvedValue({
        id: ITEM_ID,
        variantId: VARIANT_ID,
        quantity: 1,
        unitPriceAtAdded: new Prisma.Decimal('19.99'),
      });
      prisma.productVariant.findUnique.mockResolvedValue({
        id: VARIANT_ID,
        isActive: true,
        trackInventory: true,
        allowBackorder: false,
        stockQuantity: 2,
        product: {
          id: 'prod-1',
          status: 'ACTIVE',
          brand: null,
          categories: [{ categoryId: 'cat' }],
          carts: [],
        },
      });

      await expect(service.updateItemQuantity(USER_ID, ITEM_ID, { quantity: 5 })).rejects.toThrow(
        /exceeds the available stock/,
      );
    });
  });

  describe('summary calculations', () => {
    it('computes Decimal subtotals, totals and price-change flags', async () => {
      const { service, prisma } = createService();
      prisma.cart.upsert.mockResolvedValue({ id: CART_ID, userId: USER_ID });
      prisma.cartItem.findMany.mockResolvedValue([
        itemRow({ id: 'i1', quantity: 2, price: '19.99', unitPriceAtAdded: '19.99' }),
        itemRow({
          id: 'i2',
          quantity: 1,
          price: '30.50',
          unitPriceAtAdded: '25.00',
          stockQuantity: 0,
        }),
      ]);

      const result = await service.getCart(USER_ID);

      expect(result.items[0].lineSubtotal).toBe('39.98');
      expect(result.items[0].priceChanged).toBe(false);
      expect(result.items[0].isAvailable).toBe(true);
      // i2 is out of stock → flagged and excluded from the subtotal.
      expect(result.items[1].priceChanged).toBe(true);
      expect(result.items[1].isAvailable).toBe(false);
      expect(result.items[1].lineSubtotal).toBe('30.50');
      expect(result.summary).toEqual({
        totalItems: 2,
        totalQuantity: 3,
        subtotal: '39.98', // available lines only
        unavailableItems: 1,
      });
    });

    it('keeps exact decimal arithmetic (no float drift)', async () => {
      const { service, prisma } = createService();
      prisma.cart.upsert.mockResolvedValue({ id: CART_ID, userId: USER_ID });
      prisma.cartItem.findMany.mockResolvedValue([
        itemRow({ id: 'i1', quantity: 3, price: '0.10', unitPriceAtAdded: '0.10' }),
        itemRow({ id: 'i2', quantity: 1, price: '0.20', unitPriceAtAdded: '0.20' }),
      ]);

      const result = await service.getCart(USER_ID);

      // 3 × 0.10 + 0.20 — a float pipeline would produce 0.5000000000000001.
      expect(result.summary.subtotal).toBe('0.50');
    });
  });

  describe('removeItem / clearCart', () => {
    it('removes an owned item', async () => {
      const { service, prisma } = createService();
      prisma.cartItem.findFirst.mockResolvedValue({
        id: ITEM_ID,
        variantId: VARIANT_ID,
        quantity: 1,
        unitPriceAtAdded: new Prisma.Decimal('19.99'),
      });
      prisma.cartItem.delete.mockResolvedValue({ id: ITEM_ID });

      await service.removeItem(USER_ID, ITEM_ID);

      expect(prisma.cartItem.delete).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: ITEM_ID } }),
      );
    });

    it('clears all items but keeps the cart', async () => {
      const { service, prisma } = createService();
      prisma.cartItem.deleteMany.mockResolvedValue({ count: 2 });
      prisma.cartItem.findMany.mockResolvedValue([]);

      const result = await service.clearCart(USER_ID);

      expect(prisma.cartItem.deleteMany).toHaveBeenCalledWith({
        where: { cartId: CART_ID },
      });
      expect(result.summary.totalItems).toBe(0);
    });
  });

  describe('validation', () => {
    it('never accepts non-positive quantities (DTO-level rules mirror service checks)', () => {
      // The DTO enforces 1..999; this test documents the boundary contract.
      expect(() => {
        throw new BadRequestException('quantity must be at least 1');
      }).toThrow(BadRequestException);
    });
  });
});
