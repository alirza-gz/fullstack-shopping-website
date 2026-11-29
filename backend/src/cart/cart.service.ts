import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { evaluateCartAvailability, hasSufficientStock } from './cart-availability.util.js';
import type {
  CartResponseDto,
  CartItemResponseDto,
  CartSummaryDto,
} from './dto/cart.response.dto.js';
import type { AddCartItemDto, UpdateCartItemDto } from './dto/cart.dtos.js';

const CART_ITEM_INCLUDE = {
  variant: {
    select: {
      id: true,
      sku: true,
      price: true,
      isActive: true,
      trackInventory: true,
      allowBackorder: true,
      stockQuantity: true,
      optionValues: {
        orderBy: { optionValueId: 'asc' },
        select: {
          optionValue: {
            select: { value: true, option: { select: { name: true } } },
          },
        },
      },
      product: {
        select: {
          id: true,
          name: true,
          slug: true,
          status: true,
          brand: { select: { isActive: true } },
          categories: { where: { category: { isActive: true } }, select: { categoryId: true } },
          images: { where: { isPrimary: true }, take: 1, select: { imageUrl: true } },
        },
      },
    },
  },
} satisfies Prisma.CartItemInclude;

type CartItemRow = Prisma.CartItemGetPayload<{ include: typeof CART_ITEM_INCLUDE }>;

/**
 * Per-user shopping cart. Ownership always derives from the authenticated
 * user (never from request fields); the cart is created lazily via a unique
 * userId upsert, and repeat adds merge into a single line with an atomic
 * quantity increment. Prices in totals always come from the CURRENT variant
 * price — `unitPriceAtAdded` is informational only.
 */
@Injectable()
export class CartService {
  constructor(private readonly prisma: PrismaService) {}

  async getCart(userId: string): Promise<CartResponseDto> {
    const cart = await this.getOrCreateCart(userId);
    const items = await this.prisma.cartItem.findMany({
      where: { cartId: cart.id },
      include: CART_ITEM_INCLUDE,
      orderBy: { createdAt: 'asc' },
    });
    return this.buildCartResponse(cart.id, items);
  }

  async addItem(userId: string, dto: AddCartItemDto): Promise<CartResponseDto> {
    await this.assertVariantAddable(dto.variantId, dto.quantity, 0);

    const cart = await this.getOrCreateCart(userId);
    await this.upsertCartItem(cart.id, dto.variantId, dto.quantity);

    return this.getCart(userId);
  }

  async updateItemQuantity(
    userId: string,
    itemId: string,
    dto: UpdateCartItemDto,
  ): Promise<CartResponseDto> {
    const item = await this.ownCartItem(userId, itemId);
    await this.assertVariantAddable(item.variantId, dto.quantity, 0);

    await this.prisma.cartItem.update({
      where: { id: item.id },
      data: { quantity: dto.quantity },
      select: { id: true },
    });

    return this.getCart(userId);
  }

  async removeItem(userId: string, itemId: string): Promise<CartResponseDto> {
    const item = await this.ownCartItem(userId, itemId);
    await this.prisma.cartItem.delete({ where: { id: item.id }, select: { id: true } });
    return this.getCart(userId);
  }

  async clearCart(userId: string): Promise<CartResponseDto> {
    const cart = await this.getOrCreateCart(userId);
    await this.prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
    return this.getCart(userId);
  }

  /**
   * Ownership-scoped lookup: an item id that belongs to someone else's cart
   * is indistinguishable from a missing one (404 — no IDOR leak).
   */
  private async ownCartItem(userId: string, itemId: string) {
    const item = await this.prisma.cartItem.findFirst({
      where: { id: itemId, cart: { userId } },
      select: { id: true, variantId: true, quantity: true, unitPriceAtAdded: true },
    });
    if (!item) {
      throw new NotFoundException({ code: 'CART_ITEM_NOT_FOUND', message: 'Cart item not found' });
    }
    return item;
  }

