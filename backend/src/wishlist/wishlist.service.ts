import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ProductStatus, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { moneyToString } from '../common/utils/money.util.js';
import {
  buildPaginatedResponse,
  type PaginatedResponse,
} from '../common/api/paginated-response.util.js';
import { toPageMetaDto } from '../common/api/page-meta.dto.js';
import { hasSufficientStock } from '../cart/cart-availability.util.js';
import type { AddWishlistItemDto, MoveToCartDto, WishlistQueryDto } from '../cart/dto/cart.dtos.js';
import type { WishlistItemResponseDto, WishlistResponseDto } from './dto/wishlist.response.dto.js';

const WISHLIST_ITEM_INCLUDE = {
  product: {
    select: {
      id: true,
      name: true,
      slug: true,
      status: true,
      priceMin: true,
      brand: { select: { name: true, slug: true, isActive: true } },
      categories: { where: { category: { isActive: true } }, select: { categoryId: true } },
      images: { where: { isPrimary: true }, take: 1, select: { imageUrl: true } },
      variants: {
        where: { isActive: true },
        select: { trackInventory: true, allowBackorder: true, stockQuantity: true },
      },
    },
  },
} satisfies Prisma.WishlistItemInclude;

type WishlistItemRow = Prisma.WishlistItemGetPayload<{ include: typeof WISHLIST_ITEM_INCLUDE }>;

/**
 * Per-user wishlist. Products are saved without choosing a variant; rows
 * survive product archival and their availability is reported per response.
 */
@Injectable()
export class WishlistService {
  constructor(private readonly prisma: PrismaService) {}

