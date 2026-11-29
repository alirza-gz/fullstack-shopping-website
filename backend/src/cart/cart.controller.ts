import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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
import { AddCartItemDto, UpdateCartItemDto } from './dto/cart.dtos.js';
import { CartResponseDto } from './dto/cart.response.dto.js';
import { CartService } from './cart.service.js';

/**
 * Shopping cart — every operation requires authentication and derives the
 * owner strictly from the JWT context (never from request fields).
 */
@ApiTags('Cart')
@ApiBearerAuth()
@Controller('cart')
export class CartController {
  constructor(private readonly cartService: CartService) {}

  @Get()
  @ApiOperation({
    summary: 'Get the current cart',
    description:
      'Returns all cart lines with current prices, price-change flags, availability ' +
      'status and the cart summary. Creates an empty cart on first access.',
  })
  @ApiOkResponse({ description: 'The user cart.', type: CartResponseDto })
  @ApiUnauthorizedResponse({ description: 'Authentication required.', type: ApiErrorResponseDto })
  async getCart(@CurrentUser() user: AuthenticatedUser): Promise<CartResponseDto> {
    return this.cartService.getCart(user.id);
  }

  @Post('items')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Add a variant to the cart',
    description:
      'Merges into an existing line for the same variant (quantity increments). ' +
      'Validates availability and stock rules; the price snapshot is taken on first add only.',
  })
  @ApiOkResponse({ description: 'Updated cart.', type: CartResponseDto })
  @ApiBadRequestResponse({ description: 'Validation failed.', type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ description: 'Variant not found.', type: ApiErrorResponseDto })
  @ApiConflictResponse({
    description: 'PRODUCT_NOT_AVAILABLE / VARIANT_NOT_AVAILABLE / INSUFFICIENT_STOCK.',
    type: ApiErrorResponseDto,
  })
  async addItem(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AddCartItemDto,
  ): Promise<CartResponseDto> {
    return this.cartService.addItem(user.id, dto);
  }

  @Patch('items/:itemId')
  @ApiOperation({
    summary: 'Update a cart item quantity',
    description: 'Ownership-scoped: another user’s item id is a 404. Validates stock rules.',
  })
  @ApiOkResponse({ description: 'Updated cart.', type: CartResponseDto })
  @ApiNotFoundResponse({
    description: 'CART_ITEM_NOT_FOUND (or not owned).',
    type: ApiErrorResponseDto,
  })
  async updateItem(
    @CurrentUser() user: AuthenticatedUser,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: UpdateCartItemDto,
  ): Promise<CartResponseDto> {
    return this.cartService.updateItemQuantity(user.id, itemId, dto);
  }

  @Delete('items/:itemId')
  @ApiOperation({ summary: 'Remove a cart item' })
  @ApiOkResponse({ description: 'Updated cart.', type: CartResponseDto })
  @ApiNotFoundResponse({
    description: 'CART_ITEM_NOT_FOUND (or not owned).',
    type: ApiErrorResponseDto,
  })
  async removeItem(
    @CurrentUser() user: AuthenticatedUser,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ): Promise<CartResponseDto> {
    return this.cartService.removeItem(user.id, itemId);
  }

  @Delete()
  @ApiOperation({
    summary: 'Clear the cart',
    description: 'Removes all items but keeps the cart itself for future use.',
  })
  @ApiOkResponse({ description: 'Empty cart.', type: CartResponseDto })
  async clearCart(@CurrentUser() user: AuthenticatedUser): Promise<CartResponseDto> {
    return this.cartService.clearCart(user.id);
  }
}