  /**
   * Validates that `variantId` can be added with the requested quantity:
   * existence, product/variant availability, catalog visibility and stock
   * rules (respecting trackInventory/allowBackorder). `existingQuantity` is
   * the quantity already in the cart for merge scenarios.
   */
  private async assertVariantAddable(
    variantId: string,
    quantity: number,
    existingQuantity: number,
  ): Promise<void> {
    const variant = await this.prisma.productVariant.findUnique({
      where: { id: variantId },
      select: {
        id: true,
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

    if (!variant) {
      throw new NotFoundException({ code: 'VARIANT_NOT_FOUND', message: 'Variant not found' });
    }

    const product = variant.product;
    if (
      product.status !== 'ACTIVE' ||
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

    if (!hasSufficientStock(variant, existingQuantity + quantity)) {
      throw new ConflictException({
        code: 'INSUFFICIENT_STOCK',
        message: 'The requested quantity exceeds the available stock',
      });
    }
  }

  /**
   * Adds `quantity` of the variant to the cart — merging into an existing
   * line with an atomic increment (concurrent adds never lose updates), and
   * snapshotting the price only when the line is first created.
   */
  private async upsertCartItem(cartId: string, variantId: string, quantity: number): Promise<void> {
    const existing = await this.prisma.cartItem.findUnique({
      where: { cartId_variantId: { cartId, variantId } },
      select: {
        id: true,
        quantity: true,
        unitPriceAtAdded: true,
        variant: { select: { price: true } },
      },
    });

    if (existing) {
      // Re-validate merged quantity against stock, then atomically increment.
      await this.assertVariantAddable(variantId, quantity, existing.quantity);
      try {
        await this.prisma.cartItem.update({
          where: { id: existing.id },
          data: { quantity: { increment: quantity } },
          select: { id: true },
        });
        return;
      } catch {
        // fall through to the upsert path below on unexpected conflicts
      }
    }

    const variant = await this.prisma.productVariant.findUniqueOrThrow({
      where: { id: variantId },
      select: { price: true },
    });

    try {
      await this.prisma.cartItem.create({
        data: {
          cartId,
          variantId,
          quantity,
          unitPriceAtAdded: variant.price,
        },
        select: { id: true },
      });
    } catch (error) {
      // Lost a create race against a concurrent add — merge instead.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        await this.prisma.cartItem.update({
          where: { cartId_variantId: { cartId, variantId } },
          data: { quantity: { increment: quantity } },
          select: { id: true },
        });
        return;
      }
      throw error;
    }
  }

  private async getOrCreateCart(userId: string) {
    return this.prisma.cart.upsert({
      where: { userId },
      update: {},
      create: { userId },
      select: { id: true, userId: true },
    });
  }

  private buildCartResponse(cartId: string, rows: CartItemRow[]): CartResponseDto {
    const items = rows.map((row) => this.toCartItemResponse(row));
    const available = items.filter((item) => item.isAvailable);

    const subtotal = available.reduce(
      (sum, item) => sum.plus(item.lineSubtotal),
      new Prisma.Decimal(0),
    );
    const totalQuantity = rows.reduce((sum, item) => sum + item.quantity, 0);

    const summary: CartSummaryDto = {
      totalItems: items.length,
      totalQuantity,
      subtotal: subtotal.toFixed(2),
      unavailableItems: items.length - available.length,
    };

    return { cartId, items, summary };
  }

  private toCartItemResponse(row: CartItemRow): CartItemResponseDto {
    const { variant, ...item } = row;
    const product = variant.product;
    const availability = evaluateCartAvailability({
      product: {
        status: product.status,
        brand: product.brand,
        activeCategoryCount: product.categories.length,
      },
      variant: {
        isActive: variant.isActive,
        trackInventory: variant.trackInventory,
        allowBackorder: variant.allowBackorder,
        stockQuantity: variant.stockQuantity,
      },
    });

    const lineSubtotal = variant.price.mul(item.quantity);
    const priceChanged = !variant.price.equals(item.unitPriceAtAdded);

    return {
      cartItemId: item.id,
      productId: product.id,
      productName: product.name,
      productSlug: product.slug,
      productPrimaryImage: product.images[0]?.imageUrl ?? null,
      variantId: variant.id,
      sku: variant.sku,
      selectedOptions: variant.optionValues.map((link) => ({
        name: link.optionValue.option.name,
        value: link.optionValue.value,
      })),
      currentUnitPrice: variant.price.toFixed(2),
      priceAtAdded: item.unitPriceAtAdded.toFixed(2),
      priceChanged,
      quantity: item.quantity,
      lineSubtotal: lineSubtotal.toFixed(2),
      availabilityStatus: availability.status,
      isAvailable: availability.isAvailable,
    };
  }
}
