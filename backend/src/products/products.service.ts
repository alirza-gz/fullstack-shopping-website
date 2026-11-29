import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { Prisma, ProductStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  buildPaginatedResponse,
  type PaginatedResponse,
} from '../common/api/paginated-response.util.js';
import { generateUniqueSlug, slugify } from '../common/utils/slug.util.js';
import {
  assertCompareAtPriceOrdering,
  MONEY_MESSAGE,
  MONEY_PATTERN,
  parseMoney,
} from '../common/utils/money.util.js';
import type { Prisma as PrismaTypes } from '../generated/prisma/client.js';
import {
  ADMIN_PRODUCT_INCLUDE,
  toAdminProduct,
  type AdminProductRow,
} from './product-mappers.util.js';
import { recomputePriceBounds } from './price-bounds.util.js';
import type {
  AdminListProductsQueryDto,
  CreateProductDto,
  UpdateProductDto,
  UpdateProductStatusDto,
  VariantInputDto,
} from './dto/product.dtos.js';
import type { AdminProductResponseDto } from './dto/admin-product.response.dto.js';

type TransactionClient = PrismaTypes.TransactionClient;

const ADMIN_LIST_SELECT = {
  id: true,
  name: true,
  slug: true,
  status: true,
  isFeatured: true,
  priceMin: true,
  priceMax: true,
  createdAt: true,
  updatedAt: true,
  brand: { select: { id: true, name: true, slug: true } },
  _count: { select: { variants: true, images: true } },
} satisfies Prisma.ProductSelect;

export type AdminProductListRow = Prisma.ProductGetPayload<{ select: typeof ADMIN_LIST_SELECT }>;

export interface ParsedVariantMoney {
  price: Prisma.Decimal;
  compareAtPrice: Prisma.Decimal | null;
}

/** SKU fallback: `SLUG-1-A3F2` — unique by index + random suffix. */
export function generateSku(productSlug: string, index: number): string {
  const stem = slugify(productSlug).toUpperCase().replace(/-/g, '').slice(0, 20) || 'VARIANT';
  return `${stem}-${index + 1}-${randomBytes(2).toString('hex').toUpperCase()}`;
}

/**
 * Core product management: creation (with variants), catalog updates,
 * publish/archive workflows and the admin listing. Complex writes run in
 * transactions and keep the denormalized price bounds consistent.
 */
