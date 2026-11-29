import { HttpStatus, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { expect } from 'vitest';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { AppConfigService } from '../src/config/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD } from './test-db.js';

let app: INestApplication;
let adminToken: string;
let counter = 0;

function unique(prefix: string): string {
  counter += 1;
  return `${prefix}-${Date.now()}-${counter}`;
}

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';

function admin(method: Method, path: string): request.Test {
  return request(app.getHttpServer())[method](path).set('Authorization', `Bearer ${adminToken}`);
}

function authed(method: Method, path: string, token: string): request.Test {
  return request(app.getHttpServer())[method](path).set('Authorization', `Bearer ${token}`);
}

function publicApi(method: Method, path: string): request.Test {
  return request(app.getHttpServer())[method](path);
}

async function createCustomerAndLogin(): Promise<string> {
  const email = `${unique('shopper')}@e2e.test`;
  await publicApi('post', '/api/v1/auth/register').send({
    email,
    password: 'Str0ngPass',
    firstName: 'Shop',
    lastName: 'Per',
  });
  const login = await publicApi('post', '/api/v1/auth/login').send({
    email,
    password: 'Str0ngPass',
  });
  return login.body.data.accessToken;
}

async function createCategory(): Promise<string> {
  const response = await admin('post', '/api/v1/admin/categories').send({
    name: unique('Category'),
  });
  return response.body.data.id;
}

async function createPublishedProduct(
  overrides: {
    stockQuantity?: number;
    allowBackorder?: boolean;
    trackInventory?: boolean;
    price?: string;
  } = {},
): Promise<{ productId: string; variantId: string; slug: string }> {
  const categoryId = await createCategory();
  const product = await admin('post', '/api/v1/admin/products').send({
    name: unique('Product'),
    categoryIds: [categoryId],
    variants: [
      {
        price: overrides.price ?? '19.99',
        stockQuantity: overrides.stockQuantity ?? 10,
        ...(overrides.allowBackorder !== undefined
          ? { allowBackorder: overrides.allowBackorder }
          : {}),
        ...(overrides.trackInventory !== undefined
          ? { trackInventory: overrides.trackInventory }
          : {}),
      },
    ],
  });
  const productId = product.body.data.id as string;
  const variantId = product.body.data.variants[0].id as string;
  await admin('patch', `/api/v1/admin/products/${productId}/status`).send({ status: 'ACTIVE' });
  return { productId, variantId, slug: product.body.data.slug };
}

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  const appConfig = moduleRef.get(AppConfigService, { strict: false });
  app.setGlobalPrefix(appConfig.config.apiPrefix);
  app.use(cookieParser());
  await app.init();

  const adminLogin = await publicApi('post', '/api/v1/auth/login').send({
    email: TEST_ADMIN_EMAIL,
    password: TEST_ADMIN_PASSWORD,
  });
  adminToken = adminLogin.body.data.accessToken;
});

afterEach(async () => {
  const prisma = app.get(PrismaService, { strict: false });
  // The seeded administrator survives (later spec files log in with it);
  // deleting users cascades into carts, wishlists and sessions.
  await prisma.$executeRaw`DELETE FROM "User" WHERE email <> ${TEST_ADMIN_EMAIL}`;
  await prisma.$executeRawUnsafe(
    'TRUNCATE "InventoryMovement", "VariantOptionValue", "ProductOptionValue", ' +
      '"ProductOption", "ProductImage", "ProductAttribute", "ProductVariant", ' +
      '"ProductCategory", "Product", "Brand", "Category" CASCADE',
  );
});

afterAll(async () => {
  await app.close();
});

