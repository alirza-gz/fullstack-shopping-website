import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PageMetaDto } from '../../common/api/page-meta.dto.js';

export class WishlistBrandDto {
  @ApiProperty()
  name!: string;

  @ApiProperty()
  slug!: string;
}

export class WishlistItemResponseDto {
  @ApiProperty({ format: 'uuid', description: 'Wishlist item id (use for remove/move).' })
  itemId!: string;

  @ApiProperty({ format: 'uuid' })
  productId!: string;

  @ApiProperty()
  productName!: string;

  @ApiProperty()
  productSlug!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  productPrimaryImage?: string | null;

  @ApiPropertyOptional({ type: WishlistBrandDto, nullable: true })
  brand?: WishlistBrandDto | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Current lowest active-variant price (decimal string), when purchasable.',
  })
  currentMinPrice?: string | null;

  @ApiProperty({ enum: ['AVAILABLE', 'UNAVAILABLE'] })
  availabilityStatus!: 'AVAILABLE' | 'UNAVAILABLE';

  @ApiProperty({ format: 'date-time' })
  addedAt!: string;
}

export class WishlistResponseDto {
  @ApiProperty({ format: 'uuid' })
  wishlistId!: string;

  @ApiProperty({ type: () => [WishlistItemResponseDto] })
  items!: WishlistItemResponseDto[];

  @ApiProperty({ type: PageMetaDto, description: 'Pagination metadata over the full wishlist.' })
  pagination!: PageMetaDto;
}
