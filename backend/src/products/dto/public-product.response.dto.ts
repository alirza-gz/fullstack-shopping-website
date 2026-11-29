import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// ── Public (customer-facing) responses — no internal stock or admin fields ───

export class PublicVariantOptionDto {
  @ApiProperty({ example: 'Color' })
  name!: string;

  @ApiProperty({ example: 'Black' })
  value!: string;
}

export class PublicVariantDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'WH-BLACK-01' })
  sku!: string;

  @ApiProperty({ example: '199.99', description: 'Exact decimal string.' })
  price!: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'Original/"was" price.' })
  compareAtPrice?: string | null;

  @ApiProperty({ description: 'True when purchasable now (in stock, not tracked, or backorder).' })
  available!: boolean;

  @ApiProperty()
  isDefault!: boolean;

  @ApiProperty({ type: () => [PublicVariantOptionDto] })
  options!: PublicVariantOptionDto[];
}

export class PublicImageDto {
  @ApiProperty({ format: 'url' })
  imageUrl!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  altText?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Set when the image is variant-specific.',
  })
  variantId?: string | null;
}

export class PublicAttributeDto {
  @ApiProperty({ example: 'Material' })
  name!: string;

  @ApiProperty({ example: 'Cotton' })
  value!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  unit?: string | null;
}

export class PublicOptionDto {
  @ApiProperty({ example: 'Color' })
  name!: string;

  @ApiProperty({ type: () => [String], example: ['Black', 'White'] })
  values!: string[];
}

export class PublicCategoryRefDto {
  @ApiProperty()
  name!: string;

  @ApiProperty()
  slug!: string;
}

export class PublicBrandRefDto {
  @ApiProperty()
  name!: string;

  @ApiProperty()
  slug!: string;
}

/** Card/list projection used by GET /products. */
export class PublicProductSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  slug!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  shortDescription?: string | null;

  @ApiProperty({ description: 'Lowest active-variant price (exact decimal string).' })
  priceMin!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  priceMax?: string | null;

  @ApiProperty({ description: 'True when at least one active variant is purchasable.' })
  inStock!: boolean;

  @ApiProperty()
  isFeatured!: boolean;

  @ApiPropertyOptional({ type: PublicBrandRefDto, nullable: true })
  brand?: PublicBrandRefDto | null;

  @ApiProperty({ type: () => [PublicCategoryRefDto] })
  categories!: PublicCategoryRefDto[];

  @ApiPropertyOptional({ type: PublicImageDto, nullable: true })
  primaryImage?: PublicImageDto | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

/** Full projection used by GET /products/:slug. */
export class PublicProductDetailDto extends PublicProductSummaryDto {
  @ApiPropertyOptional({ type: String, nullable: true })
  description?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'SEO title.' })
  metaTitle?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'SEO description.' })
  metaDescription?: string | null;

  @ApiProperty({ type: () => [PublicImageDto] })
  images!: PublicImageDto[];

  @ApiProperty({ type: () => [PublicAttributeDto] })
  attributes!: PublicAttributeDto[];

  @ApiProperty({ type: () => [PublicOptionDto] })
  options!: PublicOptionDto[];

  @ApiProperty({ type: () => [PublicVariantDto] })
  variants!: PublicVariantDto[];
}
