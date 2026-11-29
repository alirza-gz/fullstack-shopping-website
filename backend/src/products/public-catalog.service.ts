import { Injectable, NotFoundException } from '@nestjs/common';
import { ProductStatus, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  buildPaginatedResponse,
  type PaginatedResponse,
} from '../common/api/paginated-response.util.js';
import { parseMoney } from '../common/utils/money.util.js';
import {
  PUBLIC_PRODUCT_DETAIL_INCLUDE,
  PUBLIC_PRODUCT_LIST_INCLUDE,
  toPublicDetail,
  toPublicSummary,
} from './product-mappers.util.js';
import type {
  PublicProductDetailDto,
  PublicProductSummaryDto,
} from './dto/public-product.response.dto.js';

export interface PublicProductListQuery {
  page?: number;
  limit?: number;
  search?: string;
  category?: string;
  brand?: string;
  minPrice?: string;
  maxPrice?: string;
  inStock?: boolean;
  featured?: boolean;
  sortBy?: 'createdAt' | 'price' | 'name';
  sortOrder?: 'asc' | 'desc';
}

/**
 * Customer-facing catalog queries. Only ACTIVE products with an active brand
 * and at least one active category are ever returned — drafts, archived
 * products and deactivated parents are invisible to the public.
 */
@Injectable()
export class PublicCatalogService {
  constructor(private readonly prisma: PrismaService) {}

  async listProducts(
    query: PublicProductListQuery,
  ): Promise<PaginatedResponse<PublicProductSummaryDto>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: Prisma.ProductWhereInput = {
      status: ProductStatus.ACTIVE,
      // Brandless products remain visible; attached brands must be active.
      OR: [{ brandId: null }, { brand: { isActive: true } }],
      categories: { some: { category: { isActive: true } } },
      ...(query.category
        ? { categories: { some: { category: { isActive: true, slug: query.category } } } }
        : {}),
      ...(query.brand ? { brand: { isActive: true, slug: query.brand } } : {}),
      ...(query.minPrice ? { priceMin: { gte: parseMoney(query.minPrice) } } : {}),
      ...(query.maxPrice ? { priceMin: { lte: parseMoney(query.maxPrice) } } : {}),
      ...(query.inStock === true
        ? {
            variants: {
              some: {
                isActive: true,
                OR: [
                  { trackInventory: false },
                  { allowBackorder: true },
                  { stockQuantity: { gt: 0 } },
                ],
              },
            },
          }
        : {}),
      ...(query.featured === true ? { isFeatured: true } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { shortDescription: { contains: query.search, mode: 'insensitive' } },
              { description: { contains: query.search, mode: 'insensitive' } },
              { variants: { some: { sku: { contains: query.search, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };

    const orderBy: Prisma.ProductOrderByWithRelationInput =
      query.sortBy === 'price'
        ? { priceMin: query.sortOrder ?? 'asc' }
        : query.sortBy === 'name'
          ? { name: query.sortOrder ?? 'asc' }
          : { createdAt: query.sortOrder ?? 'desc' };

    const [rows, totalItems] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        include: PUBLIC_PRODUCT_LIST_INCLUDE,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.product.count({ where }),
    ]);

    return buildPaginatedResponse(rows.map(toPublicSummary), page, limit, totalItems);
  }

  async getProductBySlug(slug: string): Promise<PublicProductDetailDto> {
    const row = await this.prisma.product.findUnique({
      where: { slug },
      include: PUBLIC_PRODUCT_DETAIL_INCLUDE,
    });

    if (
      !row ||
      row.status !== ProductStatus.ACTIVE ||
      (row.brand !== null && !row.brand.isActive) ||
      row.categories.length === 0
    ) {
      throw new NotFoundException('Product not found');
    }

    return toPublicDetail(row);
  }
}
