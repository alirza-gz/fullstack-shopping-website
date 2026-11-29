import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CartItemOptionDto {
  @ApiProperty({ example: 'Color' })
  name!: string;

  @ApiProperty({ example: 'Black' })
  value!: string;
}

export class CartItemResponseDto {
  @ApiProperty({ format: 'uuid', description: 'Cart item id (use for update/remove).' })
  cartItemId!: string;

  @ApiProperty({ format: 'uuid' })
  productId!: string;

  @ApiProperty()
  productName!: string;

  @ApiProperty()
  productSlug!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  productPrimaryImage?: string | null;

  @ApiProperty({ format: 'uuid' })
  variantId!: string;

  @ApiProperty()
  sku!: string;

  @ApiProperty({ type: () => [CartItemOptionDto], default: [] })
  selectedOptions!: CartItemOptionDto[];

  @ApiProperty({ description: 'Current authoritative variant price (decimal string).' })
  currentUnitPrice!: string;

  @ApiProperty({ description: 'Informational snapshot taken when first added.' })
  priceAtAdded!: string;

  @ApiProperty({ description: 'True when the current price differs from the snapshot.' })
  priceChanged!: boolean;

  @ApiProperty()
  quantity!: number;

  @ApiProperty({ description: 'currentUnitPrice × quantity (decimal string).' })
  lineSubtotal!: string;

  @ApiProperty({
    enum: ['AVAILABLE', 'PRODUCT_UNAVAILABLE', 'VARIANT_UNAVAILABLE', 'OUT_OF_STOCK'],
  })
  availabilityStatus!: 'AVAILABLE' | 'PRODUCT_UNAVAILABLE' | 'VARIANT_UNAVAILABLE' | 'OUT_OF_STOCK';

  @ApiProperty({ description: 'True when the line is purchasable right now.' })
  isAvailable!: boolean;
}

export class CartSummaryDto {
  @ApiProperty({ description: 'Distinct cart lines (including unavailable ones).' })
  totalItems!: number;

  @ApiProperty({ description: 'Sum of quantities across all lines.' })
  totalQuantity!: number;

  @ApiProperty({
    description: 'Sum of line subtotals over AVAILABLE items only (decimal string).',
  })
  subtotal!: string;

  @ApiProperty({ description: 'Lines currently not purchasable.' })
  unavailableItems!: number;
}

export class CartResponseDto {
  @ApiProperty({ format: 'uuid' })
  cartId!: string;

  @ApiProperty({ type: () => [CartItemResponseDto] })
  items!: CartItemResponseDto[];

  @ApiProperty({ type: CartSummaryDto })
  summary!: CartSummaryDto;
}
