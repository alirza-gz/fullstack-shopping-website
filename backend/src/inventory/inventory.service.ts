import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InventoryReason, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  buildPaginatedResponse,
  type PaginatedResponse,
} from '../common/api/paginated-response.util.js';

const INVENTORY_LIST_SELECT = {
  id: true,
  sku: true,
  barcode: true,
  price: true,
  stockQuantity: true,
  trackInventory: true,
  allowBackorder: true,
  isDefault: true,
  isActive: true,
  updatedAt: true,
  product: { select: { id: true, name: true, slug: true, status: true } },
} satisfies Prisma.ProductVariantSelect;

export type InventoryListRow = Prisma.ProductVariantGetPayload<{
  select: typeof INVENTORY_LIST_SELECT;
}>;

const MOVEMENT_SELECT = {
  id: true,
  variantId: true,
  previousQuantity: true,
  quantityChange: true,
  newQuantity: true,
  reason: true,
  note: true,
  createdBy: true,
  createdAt: true,
} satisfies Prisma.InventoryMovementSelect;

export type MovementRow = Prisma.InventoryMovementGetPayload<{ select: typeof MOVEMENT_SELECT }>;

export interface AdjustmentResult {
  variant: InventoryListRow;
  movement: MovementRow;
}

/**
 * Inventory administration. Every manual adjustment updates the variant and
 * writes an immutable audit movement inside ONE transaction — a failed
 * adjustment never partially mutates stock. Negative stock is only allowed
 * when the variant explicitly allows backorder.
 */
@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: {
    page?: number;
    limit?: number;
    search?: string;
    availability?: 'in_stock' | 'out_of_stock';
    sortBy?: 'sku' | 'stockQuantity' | 'updatedAt';
    sortOrder?: 'asc' | 'desc';
  }): Promise<PaginatedResponse<InventoryListRow>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const availabilityFilter: Prisma.ProductVariantWhereInput =
      query.availability === 'in_stock'
        ? {
            OR: [{ trackInventory: false }, { stockQuantity: { gt: 0 } }, { allowBackorder: true }],
          }
        : query.availability === 'out_of_stock'
          ? { trackInventory: true, allowBackorder: false, stockQuantity: { lte: 0 } }
          : {};

    const where: Prisma.ProductVariantWhereInput = {
      ...availabilityFilter,
      ...(query.search
        ? {
            OR: [
              { sku: { contains: query.search, mode: 'insensitive' } },
              { product: { name: { contains: query.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const orderBy: Prisma.ProductVariantOrderByWithRelationInput = {
      [query.sortBy ?? 'updatedAt']: query.sortOrder ?? 'desc',
    };
    const skip = (page - 1) * limit;

    const [rows, totalItems] = await this.prisma.$transaction([
      this.prisma.productVariant.findMany({
        where,
        select: INVENTORY_LIST_SELECT,
        orderBy,
        skip,
        take: limit,
      }),
      this.prisma.productVariant.count({ where }),
    ]);

    return buildPaginatedResponse(rows, page, limit, totalItems);
  }

  async getVariant(variantId: string): Promise<InventoryListRow> {
    const row = await this.prisma.productVariant.findUnique({
      where: { id: variantId },
      select: INVENTORY_LIST_SELECT,
    });
    if (!row) throw new NotFoundException('Variant not found');
    return row;
  }

  async adjust(
    variantId: string,
    input: { quantityChange: number; reason: InventoryReason; note?: string },
    createdBy: string,
  ): Promise<AdjustmentResult> {
    const result = await this.prisma.$transaction(async (tx) => {
      const variant = await tx.productVariant.findUnique({
        where: { id: variantId },
        select: INVENTORY_LIST_SELECT,
      });
      if (!variant) throw new NotFoundException('Variant not found');

      const newQuantity = variant.stockQuantity + input.quantityChange;
      if (newQuantity < 0 && !(variant.trackInventory === false || variant.allowBackorder)) {
        throw new ConflictException(
          `Adjustment would result in negative stock (${newQuantity}); backorder is not enabled for this variant`,
        );
      }

      await tx.productVariant.update({
        where: { id: variantId },
        data: { stockQuantity: newQuantity },
        select: { id: true },
      });

      const movement = await tx.inventoryMovement.create({
        data: {
          variantId,
          previousQuantity: variant.stockQuantity,
          quantityChange: input.quantityChange,
          newQuantity,
          reason: input.reason,
          note: input.note ?? null,
          createdBy,
        },
        select: MOVEMENT_SELECT,
      });

      const updated = await tx.productVariant.findUniqueOrThrow({
        where: { id: variantId },
        select: INVENTORY_LIST_SELECT,
      });

      return { variant: updated, movement };
    });

    return result;
  }

  async listMovements(
    variantId: string,
    page: number,
    limit: number,
  ): Promise<PaginatedResponse<MovementRow>> {
    await this.getVariant(variantId);

    const where: Prisma.InventoryMovementWhereInput = { variantId };
    const [rows, totalItems] = await this.prisma.$transaction([
      this.prisma.inventoryMovement.findMany({
        where,
        select: MOVEMENT_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.inventoryMovement.count({ where }),
    ]);

    return buildPaginatedResponse(rows, page, limit, totalItems);
  }
}
