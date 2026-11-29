import { ConflictException, NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service.js';
import { InventoryService } from './inventory.service.js';

type PrismaStub = {
  productVariant: {
    findUnique: ReturnType<typeof vi.fn>;
    findUniqueOrThrow: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    count: ReturnType<typeof vi.fn>;
  };
  inventoryMovement: {
    create: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
    count: ReturnType<typeof vi.fn>;
  };
  $transaction: ReturnType<typeof vi.fn>;
};

const VARIANT = {
  id: 'v1',
  sku: 'SKU-1',
  barcode: null,
  price: 10,
  stockQuantity: 5,
  trackInventory: true,
  allowBackorder: false,
  isDefault: true,
  isActive: true,
  updatedAt: new Date(),
  product: { id: 'p1', name: 'Product', slug: 'product', status: 'ACTIVE' },
};

function createService(): { service: InventoryService; prisma: PrismaStub } {
  const prisma: PrismaStub = {
    productVariant: {
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    inventoryMovement: { create: vi.fn(), findMany: vi.fn(), count: vi.fn() },
    $transaction: vi.fn((callback: (tx: PrismaStub) => unknown) => callback(prisma)),
  };
  return { service: new InventoryService(prisma as unknown as PrismaService), prisma };
}

describe('InventoryService — adjustments', () => {
  it('increases stock and records the movement in one transaction', async () => {
    const { service, prisma } = createService();
    prisma.productVariant.findUnique.mockResolvedValue(VARIANT); // current state
    prisma.productVariant.findUniqueOrThrow.mockResolvedValue({
      ...VARIANT,
      stockQuantity: 15,
    }); // updated state
    prisma.productVariant.update.mockResolvedValue({ id: 'v1' });
    prisma.inventoryMovement.create.mockResolvedValue({
      id: 'm1',
      variantId: 'v1',
      previousQuantity: 5,
      quantityChange: 10,
      newQuantity: 15,
      reason: 'RESTOCK',
      note: null,
      createdBy: 'admin-1',
      createdAt: new Date(),
    });

    const result = await service.adjust('v1', { quantityChange: 10, reason: 'RESTOCK' }, 'admin-1');

    expect(result.variant.stockQuantity).toBe(15);
    expect(result.movement).toMatchObject({
      previousQuantity: 5,
      quantityChange: 10,
      newQuantity: 15,
      reason: 'RESTOCK',
      createdBy: 'admin-1',
    });
    // Stock update and movement creation both happened (transaction callback).
    expect(prisma.productVariant.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { stockQuantity: 15 } }),
    );
    expect(prisma.inventoryMovement.create).toHaveBeenCalledTimes(1);
  });

  it('rejects adjustments that would create negative stock without backorder', async () => {
    const { service, prisma } = createService();
    prisma.productVariant.findUnique.mockResolvedValue(VARIANT);

    await expect(
      service.adjust('v1', { quantityChange: -10, reason: 'CORRECTION' }, 'admin-1'),
    ).rejects.toThrow(ConflictException);
    expect(prisma.productVariant.update).not.toHaveBeenCalled();
    expect(prisma.inventoryMovement.create).not.toHaveBeenCalled();
  });

  it('allows negative stock for backorder-enabled variants', async () => {
    const { service, prisma } = createService();
    prisma.productVariant.findUnique
      .mockResolvedValueOnce({ ...VARIANT, allowBackorder: true })
      .mockResolvedValueOnce({ ...VARIANT, allowBackorder: true, stockQuantity: -3 });
    prisma.productVariant.update.mockResolvedValue({ id: 'v1' });
    prisma.inventoryMovement.create.mockResolvedValue({
      id: 'm2',
      variantId: 'v1',
      previousQuantity: 5,
      quantityChange: -8,
      newQuantity: -3,
      reason: 'CORRECTION',
      note: null,
      createdBy: 'admin-1',
      createdAt: new Date(),
    });

    const result = await service.adjust(
      'v1',
      { quantityChange: -8, reason: 'CORRECTION' },
      'admin-1',
    );

    expect(result.movement.newQuantity).toBe(-3);
  });

  it('throws NotFound for unknown variants', async () => {
    const { service, prisma } = createService();
    prisma.productVariant.findUnique.mockResolvedValue(null);

    await expect(
      service.adjust('missing', { quantityChange: 1, reason: 'RESTOCK' }, 'admin-1'),
    ).rejects.toThrow(NotFoundException);
  });
});
