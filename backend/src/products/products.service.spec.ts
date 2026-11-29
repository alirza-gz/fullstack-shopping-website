import { BadRequestException } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service.js';
import { generateSku, ProductsService } from './products.service.js';
import type { CreateProductDto } from './dto/product.dtos.js';

type PrismaStub = {
  product: {
    findUnique: ReturnType<typeof vi.fn>;
    findFirst: ReturnType<typeof vi.fn>;
    findUniqueOrThrow: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    count: ReturnType<typeof vi.fn>;
  };
  category: { count: ReturnType<typeof vi.fn> };
  brand: { findUnique: ReturnType<typeof vi.fn> };
  productVariant: {
    createMany: ReturnType<typeof vi.fn>;
    aggregate: ReturnType<typeof vi.fn>;
  };
  $transaction: ReturnType<typeof vi.fn>;
};

function createService(): { service: ProductsService; prisma: PrismaStub } {
  const prisma: PrismaStub = {
    product: {
      findUnique: vi.fn(),
      findFirst: vi.fn().mockResolvedValue(null),
      findUniqueOrThrow: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    category: { count: vi.fn().mockResolvedValue(1) },
    brand: { findUnique: vi.fn().mockResolvedValue({ id: 'brand-1' }) },
    productVariant: { createMany: vi.fn(), aggregate: vi.fn() },
    $transaction: vi.fn((operations: unknown) => {
      // Interactive transaction: run the callback against the stub itself.
      const callback = operations as (tx: PrismaStub) => unknown;
      return callback(prisma);
    }),
  };
  return { service: new ProductsService(prisma as unknown as PrismaService), prisma };
}

function createDto(overrides: Partial<CreateProductDto> = {}): CreateProductDto {
  return {
    name: 'Test Product',
    categoryIds: ['cat-1'],
    variants: [{ price: '19.99' }],
    ...overrides,
  };
}

describe('ProductsService', () => {
  describe('create', () => {
    it('creates a DRAFT product with exactly one default variant', async () => {
      const { service, prisma } = createService();
      const fullRow = {
        id: 'p1',
        slug: 'test-product',
        name: 'Test Product',
        shortDescription: null,
        description: null,
        status: 'DRAFT',
        isFeatured: false,
        brandId: null,
        priceMin: 19.99,
        priceMax: 19.99,
        metaTitle: null,
        metaDescription: null,
        publishedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        brand: null,
        categories: [{ category: { id: 'cat-1', name: 'Cat', slug: 'cat' } }],
        variants: [],
        images: [],
        attributes: [],
        options: [],
      };
      // 1st call resolves the in-transaction slug lookup; later calls return
      // the fully-populated row consumed by the response mapper.
      prisma.product.findUniqueOrThrow
        .mockResolvedValueOnce({ id: 'p1' })
        .mockResolvedValue(fullRow);
      prisma.productVariant.createMany.mockResolvedValue({ count: 1 });
      prisma.productVariant.aggregate.mockResolvedValue({
        _min: { price: 19.99 },
        _max: { price: 19.99 },
      });
      prisma.product.findUnique.mockResolvedValue(null); // slug available

      const result = await service.create(createDto());

      expect(result.status).toBe('DRAFT');
      const variantData = prisma.productVariant.createMany.mock.calls[0][0].data[0];
      expect(variantData.isDefault).toBe(true); // first variant becomes default
      expect(variantData.price.toFixed(2)).toBe('19.99');
      expect(variantData.sku).toMatch(/^TESTPRODUCT-1-[0-9A-F]{4}$/);
    });

    it('rejects more than one explicit default variant', async () => {
      const { service } = createService();

      await expect(
        service.create(
          createDto({
            variants: [
              { price: '10.00', isDefault: true },
              { price: '12.00', isDefault: true },
            ] as CreateProductDto['variants'],
          }),
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects duplicate SKUs within the payload', async () => {
      const { service } = createService();

      await expect(
        service.create(
          createDto({
            variants: [
              { sku: 'SAME', price: '10.00' },
              { sku: 'SAME', price: '12.00' },
            ] as CreateProductDto['variants'],
          }),
        ),
      ).rejects.toThrow(/duplicate SKUs/i);
    });

    it('rejects zero or negative prices', async () => {
      const { service } = createService();

      await expect(
        service.create(
          createDto({ variants: [{ price: '0.00' }] as CreateProductDto['variants'] }),
        ),
      ).rejects.toThrow(/greater than 0/);
    });

    it('rejects compareAtPrice below the regular price', async () => {
      const { service } = createService();

      await expect(
        service.create(
          createDto({
            variants: [{ price: '20.00', compareAtPrice: '10.00' }] as CreateProductDto['variants'],
          }),
        ),
      ).rejects.toThrow(/compareAtPrice must be greater/);
    });
  });

  describe('updateStatus (publish workflow)', () => {
    it('refuses publishing without categories', async () => {
      const { service, prisma } = createService();
      prisma.product.findUnique.mockResolvedValue({
        id: 'p1',
        status: 'DRAFT',
        _count: { categories: 0 },
        variants: [{ id: 'v1', isDefault: true, price: 10 }],
      });

      await expect(service.updateStatus('p1', { status: 'ACTIVE' })).rejects.toThrow(
        /at least one category is required/,
      );
    });

    it('refuses publishing without an active default variant', async () => {
      const { service, prisma } = createService();
      prisma.product.findUnique.mockResolvedValue({
        id: 'p1',
        status: 'DRAFT',
        _count: { categories: 2 },
        variants: [{ id: 'v1', isDefault: false, price: 10 }],
      });

      await expect(service.updateStatus('p1', { status: 'ACTIVE' })).rejects.toThrow(
        /a default variant is required/,
      );
    });

    it('publishes a complete product and stamps publishedAt', async () => {
      const { service, prisma } = createService();
      prisma.product.findUnique.mockResolvedValue({
        id: 'p1',
        status: 'DRAFT',
        _count: { categories: 1 },
        variants: [{ id: 'v1', isDefault: true, price: 10 }],
      });
      prisma.product.findUniqueOrThrow.mockResolvedValue({
        id: 'p1',
        status: 'ACTIVE',
        publishedAt: new Date(),
        variants: [],
        images: [],
        attributes: [],
        options: [],
        categories: [],
        brand: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        priceMin: 10,
        priceMax: 10,
        name: 'p',
        slug: 'p',
        shortDescription: null,
        description: null,
        isFeatured: false,
        brandId: null,
        metaTitle: null,
        metaDescription: null,
      });

      const result = await service.updateStatus('p1', { status: 'ACTIVE' });

      expect(result.status).toBe('ACTIVE');
      expect(result.publishedAt).toBeTruthy();
      const updateData = prisma.product.update.mock.calls[0][0].data;
      expect(updateData.publishedAt).toBeInstanceOf(Date);
    });
  });

  describe('generateSku', () => {
    it('builds deterministic, collision-resistant SKUs', () => {
      const skuA = generateSku('wireless-headphones', 0);
      const skuB = generateSku('wireless-headphones', 1);

      expect(skuA).toMatch(/^WIRELESSHEADPHONES-1-[0-9A-F]{4}$/);
      expect(skuB).toMatch(/^WIRELESSHEADPHONES-2-[0-9A-F]{4}$/);
      expect(skuA).not.toBe(skuB);
    });
  });
});
