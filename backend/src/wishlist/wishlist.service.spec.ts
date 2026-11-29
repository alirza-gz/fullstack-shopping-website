import { BadRequestException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { WishlistService } from './wishlist.service.js';

const USER_ID = 'b8888888-1111-4222-8333-444455556666';
const WISHLIST_ID = 'c9999999-1111-4222-8333-444455556666';
const PRODUCT_ID = 'd0000000-1111-4222-8333-444455556666';
const ITEM_ID = 'e1000000-1111-4222-8333-444455556666';
const VARIANT_ID = 'f2000000-1111-4222-8333-444455556666';

type PrismaStub = {
  wishlist: { upsert: ReturnType<typeof vi.fn> };
  wishlistItem: {
    findMany: ReturnType<typeof vi.fn>;
    count: ReturnType<typeof vi.fn>;
    findFirst: ReturnType<typeof vi.fn>;
    upsert: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
    deleteMany: ReturnType<typeof vi.fn>;
  };
  product: { findUnique: ReturnType<typeof vi.fn> };
  productVariant: {
    findUnique: ReturnType<typeof vi.fn>;
    findUniqueOrThrow: ReturnType<typeof vi.fn>;
  };
  cart: { upsert: ReturnType<typeof vi.fn>; findUnique: ReturnType<typeof vi.fn> };
  cartItem: {
    findUnique: ReturnType<typeof vi.fn>;
    findFirst: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  $transaction: ReturnType<typeof vi.fn>;
};

function wishlistItemRow(overrides: { status?: string; id?: string; productId?: string } = {}) {
  return {
    id: overrides.id ?? ITEM_ID,
    wishlistId: WISHLIST_ID,
    productId: overrides.productId ?? PRODUCT_ID,
    createdAt: new Date(),
    product: {
      id: overrides.productId ?? PRODUCT_ID,
      name: 'Product',
      slug: 'product',
      status: overrides.status ?? 'ACTIVE',
      priceMin: new Prisma.Decimal('19.99'),
      brand: { name: 'Brand', slug: 'brand', isActive: true },
      categories: [{ categoryId: 'cat' }],
      images: [{ imageUrl: 'https://cdn.example.com/x.jpg' }],
      variants: [{ trackInventory: true, allowBackorder: false, stockQuantity: 5 }],
    },
  };
}

function createService(): { service: WishlistService; prisma: PrismaStub } {
  const prisma: PrismaStub = {
    wishlist: { upsert: vi.fn().mockResolvedValue({ id: WISHLIST_ID, userId: USER_ID }) },
    wishlistItem: {
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
      findFirst: vi.fn().mockResolvedValue(null),
      upsert: vi.fn().mockResolvedValue({ id: ITEM_ID }),
      delete: vi.fn(),
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    product: { findUnique: vi.fn().mockResolvedValue({ id: PRODUCT_ID }) },
    productVariant: {
      findUnique: vi.fn().mockResolvedValue(null),
      findUniqueOrThrow: vi.fn().mockResolvedValue({ price: new Prisma.Decimal('19.99') }),
    },
    cart: {
      upsert: vi.fn().mockResolvedValue({ id: CART_ID_NOWHERE }),
      findUnique: vi.fn().mockResolvedValue(null),
    },
    cartItem: {
      findUnique: vi.fn().mockResolvedValue(null),
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn(),
      update: vi.fn(),
    },
    $transaction: vi.fn(async (operations: unknown) => {
      // Support the array (getWishlist) and interactive (moveToCart) forms.
      if (Array.isArray(operations)) return Promise.all(operations);
      return (operations as (tx: PrismaStub) => unknown)(prisma);
    }),
  };
  return { service: new WishlistService(prisma as unknown as PrismaService), prisma };
}

const CART_ID_NOWHERE = 'a1234567-1111-4222-8333-444455556666';

describe('WishlistService', () => {
  describe('getWishlist (lazy creation + availability)', () => {
    it('creates the wishlist lazily and returns an empty page', async () => {
      const { service } = createService();

      const result = await service.getWishlist(USER_ID, {});

      expect(result.wishlistId).toBe(WISHLIST_ID);
      expect(result.items).toEqual([]);
      expect(result.pagination.totalItems).toBe(0);
    });

    it('reports archived products as UNAVAILABLE instead of hiding them', async () => {
      const { service, prisma } = createService();
      prisma.wishlistItem.findMany.mockResolvedValue([wishlistItemRow({ status: 'ARCHIVED' })]);
      prisma.wishlistItem.count.mockResolvedValue(1);

      const result = await service.getWishlist(USER_ID, {});

      expect(result.items[0].availabilityStatus).toBe('UNAVAILABLE');
      expect(result.items[0].currentMinPrice).toBeNull();
    });

    it('reports available products with the current minimum price', async () => {
      const { service, prisma } = createService();
      prisma.wishlistItem.findMany.mockResolvedValue([wishlistItemRow()]);
      prisma.wishlistItem.count.mockResolvedValue(1);

      const result = await service.getWishlist(USER_ID, {});

      expect(result.items[0].availabilityStatus).toBe('AVAILABLE');
      expect(result.items[0].currentMinPrice).toBe('19.99');
      expect(result.items[0].brand).toEqual({ name: 'Brand', slug: 'brand' });
    });
  });

  describe('addItem (idempotency)', () => {
    it('saves a product with an upsert — duplicate requests stay single', async () => {
      const { service, prisma } = createService();

      await service.addItem(USER_ID, { productId: PRODUCT_ID });

      expect(prisma.wishlistItem.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { wishlistId_productId: { wishlistId: WISHLIST_ID, productId: PRODUCT_ID } },
          update: {},
        }),
      );
    });

    it('rejects unknown products with PRODUCT_NOT_FOUND', async () => {
      const { service, prisma } = createService();
      prisma.product.findUnique.mockResolvedValue(null);

      await expect(service.addItem(USER_ID, { productId: PRODUCT_ID })).rejects.toThrow(
        expect.objectContaining({
          response: expect.objectContaining({ code: 'PRODUCT_NOT_FOUND' }),
        }),
      );
    });
  });

  describe('removeItem / ownership', () => {
    it('removes an owned item', async () => {
      const { service, prisma } = createService();
      prisma.wishlistItem.findFirst.mockResolvedValue({ id: ITEM_ID, productId: PRODUCT_ID });
      prisma.wishlistItem.delete.mockResolvedValue({ id: ITEM_ID });

      await service.removeItem(USER_ID, ITEM_ID);

      expect(prisma.wishlistItem.delete).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: ITEM_ID } }),
      );
    });

    it('returns 404 for another user’s wishlist item (IDOR protection)', async () => {
      const { service, prisma } = createService();
      prisma.wishlistItem.findFirst.mockResolvedValue(null);

      await expect(service.removeItem(USER_ID, ITEM_ID)).rejects.toThrow(
        expect.objectContaining({
          response: expect.objectContaining({ code: 'WISHLIST_ITEM_NOT_FOUND' }),
        }),
      );
      expect(prisma.wishlistItem.delete).not.toHaveBeenCalled();
    });
  });

  describe('moveToCart', () => {
    function setupMove(prisma: PrismaStub): void {
      prisma.wishlistItem.findFirst.mockResolvedValue({ id: ITEM_ID, productId: PRODUCT_ID });
      prisma.productVariant.findUnique.mockResolvedValue({
        id: VARIANT_ID,
        productId: PRODUCT_ID,
        isActive: true,
        trackInventory: true,
        allowBackorder: false,
        stockQuantity: 10,
        product: {
          id: PRODUCT_ID,
          status: 'ACTIVE',
          brand: null,
          categories: [{ categoryId: 'cat' }],
        },
      });
      prisma.cart.upsert.mockResolvedValue({ id: CART_ID_NOWHERE });
      prisma.cartItem.findUnique.mockResolvedValue(null); // no existing cart line
      prisma.productVariant.findUniqueOrThrow.mockResolvedValue({
        price: new Prisma.Decimal('19.99'),
      });
    }

    it('adds to cart and removes the wishlist item in one transaction', async () => {
      const { service, prisma } = createService();
      setupMove(prisma);

      await service.moveToCart(USER_ID, ITEM_ID, { variantId: VARIANT_ID, quantity: 2 });

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.cartItem.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ quantity: 2 }) }),
      );
      expect(prisma.wishlistItem.delete).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: ITEM_ID } }),
      );
    });

    it('rejects variants that belong to a different product', async () => {
      const { service, prisma } = createService();
      setupMove(prisma);
      prisma.productVariant.findUnique.mockResolvedValue({
        id: VARIANT_ID,
        productId: 'other-product',
        isActive: true,
        trackInventory: true,
        allowBackorder: false,
        stockQuantity: 10,
        product: {
          id: 'other-product',
          status: 'ACTIVE',
          brand: null,
          categories: [{ categoryId: 'c' }],
        },
      });

      await expect(
        service.moveToCart(USER_ID, ITEM_ID, { variantId: VARIANT_ID, quantity: 1 }),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.wishlistItem.delete).not.toHaveBeenCalled();
    });

    it('preserves the wishlist item when the cart write fails (rollback)', async () => {
      const { service, prisma } = createService();
      setupMove(prisma);
      prisma.$transaction.mockRejectedValue(new Error('rollback'));

      await expect(
        service.moveToCart(USER_ID, ITEM_ID, { variantId: VARIANT_ID, quantity: 1 }),
      ).rejects.toThrow('rollback');
      // The wishlist item delete happens INSIDE the transaction callback —
      // a rollback leaves it untouched (prisma-level guarantee), and the
      // service performs no separate cleanup write.
      expect(prisma.wishlistItem.delete).not.toHaveBeenCalled();
    });

    it('rejects insufficient stock before any write', async () => {
      const { service, prisma } = createService();
      setupMove(prisma);
      prisma.productVariant.findUnique.mockResolvedValue({
        id: VARIANT_ID,
        productId: PRODUCT_ID,
        isActive: true,
        trackInventory: true,
        allowBackorder: false,
        stockQuantity: 1,
        product: {
          id: PRODUCT_ID,
          status: 'ACTIVE',
          brand: null,
          categories: [{ categoryId: 'cat' }],
        },
      });

      await expect(
        service.moveToCart(USER_ID, ITEM_ID, { variantId: VARIANT_ID, quantity: 5 }),
      ).rejects.toThrow(/exceeds the available stock/);
      expect(prisma.wishlistItem.delete).not.toHaveBeenCalled();
    });
  });

  describe('clearWishlist', () => {
    it('clears items but keeps the wishlist', async () => {
      const { service, prisma } = createService();

      await service.clearWishlist(USER_ID);

      expect(prisma.wishlistItem.deleteMany).toHaveBeenCalledWith({
        where: { wishlistId: WISHLIST_ID },
      });
    });
  });
});
