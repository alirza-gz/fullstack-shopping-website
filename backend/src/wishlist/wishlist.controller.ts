import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiErrorResponseDto } from '../common/api/api-error.dto.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CartService } from '../cart/cart.service.js';
import { CartResponseDto } from '../cart/dto/cart.response.dto.js';
import { AddWishlistItemDto, MoveToCartDto, WishlistQueryDto } from '../cart/dto/cart.dtos.js';
import { WishlistService } from './wishlist.service.js';
import { WishlistResponseDto } from './dto/wishlist.response.dto.js';

/**
 * Wishlist — every operation requires authentication and derives the owner
 * strictly from the JWT context.
 */
@ApiTags('Wishlist')
@ApiBearerAuth()
@Controller('wishlist')
export class WishlistController {
  constructor(
    private readonly wishlistService: WishlistService,
    private readonly cartService: CartService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Get the current wishlist',
    description:
      'Paginated saved products with current prices and availability. Unavailable or ' +
      'archived products remain visible with availabilityStatus=UNAVAILABLE.',
  })
  @ApiOkResponse({ description: 'The user wishlist.', type: WishlistResponseDto })
  @ApiUnauthorizedResponse({ description: 'Authentication required.', type: ApiErrorResponseDto })
  async getWishlist(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: WishlistQueryDto,
  ): Promise<WishlistResponseDto> {
    return this.wishlistService.getWishlist(user.id, query);
  }

  @Post('items')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Save a product to the wishlist',
    description: 'Idempotent — re-adding a saved product returns the existing entry.',
  })
  @ApiOkResponse({
    description: 'Wishlist with the item (created or existing).',
    type: WishlistResponseDto,
  })
  @ApiNotFoundResponse({ description: 'PRODUCT_NOT_FOUND.', type: ApiErrorResponseDto })
  async addItem(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AddWishlistItemDto,
  ): Promise<WishlistResponseDto> {
    return this.wishlistService.addItem(user.id, dto);
  }

  @Delete('items/:itemId')
  @ApiOperation({ summary: 'Remove a wishlist item' })
  @ApiOkResponse({ description: 'Updated wishlist.', type: WishlistResponseDto })
  @ApiNotFoundResponse({
    description: 'WISHLIST_ITEM_NOT_FOUND (or not owned).',
    type: ApiErrorResponseDto,
  })
  async removeItem(
    @CurrentUser() user: AuthenticatedUser,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ): Promise<WishlistResponseDto> {
    return this.wishlistService.removeItem(user.id, itemId);
  }

  @Delete()
  @ApiOperation({ summary: 'Clear the wishlist (keeps the wishlist itself)' })
  @ApiOkResponse({ description: 'Empty wishlist.', type: WishlistResponseDto })
  async clearWishlist(@CurrentUser() user: AuthenticatedUser): Promise<WishlistResponseDto> {
    return this.wishlistService.clearWishlist(user.id);
  }

  @Post('items/:itemId/move-to-cart')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Move a wishlist product into the cart',
    description:
      'The selected variant must belong to the wishlist product and satisfy ' +
      'availability/stock rules. Cart write + wishlist removal run in one ' +
      'transaction; on failure the wishlist item is preserved.',
  })
  @ApiOkResponse({ description: 'Updated cart after the move.', type: CartResponseDto })
  @ApiBadRequestResponse({
    description: 'Variant does not belong to the wishlist product.',
    type: ApiErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'WISHLIST_ITEM_NOT_FOUND (or not owned).',
    type: ApiErrorResponseDto,
  })
  @ApiConflictResponse({
    description: 'PRODUCT_NOT_AVAILABLE / VARIANT_NOT_AVAILABLE / INSUFFICIENT_STOCK.',
    type: ApiErrorResponseDto,
  })
  async moveToCart(
    @CurrentUser() user: AuthenticatedUser,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: MoveToCartDto,
  ): Promise<CartResponseDto> {
    await this.wishlistService.moveToCart(user.id, itemId, dto);
    return this.cartService.getCart(user.id);
  }
}
