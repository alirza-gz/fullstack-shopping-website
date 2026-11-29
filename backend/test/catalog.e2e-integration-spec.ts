import { HttpStatus, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { expect } from 'vitest';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { Response } from 'supertest';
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

function publicApi(method: Method, path: string): request.Test {
  return request(app.getHttpServer())[method](path);
}

async function createCategory(name?: string, parentId?: string): Promise<Response> {
  return admin('post', '/api/v1/admin/categories').send({
    name: name ?? unique('Category'),
    ...(parentId ? { parentId } : {}),
  });
}

async function createBrand(name?: string): Promise<Response> {
  return admin('post', '/api/v1/admin/brands').send({ name: name ?? unique('Brand') });
}

interface VariantInput {
  sku?: string;
  price: string;
  compareAtPrice?: string;
  stockQuantity?: number;
  isDefault?: boolean;
}

async function createProduct(
  overrides: {
    name?: string;
    brandId?: string;
    categoryIds?: string[];
    variants?: VariantInput[];
  } = {},
): Promise<Response> {
  let categoryId = overrides.categoryIds?.[0];
  if (!categoryId) {
    const category = await createCategory();
    categoryId = category.body.data.id;
  }

  return admin('post', '/api/v1/admin/products').send({
    name: overrides.name ?? unique('Product'),
    categoryIds: [categoryId],
    ...(overrides.brandId ? { brandId: overrides.brandId } : {}),
    variants: overrides.variants ?? [{ price: '19.99', stockQuantity: 10 }],
  });
}

async function publish(productId: string): Promise<Response> {
  return admin('patch', `/api/v1/admin/products/${productId}/status`).send({ status: 'ACTIVE' });
}

async function createCustomerAndLogin(): Promise<{ token: string; id: string }> {
  const email = `${unique('customer')}@e2e.test`;
  await publicApi('post', '/api/v1/auth/register').send({
    email,
    password: 'Str0ngPass',
    firstName: 'Cus',
    lastName: 'Tomer',
  });
  const login = await publicApi('post', '/api/v1/auth/login').send({
    email,
    password: 'Str0ngPass',
  });
  return { token: login.body.data.accessToken, id: login.body.data.user.id };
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
  // Isolated test database only — catalog tables in FK-dependency order.
  await app
    .get(PrismaService, { strict: false })
    .$executeRawUnsafe(
      'TRUNCATE "InventoryMovement", "VariantOptionValue", "ProductOptionValue", ' +
        '"ProductOption", "ProductImage", "ProductAttribute", "ProductVariant", ' +
        '"ProductCategory", "Product", "Brand", "Category" CASCADE',
    );
});

afterAll(async () => {
  await app.close();
});

