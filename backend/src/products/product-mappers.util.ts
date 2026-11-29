import type { Prisma } from '../generated/prisma/client.js';
import { moneyToString } from '../common/utils/money.util.js';
import type { AdminProductResponseDto } from './dto/admin-product.response.dto.js';
import type {
  PublicProductDetailDto,
  PublicProductSummaryDto,
} from './dto/public-product.response.dto.js';

/** Full projection used by admin endpoints. */
export const ADMIN_PRODUCT_INCLUDE = {
  brand: { select: { id: true, name: true, slug: true } },
  categories: {
    select: { category: { select: { id: true, name: true, slug: true } } },
    orderBy: { categoryId: 'asc' },
  },
  variants: {
    orderBy: [{ isDefault: 'desc' }, { sortOrder: 'asc' }],
    include: {
      optionValues: {
        orderBy: { optionValueId: 'asc' },
        select: {
          optionValue: {
            select: { value: true, option: { select: { name: true, sortOrder: true } } },
          },
        },
      },
    },
  },
  images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }] },
  attributes: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] },
  options: {
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    include: { values: { orderBy: [{ sortOrder: 'asc' }, { value: 'asc' }] } },
  },
} satisfies Prisma.ProductInclude;

export type AdminProductRow = Prisma.ProductGetPayload<{ include: typeof ADMIN_PRODUCT_INCLUDE }>;

/** Whether a variant is purchasable right now (never exposes exact stock). */
export function isVariantAvailable(variant: {
  trackInventory: boolean;
  allowBackorder: boolean;
  stockQuantity: number;
}): boolean {
  return !variant.trackInventory || variant.allowBackorder || variant.stockQuantity > 0;
}

export function toAdminProduct(row: AdminProductRow): AdminProductResponseDto {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    shortDescription: row.shortDescription,
    description: row.description,
    status: row.status,
    isFeatured: row.isFeatured,
    brandId: row.brandId,
    priceMin: moneyToString(row.priceMin),
    priceMax: moneyToString(row.priceMax),
    metaTitle: row.metaTitle,
    metaDescription: row.metaDescription,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    variants: row.variants.map((variant) => ({
      id: variant.id,
      sku: variant.sku,
      barcode: variant.barcode,
      price: moneyToString(variant.price) as string,
      compareAtPrice: moneyToString(variant.compareAtPrice),
      stockQuantity: variant.stockQuantity,
      trackInventory: variant.trackInventory,
      allowBackorder: variant.allowBackorder,
      isDefault: variant.isDefault,
      isActive: variant.isActive,
      sortOrder: variant.sortOrder,
      options: variant.optionValues.map((link) => ({
        name: link.optionValue.option.name,
        value: link.optionValue.value,
      })),
    })),
    images: row.images.map((image) => ({
      id: image.id,
      imageUrl: image.imageUrl,
      altText: image.altText,
      variantId: image.variantId,
      isPrimary: image.isPrimary,
      sortOrder: image.sortOrder,
    })),
    attributes: row.attributes.map((attribute) => ({
      id: attribute.id,
      name: attribute.name,
      value: attribute.value,
      unit: attribute.unit,
      sortOrder: attribute.sortOrder,
    })),
    options: row.options.map((option) => ({
      id: option.id,
      name: option.name,
      sortOrder: option.sortOrder,
      values: option.values.map((value) => ({
        id: value.id,
        value: value.value,
        sortOrder: value.sortOrder,
      })),
    })),
    categories: row.categories.map((link) => ({
      id: link.category.id,
      name: link.category.name,
      slug: link.category.slug,
    })),
    brand: row.brand ? { id: row.brand.id, name: row.brand.name, slug: row.brand.slug } : null,
  };
}

/** Projection used by the public listing (no stock quantities). */
export const PUBLIC_PRODUCT_LIST_INCLUDE = {
  brand: { select: { name: true, slug: true, isActive: true } },
  categories: {
    where: { category: { isActive: true } },
    select: { category: { select: { name: true, slug: true } } },
  },
  images: {
    where: { isPrimary: true },
    take: 1,
    select: { imageUrl: true, altText: true },
  },
  variants: {
    where: { isActive: true },
    select: { trackInventory: true, allowBackorder: true, stockQuantity: true },
  },
} satisfies Prisma.ProductInclude;

export type PublicProductListRow = Prisma.ProductGetPayload<{
  include: typeof PUBLIC_PRODUCT_LIST_INCLUDE;
}>;

export function toPublicSummary(row: PublicProductListRow): PublicProductSummaryDto {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    shortDescription: row.shortDescription,
    priceMin: moneyToString(row.priceMin) ?? '0.00',
    priceMax: moneyToString(row.priceMax),
    inStock: row.variants.some(isVariantAvailable),
    isFeatured: row.isFeatured,
    brand: row.brand ? { name: row.brand.name, slug: row.brand.slug } : null,
    categories: row.categories.map((link) => ({
      name: link.category.name,
      slug: link.category.slug,
    })),
    primaryImage: row.images[0]
      ? { imageUrl: row.images[0].imageUrl, altText: row.images[0].altText }
      : null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Full projection for the public detail endpoint. */
export const PUBLIC_PRODUCT_DETAIL_INCLUDE = {
  brand: { select: { name: true, slug: true, isActive: true } },
  categories: {
    where: { category: { isActive: true } },
    select: { category: { select: { name: true, slug: true } } },
  },
  images: {
    orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
    select: { imageUrl: true, altText: true, variantId: true },
  },
  attributes: {
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    select: { name: true, value: true, unit: true },
  },
  options: {
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    include: {
      values: { orderBy: [{ sortOrder: 'asc' }, { value: 'asc' }], select: { value: true } },
    },
  },
  variants: {
    where: { isActive: true },
    orderBy: [{ isDefault: 'desc' }, { sortOrder: 'asc' }],
    select: {
      id: true,
      sku: true,
      price: true,
      compareAtPrice: true,
      isDefault: true,
      trackInventory: true,
      allowBackorder: true,
      stockQuantity: true,
      optionValues: {
        orderBy: { optionValueId: 'asc' },
        select: {
          optionValue: {
            select: { value: true, option: { select: { name: true, sortOrder: true } } },
          },
        },
      },
    },
  },
} satisfies Prisma.ProductInclude;

export type PublicProductDetailRow = Prisma.ProductGetPayload<{
  include: typeof PUBLIC_PRODUCT_DETAIL_INCLUDE;
}>;

export function toPublicDetail(row: PublicProductDetailRow): PublicProductDetailDto {
  return {
    ...toPublicSummary(row),
    description: row.description,
    metaTitle: row.metaTitle,
    metaDescription: row.metaDescription,
    images: row.images.map((image) => ({
      imageUrl: image.imageUrl,
      altText: image.altText,
      variantId: image.variantId,
    })),
    attributes: row.attributes.map((attribute) => ({
      name: attribute.name,
      value: attribute.value,
      unit: attribute.unit,
    })),
    options: row.options.map((option) => ({
      name: option.name,
      values: option.values.map((value) => value.value),
    })),
    variants: row.variants.map((variant) => ({
      id: variant.id,
      sku: variant.sku,
      price: moneyToString(variant.price) as string,
      compareAtPrice: moneyToString(variant.compareAtPrice),
      available: isVariantAvailable(variant),
      isDefault: variant.isDefault,
      options: variant.optionValues
        .map((link) => ({ name: link.optionValue.option.name, value: link.optionValue.value }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    })),
  };
}