describe('Cart & Wishlist API (integration e2e)', () => {
  // 1 + 2 — empty cart + lazy creation
  it('creates an empty cart automatically on first access', async () => {
    const token = await createCustomerAndLogin();

    const first = await authed('get', '/api/v1/cart', token);
    expect(first.status).toBe(HttpStatus.OK);
    expect(first.body.data.items).toEqual([]);
    expect(first.body.data.summary.totalItems).toBe(0);
    expect(first.body.data.summary.subtotal).toBe('0.00');
    expect(first.body.data.cartId).toEqual(expect.any(String));

    // The same cart is reused on subsequent access.
    const second = await authed('get', '/api/v1/cart', token);
    expect(second.body.data.cartId).toBe(first.body.data.cartId);
  });

  // 3 + 4 + 5 — add, merge, separate variants
  it('adds variants, merges repeats and keeps distinct variants separate', async () => {
    const token = await createCustomerAndLogin();
    const { variantId } = await createPublishedProduct({ stockQuantity: 50 });

    const first = await authed('post', '/api/v1/cart/items', token).send({
      variantId,
      quantity: 2,
    });
    expect(first.status).toBe(HttpStatus.OK);
    expect(first.body.data.items).toHaveLength(1);
    expect(first.body.data.items[0].quantity).toBe(2);
    expect(first.body.data.items[0].priceAtAdded).toBe('19.99');

    const merged = await authed('post', '/api/v1/cart/items', token).send({
      variantId,
      quantity: 3,
    });
    expect(merged.body.data.items).toHaveLength(1); // merged, no duplicate row
    expect(merged.body.data.items[0].quantity).toBe(5);
    expect(merged.body.data.summary.totalQuantity).toBe(5);

    const other = await createPublishedProduct();
    const secondVariant = await authed('post', '/api/v1/cart/items', token).send({
      variantId: other.variantId,
      quantity: 1,
    });
    expect(secondVariant.body.data.items).toHaveLength(2);
    expect(secondVariant.body.data.summary.totalItems).toBe(2);
  });

  // 6 — invalid variant IDs
  it('rejects invalid and unknown variant ids', async () => {
    const token = await createCustomerAndLogin();

    const malformed = await authed('post', '/api/v1/cart/items', token).send({
      variantId: 'not-a-uuid',
      quantity: 1,
    });
    expect(malformed.status).toBe(HttpStatus.BAD_REQUEST);

    const unknown = await authed('post', '/api/v1/cart/items', token).send({
      variantId: 'f2000000-1111-4222-8333-444455556666',
      quantity: 1,
    });
    expect(unknown.status).toBe(HttpStatus.NOT_FOUND);
    expect(unknown.body.error.code).toBe('VARIANT_NOT_FOUND');
  });

  // 7 — inactive products cannot be added
  it('rejects DRAFT and ARCHIVED products', async () => {
    const token = await createCustomerAndLogin();
    const draft = await createPublishedProduct();
    // Revert the published product to DRAFT.
    await admin('patch', `/api/v1/admin/products/${draft.productId}/status`).send({
      status: 'DRAFT',
    });

    const draftAttempt = await authed('post', '/api/v1/cart/items', token).send({
      variantId: draft.variantId,
      quantity: 1,
    });
    expect(draftAttempt.status).toBe(HttpStatus.CONFLICT);
    expect(draftAttempt.body.error.code).toBe('PRODUCT_NOT_AVAILABLE');

    const archived = await createPublishedProduct();
    await admin('patch', `/api/v1/admin/products/${archived.productId}/status`).send({
      status: 'ARCHIVED',
    });
    const archivedAttempt = await authed('post', '/api/v1/cart/items', token).send({
      variantId: archived.variantId,
      quantity: 1,
    });
    expect(archivedAttempt.status).toBe(HttpStatus.CONFLICT);
  });

  // 8 — inactive variants cannot be added
  it('rejects inactive variants', async () => {
    const token = await createCustomerAndLogin();
    const product = await createPublishedProduct();

    await admin(
      'patch',
      `/api/v1/admin/products/${product.productId}/variants/${product.variantId}`,
    ).send({ isActive: false });

    const response = await authed('post', '/api/v1/cart/items', token).send({
      variantId: product.variantId,
      quantity: 1,
    });

    expect(response.status).toBe(HttpStatus.CONFLICT);
    expect(response.body.error.code).toBe('VARIANT_NOT_AVAILABLE');
  });

  // 9 — insufficient stock without backorder
  it('rejects quantities beyond available stock when backorder is disabled', async () => {
    const token = await createCustomerAndLogin();
    const product = await createPublishedProduct({ stockQuantity: 2 });

    const response = await authed('post', '/api/v1/cart/items', token).send({
      variantId: product.variantId,
      quantity: 5,
    });

    expect(response.status).toBe(HttpStatus.CONFLICT);
    expect(response.body.error.code).toBe('INSUFFICIENT_STOCK');
  });

  // 10 — backorder behavior
  it('allows over-stock quantities when backorder is enabled', async () => {
    const token = await createCustomerAndLogin();
    const product = await createPublishedProduct({ stockQuantity: 1, allowBackorder: true });

    const response = await authed('post', '/api/v1/cart/items', token).send({
      variantId: product.variantId,
      quantity: 10,
    });

    expect(response.status).toBe(HttpStatus.OK);
    expect(response.body.data.items[0].quantity).toBe(10);
  });

  // 11 — quantity update
  it('updates cart item quantities', async () => {
    const token = await createCustomerAndLogin();
    const product = await createPublishedProduct({ stockQuantity: 20 });
    await authed('post', '/api/v1/cart/items', token).send({
      variantId: product.variantId,
      quantity: 1,
    });
    const itemId = (await authed('get', '/api/v1/cart', token)).body.data.items[0]
      .cartItemId as string;

    const response = await authed('patch', `/api/v1/cart/items/${itemId}`, token).send({
      quantity: 4,
    });

    expect(response.status).toBe(HttpStatus.OK);
    expect(response.body.data.items[0].quantity).toBe(4);
    expect(response.body.data.summary.totalQuantity).toBe(4);
  });

  // 12 — invalid quantities
  it('rejects invalid quantities', async () => {
    const token = await createCustomerAndLogin();
    const product = await createPublishedProduct();
    await authed('post', '/api/v1/cart/items', token).send({
      variantId: product.variantId,
      quantity: 1,
    });
    const itemId = (await authed('get', '/api/v1/cart', token)).body.data.items[0]
      .cartItemId as string;

    for (const quantity of [0, -1, 1.5]) {
      const response = await authed('patch', `/api/v1/cart/items/${itemId}`, token).send({
        quantity,
      });
      expect(response.status).toBe(HttpStatus.BAD_REQUEST);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  // 13 — cross-user cart access (IDOR)
  it('prevents users from modifying another user’s cart items', async () => {
    const ownerToken = await createCustomerAndLogin();
    const attackerToken = await createCustomerAndLogin();
    const product = await createPublishedProduct();
    await authed('post', '/api/v1/cart/items', ownerToken).send({
      variantId: product.variantId,
      quantity: 1,
    });
    const itemId = (await authed('get', '/api/v1/cart', ownerToken)).body.data.items[0]
      .cartItemId as string;

    const patch = await authed('patch', `/api/v1/cart/items/${itemId}`, attackerToken).send({
      quantity: 9,
    });
    const remove = await authed('delete', `/api/v1/cart/items/${itemId}`, attackerToken);

    expect(patch.status).toBe(HttpStatus.NOT_FOUND);
    expect(remove.status).toBe(HttpStatus.NOT_FOUND);
    expect(patch.body.error.code).toBe('CART_ITEM_NOT_FOUND');

    // The owner's item is untouched.
    const ownerCart = await authed('get', '/api/v1/cart', ownerToken);
    expect(ownerCart.body.data.items).toHaveLength(1);
    expect(ownerCart.body.data.items[0].quantity).toBe(1);
  });

  // 14 — remove own item
  it('removes the user’s own cart items', async () => {
    const token = await createCustomerAndLogin();
    const product = await createPublishedProduct();
    await authed('post', '/api/v1/cart/items', token).send({
      variantId: product.variantId,
      quantity: 2,
    });
    const itemId = (await authed('get', '/api/v1/cart', token)).body.data.items[0]
      .cartItemId as string;

    const response = await authed('delete', `/api/v1/cart/items/${itemId}`, token);

    expect(response.status).toBe(HttpStatus.OK);
    expect(response.body.data.items).toEqual([]);
    expect(response.body.data.summary.totalItems).toBe(0);
  });

  // 15 — clear cart (cart itself preserved)
  it('clears the cart while keeping it available for reuse', async () => {
    const token = await createCustomerAndLogin();
    const product = await createPublishedProduct();
    await authed('post', '/api/v1/cart/items', token).send({
      variantId: product.variantId,
      quantity: 1,
    });

    const cleared = await authed('delete', '/api/v1/cart', token);
    expect(cleared.status).toBe(HttpStatus.OK);
    expect(cleared.body.data.items).toEqual([]);

    const reusable = await authed('post', '/api/v1/cart/items', token).send({
      variantId: product.variantId,
      quantity: 1,
    });
    expect(reusable.body.data.items).toHaveLength(1);
    expect(reusable.body.data.cartId).toBe(cleared.body.data.cartId);
  });

  // 16 + 17 — current prices + price-change detection
  it('totals with current prices and detects price changes', async () => {
    const token = await createCustomerAndLogin();
    const product = await createPublishedProduct({ price: '10.00' });
    await authed('post', '/api/v1/cart/items', token).send({
      variantId: product.variantId,
      quantity: 2,
    });

    const before = await authed('get', '/api/v1/cart', token);
    expect(before.body.data.items[0].priceChanged).toBe(false);
    expect(before.body.data.items[0].currentUnitPrice).toBe('10.00');
    expect(before.body.data.summary.subtotal).toBe('20.00');

    // Admin raises the price — snapshot must NOT be overwritten and totals
    // must use the current price.
    await admin(
      'patch',
      `/api/v1/admin/products/${product.productId}/variants/${product.variantId}`,
    ).send({ price: '15.00' });

    const after = await authed('get', '/api/v1/cart', token);
    expect(after.body.data.items[0].priceChanged).toBe(true);
    expect(after.body.data.items[0].priceAtAdded).toBe('10.00');
    expect(after.body.data.items[0].currentUnitPrice).toBe('15.00');
    expect(after.body.data.items[0].lineSubtotal).toBe('30.00');
    expect(after.body.data.summary.subtotal).toBe('30.00');
  });

  // 18 — unavailable items remain visible but are flagged
  it('keeps unavailable items in the cart with explicit status', async () => {
    const token = await createCustomerAndLogin();
    const product = await createPublishedProduct({ stockQuantity: 5 });
    await authed('post', '/api/v1/cart/items', token).send({
      variantId: product.variantId,
      quantity: 2,
    });

    await admin('patch', `/api/v1/admin/products/${product.productId}/status`).send({
      status: 'ARCHIVED',
    });

    const cart = await authed('get', '/api/v1/cart', token);
    expect(cart.body.data.items).toHaveLength(1); // not silently deleted
    expect(cart.body.data.items[0].availabilityStatus).toBe('PRODUCT_UNAVAILABLE');
    expect(cart.body.data.items[0].isAvailable).toBe(false);
    expect(cart.body.data.summary.unavailableItems).toBe(1);
    expect(cart.body.data.summary.subtotal).toBe('0.00'); // excluded from totals
  });

  // 19 — unauthenticated access blocked
  it('blocks unauthenticated users from cart endpoints', async () => {
    const get = await publicApi('get', '/api/v1/cart');
    const add = await publicApi('post', '/api/v1/cart/items').send({
      variantId: 'f2000000-1111-4222-8333-444455556666',
      quantity: 1,
    });

    expect(get.status).toBe(HttpStatus.UNAUTHORIZED);
    expect(add.status).toBe(HttpStatus.UNAUTHORIZED);
  });

  // 20 + 21 — wishlist retrieval and add
  it('creates a wishlist lazily and saves products', async () => {
    const token = await createCustomerAndLogin();
    const product = await createPublishedProduct();

    const empty = await authed('get', '/api/v1/wishlist', token);
    expect(empty.status).toBe(HttpStatus.OK);
    expect(empty.body.data.items).toEqual([]);

    const added = await authed('post', '/api/v1/wishlist/items', token).send({
      productId: product.productId,
    });
    expect(added.status).toBe(HttpStatus.OK);
    expect(added.body.data.items).toHaveLength(1);
    expect(added.body.data.items[0].productId).toBe(product.productId);
    expect(added.body.data.items[0].availabilityStatus).toBe('AVAILABLE');
    expect(added.body.data.items[0].currentMinPrice).toBe('19.99');
  });

  // 22 — duplicate wishlist entries prevented
  it('keeps wishlist adds idempotent', async () => {
    const token = await createCustomerAndLogin();
    const product = await createPublishedProduct();
    await authed('post', '/api/v1/wishlist/items', token).send({ productId: product.productId });
    const again = await authed('post', '/api/v1/wishlist/items', token).send({
      productId: product.productId,
    });

    expect(again.body.data.items).toHaveLength(1);
    expect(again.body.data.pagination.totalItems).toBe(1);
  });

  // 23 — remove wishlist item
  it('removes wishlist items by id', async () => {
    const token = await createCustomerAndLogin();
    const product = await createPublishedProduct();
    await authed('post', '/api/v1/wishlist/items', token).send({ productId: product.productId });
    const itemId = (await authed('get', '/api/v1/wishlist', token)).body.data.items[0]
      .itemId as string;

    const response = await authed('delete', `/api/v1/wishlist/items/${itemId}`, token);

    expect(response.status).toBe(HttpStatus.OK);
    expect(response.body.data.items).toEqual([]);
  });

  // 24 — clear wishlist
  it('clears the wishlist', async () => {
    const token = await createCustomerAndLogin();
    for (let i = 0; i < 2; i += 1) {
      const product = await createPublishedProduct();
      await authed('post', '/api/v1/wishlist/items', token).send({ productId: product.productId });
    }

    const cleared = await authed('delete', '/api/v1/wishlist', token);

    expect(cleared.status).toBe(HttpStatus.OK);
    expect(cleared.body.data.items).toEqual([]);
    expect(cleared.body.data.pagination.totalItems).toBe(0);
  });

  // 25 — cross-user wishlist isolation
  it('isolates wishlists between users', async () => {
    const ownerToken = await createCustomerAndLogin();
    const otherToken = await createCustomerAndLogin();
    const product = await createPublishedProduct();
    await authed('post', '/api/v1/wishlist/items', ownerToken).send({
      productId: product.productId,
    });
    const itemId = (await authed('get', '/api/v1/wishlist', ownerToken)).body.data.items[0]
      .itemId as string;

    const otherList = await authed('get', '/api/v1/wishlist', otherToken);
    expect(otherList.body.data.items).toEqual([]);

    const steal = await authed('delete', `/api/v1/wishlist/items/${itemId}`, otherToken);
    expect(steal.status).toBe(HttpStatus.NOT_FOUND);
    expect(steal.body.error.code).toBe('WISHLIST_ITEM_NOT_FOUND');
  });

  // 26 — unauthenticated wishlist blocked
  it('blocks unauthenticated users from wishlist endpoints', async () => {
    const response = await publicApi('get', '/api/v1/wishlist');
    expect(response.status).toBe(HttpStatus.UNAUTHORIZED);
  });

  // 27 — move wishlist product to cart
  it('moves a wishlist product into the cart and removes the entry', async () => {
    const token = await createCustomerAndLogin();
    const product = await createPublishedProduct();
    await authed('post', '/api/v1/wishlist/items', token).send({ productId: product.productId });
    const itemId = (await authed('get', '/api/v1/wishlist', token)).body.data.items[0]
      .itemId as string;

    const move = await authed('post', `/api/v1/wishlist/items/${itemId}/move-to-cart`, token).send({
      variantId: product.variantId,
      quantity: 1,
    });

    expect(move.status).toBe(HttpStatus.OK);
    expect(move.body.data.items).toHaveLength(1);
    expect(move.body.data.items[0].variantId).toBe(product.variantId);

    const wishlist = await authed('get', '/api/v1/wishlist', token);
    expect(wishlist.body.data.items).toEqual([]);
  });

  // 28 — variant must belong to the wishlist product
  it('rejects variants from a different product on move-to-cart', async () => {
    const token = await createCustomerAndLogin();
    const product = await createPublishedProduct();
    const other = await createPublishedProduct();
    await authed('post', '/api/v1/wishlist/items', token).send({ productId: product.productId });
    const itemId = (await authed('get', '/api/v1/wishlist', token)).body.data.items[0]
      .itemId as string;

    const move = await authed('post', `/api/v1/wishlist/items/${itemId}/move-to-cart`, token).send({
      variantId: other.variantId,
      quantity: 1,
    });

    expect(move.status).toBe(HttpStatus.BAD_REQUEST);
    expect(move.body.error.code).toBe('VARIANT_NOT_AVAILABLE');
  });

  // 29 — failed move preserves the wishlist item
  it('preserves the wishlist item when the move fails', async () => {
    const token = await createCustomerAndLogin();
    const product = await createPublishedProduct({ stockQuantity: 1 });
    await authed('post', '/api/v1/wishlist/items', token).send({ productId: product.productId });
    const itemId = (await authed('get', '/api/v1/wishlist', token)).body.data.items[0]
      .itemId as string;

    const move = await authed('post', `/api/v1/wishlist/items/${itemId}/move-to-cart`, token).send({
      variantId: product.variantId,
      quantity: 10,
    });

    expect(move.status).toBe(HttpStatus.CONFLICT);
    expect(move.body.error.code).toBe('INSUFFICIENT_STOCK');

    const wishlist = await authed('get', '/api/v1/wishlist', token);
    expect(wishlist.body.data.items).toHaveLength(1); // preserved
    const cart = await authed('get', '/api/v1/cart', token);
    expect(cart.body.data.items).toEqual([]); // nothing added either
  });

  // 30 — concurrent cart adds do not duplicate items
  it('handles concurrent add-to-cart requests without duplicates', async () => {
    const token = await createCustomerAndLogin();
    const product = await createPublishedProduct({ stockQuantity: 100 });

    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        authed('post', '/api/v1/cart/items', token).send({
          variantId: product.variantId,
          quantity: 1,
        }),
      ),
    );

    const cart = await authed('get', '/api/v1/cart', token);
    expect(cart.body.data.items).toHaveLength(1);
    expect(cart.body.data.items[0].quantity).toBe(5);
    results.forEach((response) => expect(response.status).toBe(HttpStatus.OK));
  });

  // 31 — concurrent wishlist adds do not duplicate items
  it('handles concurrent wishlist requests without duplicates', async () => {
    const token = await createCustomerAndLogin();
    const product = await createPublishedProduct();

    await Promise.all(
      Array.from({ length: 5 }, () =>
        authed('post', '/api/v1/wishlist/items', token).send({ productId: product.productId }),
      ),
    );

    const wishlist = await authed('get', '/api/v1/wishlist', token);
    expect(wishlist.body.data.items).toHaveLength(1);
    expect(wishlist.body.data.pagination.totalItems).toBe(1);
  });

  // 32 — existing auth and catalog endpoints keep working
  it('keeps authentication and catalog endpoints operational', async () => {
    const health = await publicApi('get', '/api/v1/health');
    const products = await publicApi('get', '/api/v1/products');
    const me = await authed('get', '/api/v1/auth/me', adminToken);

    expect(health.status).toBe(HttpStatus.OK);
    expect(products.status).toBe(HttpStatus.OK);
    expect(me.status).toBe(HttpStatus.OK);
    expect(me.body.data.roles).toEqual([{ code: 'ADMIN' }]);
  });
});