  async getWishlist(userId: string, query: WishlistQueryDto): Promise<WishlistResponseDto> {
    const wishlist = await this.getOrCreateWishlist(userId);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: Prisma.WishlistItemWhereInput = { wishlistId: wishlist.id };
    const [rows, totalItems] = await this.prisma.$transaction([
      this.prisma.wishlistItem.findMany({
        where,
        include: WISHLIST_ITEM_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.wishlistItem.count({ where }),
    ]);

    const paginated: PaginatedResponse<WishlistItemResponseDto> = buildPaginatedResponse(
      rows.map((row) => this.toItemResponse(row)),
      page,
      limit,
      totalItems,
    );

    return {
      wishlistId: wishlist.id,
      items: paginated.items,
      pagination: toPageMetaDto(paginated.pagination),
    };
  }

  /**
   * Idempotent add: saving an already-saved product returns the existing
   * item (unique (wishlistId, productId) + safe upsert under concurrency).
   */
  async addItem(userId: string, dto: AddWishlistItemDto): Promise<WishlistResponseDto> {
    const product = await this.prisma.product.findUnique({
      where: { id: dto.productId },
      select: { id: true },
    });
    if (!product) {
      throw new NotFoundException({ code: 'PRODUCT_NOT_FOUND', message: 'Product not found' });
    }

    const wishlist = await this.getOrCreateWishlist(userId);
    await this.prisma.wishlistItem.upsert({
      where: { wishlistId_productId: { wishlistId: wishlist.id, productId: dto.productId } },
      update: {},
      create: { wishlistId: wishlist.id, productId: dto.productId },
      select: { id: true },
    });

    return this.getWishlist(userId, { page: 1, limit: 20 });
  }

  async removeItem(userId: string, itemId: string): Promise<WishlistResponseDto> {
    await this.ownWishlistItem(userId, itemId);
    await this.prisma.wishlistItem.delete({ where: { id: itemId }, select: { id: true } });
    return this.getWishlist(userId, { page: 1, limit: 20 });
  }

  async clearWishlist(userId: string): Promise<WishlistResponseDto> {
    const wishlist = await this.getOrCreateWishlist(userId);
    await this.prisma.wishlistItem.deleteMany({ where: { wishlistId: wishlist.id } });
    return this.getWishlist(userId, { page: 1, limit: 20 });
  }

  /**
   * Moves a saved product into the cart: the variant must belong to the
   * wishlist product and satisfy availability/stock rules. The cart write and
   * the wishlist removal run in ONE transaction — a failure preserves the
   * wishlist item untouched.
   */
  async moveToCart(userId: string, itemId: string, dto: MoveToCartDto): Promise<void> {
    const wishlistItem = await this.ownWishlistItem(userId, itemId);

    const variant = await this.prisma.productVariant.findUnique({
      where: { id: dto.variantId },
      select: {
        id: true,
        productId: true,
        isActive: true,
        trackInventory: true,
        allowBackorder: true,
        stockQuantity: true,
        product: {
          select: {
            id: true,
            status: true,
            brand: { select: { isActive: true } },
            categories: { where: { category: { isActive: true } }, select: { categoryId: true } },
          },
        },
      },
    });

    if (!variant || variant.productId !== wishlistItem.productId) {
      throw new BadRequestException({
        code: 'VARIANT_NOT_AVAILABLE',
        message: 'The selected variant does not belong to this wishlist product',
      });
    }

    const product = variant.product;
    if (
      product.status !== ProductStatus.ACTIVE ||
      (product.brand !== null && !product.brand.isActive) ||
      product.categories.length === 0
    ) {
      throw new ConflictException({
        code: 'PRODUCT_NOT_AVAILABLE',
        message: 'This product is not available for purchase',
      });
    }
    if (!variant.isActive) {
      throw new ConflictException({
        code: 'VARIANT_NOT_AVAILABLE',
        message: 'This variant is no longer available',
      });
    }

    const existingCartItem = await this.prisma.cartItem.findFirst({
      where: { cart: { userId }, variantId: dto.variantId },
      select: { quantity: true },
    });
    const existingCartQuantity = await this.resolveExistingCartQuantity(
      userId,
      dto.variantId,
      existingCartItem,
    );
    if (!hasSufficientStock(variant, existingCartQuantity + dto.quantity)) {
      throw new ConflictException({
        code: 'INSUFFICIENT_STOCK',
        message: 'The requested quantity exceeds the available stock',
      });
    }

    await this.prisma.$transaction(async (tx) => {
      // Cart line merge with the same semantics as CartService.addItem.
      const cart = await tx.cart.upsert({
        where: { userId },
        update: {},
        create: { userId },
        select: { id: true },
      });
      const existingInTx = await tx.cartItem.findUnique({
        where: { cartId_variantId: { cartId: cart.id, variantId: dto.variantId } },
        select: { id: true, quantity: true, unitPriceAtAdded: true },
      });

      if (existingInTx) {
        await tx.cartItem.update({
          where: { id: existingInTx.id },
          data: { quantity: { increment: dto.quantity } },
          select: { id: true },
        });
      } else {
        const variantPrice = await tx.productVariant.findUniqueOrThrow({
          where: { id: dto.variantId },
          select: { price: true },
        });
        await tx.cartItem.create({
          data: {
            cartId: cart.id,
            variantId: dto.variantId,
            quantity: dto.quantity,
            unitPriceAtAdded: variantPrice.price,
          },
          select: { id: true },
        });
      }

      // Only after the cart write succeeded, inside the same transaction.
      await tx.wishlistItem.delete({ where: { id: wishlistItem.id }, select: { id: true } });
    });
  }

  private async resolveExistingCartQuantity(
    userId: string,
    variantId: string,
    existingCartItem: { quantity: number } | null,
  ): Promise<number> {
    if (existingCartItem) return existingCartItem.quantity;
    const cart = await this.prisma.cart.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!cart) return 0;
    const item = await this.prisma.cartItem.findUnique({
      where: { cartId_variantId: { cartId: cart.id, variantId } },
      select: { quantity: true },
    });
    return item?.quantity ?? 0;
  }

  private async ownWishlistItem(userId: string, itemId: string) {
    const item = await this.prisma.wishlistItem.findFirst({
      where: { id: itemId, wishlist: { userId } },
      select: { id: true, productId: true },
    });
    if (!item) {
      throw new NotFoundException({
        code: 'WISHLIST_ITEM_NOT_FOUND',
        message: 'Wishlist item not found',
      });
    }
    return item;
  }

  private toItemResponse(row: WishlistItemRow): WishlistItemResponseDto {
    const product = row.product;
    const purchasable =
      product.status === ProductStatus.ACTIVE &&
      (product.brand === null || product.brand.isActive) &&
      product.categories.length > 0 &&
      product.variants.some(
        (variant) => !variant.trackInventory || variant.allowBackorder || variant.stockQuantity > 0,
      );

    return {
      itemId: row.id,
      productId: product.id,
      productName: product.name,
      productSlug: product.slug,
      productPrimaryImage: product.images[0]?.imageUrl ?? null,
      brand: product.brand ? { name: product.brand.name, slug: product.brand.slug } : null,
      currentMinPrice: purchasable ? moneyToString(product.priceMin) : null,
      availabilityStatus: purchasable ? 'AVAILABLE' : 'UNAVAILABLE',
      addedAt: row.createdAt.toISOString(),
    };
  }

  private async getOrCreateWishlist(userId: string) {
    return this.prisma.wishlist.upsert({
      where: { userId },
      update: {},
      create: { userId },
      select: { id: true, userId: true },
    });
  }
}