@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Parses + validates money fields of a variant input (exact decimal strings). */
  parseVariantMoney(input: Pick<VariantInputDto, 'price' | 'compareAtPrice'>): ParsedVariantMoney {
    if (!MONEY_PATTERN.test(input.price.trim())) {
      throw new BadRequestException(`price ${MONEY_MESSAGE}`);
    }
    const price = parseMoney(input.price);
    if (price.lessThanOrEqualTo(0)) {
      throw new BadRequestException('price must be greater than 0');
    }

    let compareAtPrice: Prisma.Decimal | null = null;
    if (input.compareAtPrice !== undefined) {
      compareAtPrice = parseMoney(input.compareAtPrice);
    }
    try {
      assertCompareAtPriceOrdering(price, compareAtPrice);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : 'Invalid price pair');
    }

    return { price, compareAtPrice };
  }

  async create(dto: CreateProductDto): Promise<AdminProductResponseDto> {
    await this.assertCategoriesExist(dto.categoryIds);
    if (dto.brandId) await this.assertBrandExists(dto.brandId);

    const explicitDefaults = dto.variants.filter((variant) => variant.isDefault === true).length;
    if (explicitDefaults > 1) {
      throw new BadRequestException('only one default variant is allowed');
    }

    const explicitSkus = dto.variants
      .map((variant) => variant.sku?.trim())
      .filter((sku): sku is string => Boolean(sku));
    if (new Set(explicitSkus).size !== explicitSkus.length) {
      throw new BadRequestException('duplicate SKUs in request');
    }

    const slug = await generateUniqueSlug(dto.slug ?? dto.name, (candidate) =>
      this.prisma.product
        .findFirst({ where: { slug: candidate }, select: { id: true } })
        .then((row) => row !== null),
    );

    const money = dto.variants.map((variant) => this.parseVariantMoney(variant));

    const row = await this.prisma.$transaction(async (tx) => {
      await tx.product.create({
        data: {
          name: dto.name,
          slug,
          shortDescription: dto.shortDescription ?? null,
          description: dto.description ?? null,
          brandId: dto.brandId ?? null,
          status: ProductStatus.DRAFT,
          isFeatured: dto.isFeatured ?? false,
          metaTitle: dto.metaTitle ?? null,
          metaDescription: dto.metaDescription ?? null,
          categories: { create: dto.categoryIds.map((categoryId) => ({ categoryId })) },
        },
        select: { id: true },
      });

      const created = await tx.product.findUniqueOrThrow({
        where: { slug },
        select: { id: true },
      });

      await tx.productVariant.createMany({
        data: dto.variants.map((variant, index) => {
          const isDefault = explicitDefaults === 0 ? index === 0 : variant.isDefault === true;
          return {
            productId: created.id,
            sku: variant.sku?.trim() ?? generateSku(slug, index),
            barcode: variant.barcode ?? null,
            price: money[index].price,
            compareAtPrice: money[index].compareAtPrice,
            stockQuantity: variant.stockQuantity ?? 0,
            trackInventory: variant.trackInventory ?? true,
            allowBackorder: variant.allowBackorder ?? false,
            isDefault,
            isActive: variant.isActive ?? true,
            sortOrder: variant.sortOrder ?? index,
          };
        }),
      });

      await recomputePriceBounds(tx, created.id);

      return tx.product.findUniqueOrThrow({
        where: { id: created.id },
        include: ADMIN_PRODUCT_INCLUDE,
      });
    });

    return toAdminProduct(row);
  }

  async update(id: string, dto: UpdateProductDto): Promise<AdminProductResponseDto> {
    await this.requireProduct(id);
    if (dto.categoryIds) await this.assertCategoriesExist(dto.categoryIds);
    if (dto.brandId) await this.assertBrandExists(dto.brandId);

    let slug: string | undefined;
    if (dto.slug) {
      slug = await generateUniqueSlug(dto.slug, (candidate) =>
        this.prisma.product
          .findFirst({ where: { slug: candidate, id: { not: id } }, select: { id: true } })
          .then((row) => row !== null),
      );
    }

    const row = await this.prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id },
        data: {
          name: dto.name,
          ...(slug ? { slug } : {}),
          shortDescription: dto.shortDescription,
          description: dto.description,
          // Explicit null detaches the brand; undefined leaves it unchanged.
          brandId: dto.brandId === undefined ? undefined : (dto.brandId ?? null),
          isFeatured: dto.isFeatured,
          metaTitle: dto.metaTitle,
          metaDescription: dto.metaDescription,
          ...(dto.categoryIds
            ? {
                categories: {
                  deleteMany: {},
                  create: dto.categoryIds.map((categoryId) => ({ categoryId })),
                },
              }
            : {}),
        },
        select: { id: true },
      });

      return tx.product.findUniqueOrThrow({
        where: { id },
        include: ADMIN_PRODUCT_INCLUDE,
      });
    });

    return toAdminProduct(row);
  }

  /**
   * Status workflow. Publishing requires valid catalog information: at least
   * one category and an active default variant with a positive price.
   */
  async updateStatus(id: string, dto: UpdateProductStatusDto): Promise<AdminProductResponseDto> {
    const product = await this.prisma.product.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        _count: { select: { categories: true } },
        variants: {
          where: { isActive: true },
          select: { id: true, isDefault: true, price: true },
        },
      },
    });
    if (!product) throw new NotFoundException('Product not found');

    if (dto.status === ProductStatus.ACTIVE) {
      const problems: string[] = [];
      if (product._count.categories === 0) problems.push('at least one category is required');
      if (product.variants.length === 0) {
        problems.push('at least one active variant is required');
      } else if (!product.variants.some((variant) => variant.isDefault)) {
        problems.push('a default variant is required');
      }
      if (problems.length > 0) {
        throw new ConflictException(`Cannot publish product: ${problems.join('; ')}`);
      }
    }

    const row = await this.prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id },
        data: {
          status: dto.status,
          ...(dto.status === ProductStatus.ACTIVE && product.status !== ProductStatus.ACTIVE
            ? { publishedAt: new Date() }
            : {}),
        },
        select: { id: true },
      });
      return tx.product.findUniqueOrThrow({ where: { id }, include: ADMIN_PRODUCT_INCLUDE });
    });

    return toAdminProduct(row);
  }

  /** Soft delete — products are archived, never destroyed (history preserved). */
  async archive(id: string): Promise<{ message: string }> {
    await this.requireProduct(id);
    await this.prisma.product.update({
      where: { id },
      data: { status: ProductStatus.ARCHIVED },
      select: { id: true },
    });
    return { message: 'Product archived' };
  }

  async listAdmin(
    query: AdminListProductsQueryDto,
  ): Promise<PaginatedResponse<AdminProductListRow>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.ProductWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.brandId ? { brandId: query.brandId } : {}),
      ...(query.categoryId ? { categories: { some: { categoryId: query.categoryId } } } : {}),
      ...(query.featured !== undefined ? { isFeatured: query.featured } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { slug: { contains: query.search, mode: 'insensitive' } },
              { variants: { some: { sku: { contains: query.search, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };
    const orderBy: Prisma.ProductOrderByWithRelationInput = {
      [query.sortBy ?? 'createdAt']: query.sortOrder,
    };
    const skip = (page - 1) * limit;

    const [rows, totalItems] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        select: ADMIN_LIST_SELECT,
        orderBy,
        skip,
        take: limit,
      }),
      this.prisma.product.count({ where }),
    ]);

    return buildPaginatedResponse(rows, page, limit, totalItems);
  }

  async getAdmin(id: string): Promise<AdminProductRow> {
    const row = await this.prisma.product.findUnique({
      where: { id },
      include: ADMIN_PRODUCT_INCLUDE,
    });
    if (!row) throw new NotFoundException('Product not found');
    return row;
  }

  async assertCategoriesExist(categoryIds: string[], tx?: TransactionClient): Promise<void> {
    const client = tx ?? this.prisma;
    const unique = [...new Set(categoryIds)];
    const found = await client.category.count({ where: { id: { in: unique } } });
    if (found !== unique.length) {
      throw new BadRequestException('One or more categories do not exist');
    }
  }

  async assertBrandExists(brandId: string, tx?: TransactionClient): Promise<void> {
    const client = tx ?? this.prisma;
    const brand = await client.brand.findUnique({ where: { id: brandId }, select: { id: true } });
    if (!brand) throw new BadRequestException('Brand does not exist');
  }

  async requireProduct(id: string): Promise<AdminProductRow> {
    const row = await this.prisma.product.findUnique({
      where: { id },
      include: ADMIN_PRODUCT_INCLUDE,
    });
    if (!row) throw new NotFoundException('Product not found');
    return row;
  }
}