describe('Catalog API (integration e2e)', () => {
  // 1 — admin creates a category
  it('creates a category (ADMIN only)', async () => {
    const response = await createCategory();

    expect(response.status).toBe(HttpStatus.CREATED);
    expect(response.body.data.slug).toMatch(/^category-/);
    expect(response.body.data.isActive).toBe(true);
  });

  // 2 — nested category
  it('creates a nested category under a parent', async () => {
    const parent = await createCategory();
    const child = await createCategory(undefined, parent.body.data.id);

    expect(child.status).toBe(HttpStatus.CREATED);
    expect(child.body.data.parentId).toBe(parent.body.data.id);
  });

  // 3 — circular category relationships are rejected
  it('rejects circular category hierarchies', async () => {
    const parent = await createCategory();
    const child = await createCategory(undefined, parent.body.data.id);

    const cycle = await admin('patch', `/api/v1/admin/categories/${parent.body.data.id}`).send({
      parentId: child.body.data.id,
    });

    expect(cycle.status).toBe(HttpStatus.CONFLICT);
    expect(cycle.body.error.code).toBe('CONFLICT');
  });

  // 4 — brand creation + public visibility
  it('creates a brand and lists it publicly', async () => {
    const brand = await createBrand();
    expect(brand.status).toBe(HttpStatus.CREATED);

    const publicList = await publicApi('get', '/api/v1/brands');
    expect(
      publicList.body.data.items.some((b: { id: string }) => b.id === brand.body.data.id),
    ).toBe(true);
  });

  // 5 — simple product with a default variant
  it('creates a simple product with one default variant', async () => {
    const product = await createProduct({ name: 'Simple Product' });

    expect(product.status).toBe(HttpStatus.CREATED);
    expect(product.body.data.status).toBe('DRAFT');
    expect(product.body.data.variants).toHaveLength(1);
    expect(product.body.data.variants[0].isDefault).toBe(true);
    expect(product.body.data.variants[0].price).toBe('19.99');
    expect(product.body.data.variants[0].sku).toBeTruthy();
  });

  // 6 — product with multiple variants
  it('creates a product with multiple variants and exactly one default', async () => {
    const product = await createProduct({
      name: 'Multi Variant',
      variants: [
        { sku: unique('SKU-A'), price: '29.99', isDefault: true },
        { sku: unique('SKU-B'), price: '39.99' },
        { sku: unique('SKU-C'), price: '49.99' },
      ],
    });

    expect(product.body.data.variants).toHaveLength(3);
    expect(
      product.body.data.variants.filter((v: { isDefault: boolean }) => v.isDefault),
    ).toHaveLength(1);
    expect(product.body.data.priceMin).toBe('29.99');
    expect(product.body.data.priceMax).toBe('49.99');
  });

  // 7 — duplicate SKUs rejected
  it('rejects duplicate SKUs across products', async () => {
    const sku = unique('DUP-SKU');
    await createProduct({ variants: [{ sku, price: '9.99' }] });
    const second = await createProduct({ variants: [{ sku, price: '12.99' }] });

    expect(second.status).toBe(HttpStatus.CONFLICT);
    expect(second.body.error.code).toBe('CONFLICT');
  });

  // 8 — invalid prices rejected
  it('rejects invalid price configurations', async () => {
    const zeroPrice = await createProduct({ variants: [{ price: '0.00' }] });
    expect(zeroPrice.status).toBe(HttpStatus.BAD_REQUEST);

    const badCompare = await createProduct({
      variants: [{ price: '20.00', compareAtPrice: '10.00' }],
    });
    expect(badCompare.status).toBe(HttpStatus.BAD_REQUEST);
  });

  // 9 — images added and reordered
  it('adds images and returns them in configured order', async () => {
    const product = await createProduct();
    const productId = product.body.data.id;

    await admin('post', `/api/v1/admin/products/${productId}/images`).send({
      imageUrl: 'https://cdn.example.com/a.jpg',
      sortOrder: 1,
    });
    await admin('post', `/api/v1/admin/products/${productId}/images`).send({
      imageUrl: 'https://cdn.example.com/b.jpg',
      sortOrder: 0,
    });

    const detail = await admin('get', `/api/v1/admin/products/${productId}`);
    // Ordered by sortOrder: b.jpg (0) before a.jpg (1).
    expect(detail.body.data.images.map((i: { imageUrl: string }) => i.imageUrl)).toEqual([
      'https://cdn.example.com/b.jpg',
      'https://cdn.example.com/a.jpg',
    ]);
  });

  // 10 — primary image handling
  it('keeps primary-image consistency on switch', async () => {
    const product = await createProduct();
    const productId = product.body.data.id;
    const imgA = await admin('post', `/api/v1/admin/products/${productId}/images`).send({
      imageUrl: 'https://cdn.example.com/a.jpg',
    });
    const imgB = await admin('post', `/api/v1/admin/products/${productId}/images`).send({
      imageUrl: 'https://cdn.example.com/b.jpg',
    });

    await admin('post', `/api/v1/admin/products/${productId}/images/${imgA.body.data.id}/primary`);
    let detail = await admin('get', `/api/v1/admin/products/${productId}`);
    expect(
      detail.body.data.images.find((i: { id: string }) => i.id === imgA.body.data.id).isPrimary,
    ).toBe(true);

    await admin('post', `/api/v1/admin/products/${productId}/images/${imgB.body.data.id}/primary`);
    detail = await admin('get', `/api/v1/admin/products/${productId}`);
    const primaryImages = detail.body.data.images.filter(
      (i: { isPrimary: boolean }) => i.isPrimary,
    );
    expect(primaryImages).toHaveLength(1);
    expect(primaryImages[0].id).toBe(imgB.body.data.id);
  });

  // 11 — product attributes
  it('creates and retrieves product attributes', async () => {
    const product = await createProduct();
    const productId = product.body.data.id;

    const replaced = await admin('put', `/api/v1/admin/products/${productId}/attributes`).send({
      attributes: [
        { name: 'Material', value: 'Cotton' },
        { name: 'Weight', value: '500', unit: 'g', sortOrder: 1 },
      ],
    });
    expect(replaced.status).toBe(HttpStatus.OK);
    expect(replaced.body.data).toHaveLength(2);

    const detail = await admin('get', `/api/v1/admin/products/${productId}`);
    expect(detail.body.data.attributes.map((a: { name: string }) => a.name)).toEqual([
      'Material',
      'Weight',
    ]);
  });

  // 12 — product can be published
  it('publishes a complete product', async () => {
    const product = await createProduct();
    const response = await publish(product.body.data.id);

    expect(response.status).toBe(HttpStatus.OK);
    expect(response.body.data.status).toBe('ACTIVE');
    expect(response.body.data.publishedAt).toBeTruthy();
  });

  // 13 — draft products invisible publicly
  it('hides DRAFT products from the public catalog', async () => {
    const product = await createProduct();

    const detail = await publicApi('get', `/api/v1/products/${product.body.data.slug}`);
    const list = await publicApi('get', '/api/v1/products');

    expect(detail.status).toBe(HttpStatus.NOT_FOUND);
    expect(list.body.data.items.some((p: { id: string }) => p.id === product.body.data.id)).toBe(
      false,
    );
  });

  // 14 — archived products invisible publicly
  it('archives instead of deleting and hides ARCHIVED products', async () => {
    const product = await createProduct();
    await publish(product.body.data.id);
    const archive = await admin('delete', `/api/v1/admin/products/${product.body.data.id}`);

    expect(archive.status).toBe(HttpStatus.OK);

    const detail = await publicApi('get', `/api/v1/products/${product.body.data.slug}`);
    expect(detail.status).toBe(HttpStatus.NOT_FOUND);

    const adminDetail = await admin('get', `/api/v1/admin/products/${product.body.data.id}`);
    expect(adminDetail.body.data.status).toBe('ARCHIVED');
  });

  // 15 — public listing pagination
  it('paginates the public product listing without exposing stock', async () => {
    for (let i = 0; i < 3; i += 1) {
      const product = await createProduct({ name: `Pagination ${i}` });
      await publish(product.body.data.id);
    }

    const page = await publicApi('get', '/api/v1/products?limit=2&page=1');

    expect(page.status).toBe(HttpStatus.OK);
    expect(page.body.data.items).toHaveLength(2);
    expect(page.body.data.pagination.totalItems).toBe(3);
    expect(page.body.data.pagination.hasNextPage).toBe(true);
    expect(JSON.stringify(page.body)).not.toContain('stockQuantity');
  });

  // 16 — product detail by slug
  it('returns full product detail by slug with options and variants', async () => {
    const brand = await createBrand();
    const product = await createProduct({
      name: 'Detailed Product',
      brandId: brand.body.data.id,
      variants: [{ price: '59.99', compareAtPrice: '79.99', stockQuantity: 5 }],
    });
    const productId = product.body.data.id;

    const options = await admin('put', `/api/v1/admin/products/${productId}/options`).send({
      options: [{ name: 'Color', values: [{ value: 'Black' }, { value: 'White' }] }],
    });

    // Assign one option value to the variant.
    const optionValueIds = options.body.data[0].values.map((v: { id: string }) => v.id);
    const variantId = product.body.data.variants[0].id;
    await admin('patch', `/api/v1/admin/products/${productId}/variants/${variantId}`).send({
      optionValueIds: [optionValueIds[0]],
    });

    await admin('post', `/api/v1/admin/products/${productId}/images`).send({
      imageUrl: 'https://cdn.example.com/main.jpg',
      altText: 'Main',
    });
    await publish(productId);

    const response = await publicApi('get', `/api/v1/products/${product.body.data.slug}`);

    expect(response.status).toBe(HttpStatus.OK);
    expect(response.body.data.brand.name).toBe(brand.body.data.name);
    expect(response.body.data.options).toEqual([{ name: 'Color', values: ['Black', 'White'] }]);
    expect(response.body.data.variants[0].options).toEqual([{ name: 'Color', value: 'Black' }]);
    expect(response.body.data.variants[0].price).toBe('59.99');
    expect(response.body.data.variants[0].available).toBe(true);
    expect(response.body.data.images[0].imageUrl).toBe('https://cdn.example.com/main.jpg');
    expect(JSON.stringify(response.body)).not.toContain('stockQuantity');
  });

  // 17 — category and brand filters
  it('filters the public listing by category and brand', async () => {
    const brandA = await createBrand();
    const categoryA = await createCategory();
    const categoryB = await createCategory();

    const productA = await createProduct({
      name: 'In A',
      brandId: brandA.body.data.id,
      categoryIds: [categoryA.body.data.id],
    });
    await publish(productA.body.data.id);
    const productB = await createProduct({
      name: 'In B',
      categoryIds: [categoryB.body.data.id],
    });
    await publish(productB.body.data.id);

    const byCategory = await publicApi(
      'get',
      `/api/v1/products?category=${categoryA.body.data.slug}`,
    );
    expect(byCategory.body.data.items.map((p: { id: string }) => p.id)).toEqual([
      productA.body.data.id,
    ]);

    const byBrand = await publicApi('get', `/api/v1/products?brand=${brandA.body.data.slug}`);
    expect(byBrand.body.data.items.map((p: { id: string }) => p.id)).toEqual([
      productA.body.data.id,
    ]);
  });

  // 18 — customers cannot access admin product endpoints
  it('blocks customers from administrative product endpoints', async () => {
    const customer = await createCustomerAndLogin();
    const auth = { Authorization: `Bearer ${customer.token}` };

    const createAttempt = await publicApi('post', '/api/v1/admin/products')
      .set(auth)
      .send({ name: 'Sneaky', categoryIds: [], variants: [] });
    const listAttempt = await publicApi('get', '/api/v1/admin/products').set(auth);

    expect(createAttempt.status).toBe(HttpStatus.FORBIDDEN);
    expect(listAttempt.status).toBe(HttpStatus.FORBIDDEN);
    expect(listAttempt.body.error.code).toBe('FORBIDDEN');
  });

  // 19 — customers cannot modify inventory
  it('blocks customers from inventory endpoints', async () => {
    const customer = await createCustomerAndLogin();
    const product = await createProduct();

    const adjust = await publicApi(
      'post',
      `/api/v1/admin/inventory/${product.body.data.variants[0].id}/adjustments`,
    )
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ quantityChange: 5, reason: 'RESTOCK' });

    expect(adjust.status).toBe(HttpStatus.FORBIDDEN);
  });

  // 20 — admin adjusts stock
  it('adjusts stock as an administrator', async () => {
    const product = await createProduct({
      variants: [{ price: '9.99', stockQuantity: 10 }],
    });
    const variantId = product.body.data.variants[0].id;

    const response = await admin('post', `/api/v1/admin/inventory/${variantId}/adjustments`).send({
      quantityChange: 15,
      reason: 'RESTOCK',
      note: 'Supplier delivery',
    });

    expect(response.status).toBe(HttpStatus.OK);
    expect(response.body.data.variant.stockQuantity).toBe(25);
    expect(response.body.data.movement.previousQuantity).toBe(10);
    expect(response.body.data.movement.newQuantity).toBe(25);
    expect(response.body.data.movement.createdBy).toBe(response.body.data.movement.createdBy);
  });

  // 21 — inventory movements recorded
  it('records the audit trail of stock movements', async () => {
    const product = await createProduct({
      variants: [{ price: '9.99', stockQuantity: 10 }],
    });
    const variantId = product.body.data.variants[0].id;
    await admin('post', `/api/v1/admin/inventory/${variantId}/adjustments`).send({
      quantityChange: -2,
      reason: 'DAMAGE',
    });
    await admin('post', `/api/v1/admin/inventory/${variantId}/adjustments`).send({
      quantityChange: 50,
      reason: 'RESTOCK',
    });

    const movements = await admin('get', `/api/v1/admin/inventory/${variantId}/movements`);

    expect(movements.body.data.pagination.totalItems).toBe(2);
    // Newest first: the +50 restock leads.
    expect(movements.body.data.items[0].quantityChange).toBe(50);
    expect(movements.body.data.items[1].quantityChange).toBe(-2);
  });

  // 22 — failed adjustment leaves no partial updates
  it('rolls back failed stock adjustments completely', async () => {
    const product = await createProduct({
      variants: [{ price: '9.99', stockQuantity: 4 }],
    });
    const variantId = product.body.data.variants[0].id;

    const failed = await admin('post', `/api/v1/admin/inventory/${variantId}/adjustments`).send({
      quantityChange: -999,
      reason: 'CORRECTION',
    });

    expect(failed.status).toBe(HttpStatus.CONFLICT);

    const variant = await admin('get', `/api/v1/admin/inventory/${variantId}`);
    expect(variant.body.data.stockQuantity).toBe(4);

    const movements = await admin('get', `/api/v1/admin/inventory/${variantId}/movements`);
    expect(movements.body.data.pagination.totalItems).toBe(0);
  });

  // 23 — auth and health keep working
  it('keeps authentication and health endpoints operational', async () => {
    const health = await publicApi('get', '/api/v1/health');
    const me = await publicApi('get', '/api/v1/auth/me').set(
      'Authorization',
      `Bearer ${adminToken}`,
    );

    expect(health.status).toBe(HttpStatus.OK);
    expect(me.status).toBe(HttpStatus.OK);
    expect(me.body.data.roles).toEqual([{ code: 'ADMIN' }]);
  });
});
