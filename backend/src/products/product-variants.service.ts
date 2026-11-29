import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { generateSku, ProductsService } from './products.service.js';
import { recomputePriceBounds } from './price-bounds.util.js';
import type { AdminVariantDto } from './dto/admin-product.response.dto.js';
import type { CreateVariantDto, UpdateVariantDto } from './dto/product.dtos.js';

const VARIANT_WITH_OPTIONS_SELECT = {
  id: true,
  productId: true,
  sku: true,
  barcode: true,
  price: true,
  compareAtPrice: true,
  stockQuantity: true,
  trackInventory: true,
  allowBackorder: true,
  isDefault: true,
  isActive: true,
  sortOrder: true,
  optionValues: {
    orderBy: { optionValueId: 'asc' },
    select: { optionValue: { select: { value: true, option: { select: { name: true } } } } },
  },
} satisfies Prisma.ProductVariantSelect;

type VariantRow = Prisma.ProductVariantGetPayload<{ select: typeof VARIANT_WITH_OPTIONS_SELECT }>;

function toVariantResponse(row: VariantRow): AdminVariantDto {
  return {
    id: row.id,
    sku: row.sku,
    barcode: row.barcode,
    price: row.price.toFixed(2),
    compareAtPrice: row.compareAtPrice ? row.compareAtPrice.toFixed(2) : null,
    stockQuantity: row.stockQuantity,
    trackInventory: row.trackInventory,
    allowBackorder: row.allowBackorder,
    isDefault: row.isDefault,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    options: row.optionValues.map((link) => ({
      name: link.optionValue.option.name,
      value: link.optionValue.value,
    })),
  };
}

/**
 * Variant management for existing products: creation, field updates, default
 * handling and option-value assignment. Price changes recompute the product's
 * denormalized price bounds inside the same transaction.
 */
@Injectable()
export class ProductVariantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly productsService: ProductsService,
  ) {}

  async createVariant(productId: string, dto: CreateVariantDto): Promise<AdminVariantDto> {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true, slug: true, _count: { select: { variants: true } } },
    });
    if (!product) throw new NotFoundException('Product not found');

    const money = this.productsService.parseVariantMoney(dto);
    const sku = dto.sku?.trim() ?? generateSku(product.slug, product._count.variants);
    if (dto.optionValueIds)
      await this.assertOptionValuesBelongToProduct(productId, dto.optionValueIds);

    const row = await this.prisma.$transaction(async (tx) => {
      const variantCount = await tx.productVariant.count({ where: { productId } });
      const makeDefault = dto.isDefault === true || variantCount === 0;

      if (makeDefault) {
        await tx.productVariant.updateMany({
          where: { productId, isDefault: true },
          data: { isDefault: false },
        });
      }

      const variant = await tx.productVariant.create({
        data: {
          productId,
          sku,
          barcode: dto.barcode ?? null,
          price: money.price,
          compareAtPrice: money.compareAtPrice,
          stockQuantity: dto.stockQuantity ?? 0,
          trackInventory: dto.trackInventory ?? true,
          allowBackorder: dto.allowBackorder ?? false,
          isDefault: makeDefault,
          isActive: dto.isActive ?? true,
          sortOrder: dto.sortOrder ?? variantCount,
          ...(dto.optionValueIds
            ? {
                optionValues: {
                  create: dto.optionValueIds.map((optionValueId) => ({ optionValueId })),
                },
              }
            : {}),
        },
        select: VARIANT_WITH_OPTIONS_SELECT,
      });

      await recomputePriceBounds(tx, productId);
      return variant;
    });

    return toVariantResponse(row);
  }

  async updateVariant(
    productId: string,
    variantId: string,
    dto: UpdateVariantDto,
  ): Promise<AdminVariantDto> {
    const existing = await this.prisma.productVariant.findFirst({
      where: { id: variantId, productId },
      select: {
        id: true,
        sku: true,
        price: true,
        compareAtPrice: true,
        isActive: true,
        isDefault: true,
      },
    });
    if (!existing) throw new NotFoundException('Variant not found');

    // Validate the effective (price, compareAtPrice) pair after applying deltas.
    const effectivePrice = dto.price !== undefined ? dto.price.trim() : existing.price.toFixed(2);
    const effectiveCompare =
      dto.compareAtPrice === null || dto.compareAtPrice === undefined
        ? dto.compareAtPrice === null
          ? null
          : existing.compareAtPrice
            ? existing.compareAtPrice.toFixed(2)
            : null
        : dto.compareAtPrice.trim();
    const money = this.productsService.parseVariantMoney({
      price: effectivePrice,
      compareAtPrice: effectiveCompare ?? undefined,
    });

    if (dto.optionValueIds) {
      await this.assertOptionValuesBelongToProduct(productId, dto.optionValueIds);
      await this.assertDistinctOptions(productId, dto.optionValueIds);
    }

    const row = await this.prisma.$transaction(async (tx) => {
      if (dto.isDefault === true && !existing.isDefault) {
        await tx.productVariant.updateMany({
          where: { productId, isDefault: true },
          data: { isDefault: false },
        });
      }

      const variant = await tx.productVariant.update({
        where: { id: variantId },
        data: {
          sku: dto.sku?.trim(),
          barcode: dto.barcode,
          price: dto.price !== undefined ? money.price : undefined,
          compareAtPrice:
            dto.compareAtPrice === undefined
              ? undefined
              : dto.compareAtPrice === null
                ? null
                : money.compareAtPrice,
          isActive: dto.isActive,
          isDefault: dto.isDefault,
          sortOrder: dto.sortOrder,
          ...(dto.optionValueIds
            ? {
                optionValues: {
                  deleteMany: {},
                  create: dto.optionValueIds.map((optionValueId) => ({ optionValueId })),
                },
              }
            : {}),
        },
        select: VARIANT_WITH_OPTIONS_SELECT,
      });

      if (dto.price !== undefined || dto.isActive !== undefined) {
        await recomputePriceBounds(tx, productId);
      }

      return variant;
    });

    return toVariantResponse(row);
  }

  /** All option values must belong to options of THIS product. */
  async assertOptionValuesBelongToProduct(
    productId: string,
    optionValueIds: string[],
  ): Promise<void> {
    const unique = [...new Set(optionValueIds)];
    const values = await this.prisma.productOptionValue.findMany({
      where: { id: { in: unique } },
      select: { id: true, option: { select: { productId: true } } },
    });

    if (values.length !== unique.length) {
      throw new BadRequestException('One or more option values do not exist');
    }
    if (values.some((value) => value.option.productId !== productId)) {
      throw new BadRequestException('Option values must belong to this product');
    }
  }

  /** A variant cannot carry two values of the same option (e.g. Red + Blue). */
  async assertDistinctOptions(productId: string, optionValueIds: string[]): Promise<void> {
    const unique = [...new Set(optionValueIds)];
    const values = await this.prisma.productOptionValue.findMany({
      where: { id: { in: unique }, option: { productId } },
      select: { id: true, optionId: true },
    });

    const optionIds = values.map((value) => value.optionId);
    if (new Set(optionIds).size !== optionIds.length) {
      throw new ConflictException('A variant cannot combine multiple values of the same option');
    }
  }
}
