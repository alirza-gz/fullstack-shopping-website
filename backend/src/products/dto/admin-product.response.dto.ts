import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AdminCategoryRefDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  slug!: string;
}

export class AdminBrandRefDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  slug!: string;
}

// ── Admin responses ──────────────────────────────────────────────────────────

// ── Admin responses ──────────────────────────────────────────────────────────

export class AdminVariantDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'WH-BLACK-01' })
  sku!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  barcode?: string | null;

  @ApiProperty({ example: '199.99', description: 'Exact decimal string.' })
  price!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  compareAtPrice?: string | null;

  @ApiProperty()
  stockQuantity!: number;

  @ApiProperty()
  trackInventory!: boolean;

  @ApiProperty()
  allowBackorder!: boolean;

  @ApiProperty()
  isDefault!: boolean;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty()
  sortOrder!: number;

  @ApiProperty({ type: () => [AdminVariantOptionDto], default: [] })
  options!: AdminVariantOptionDto[];
}

export class AdminVariantOptionDto {
  @ApiProperty({ example: 'Color' })
  name!: string;

  @ApiProperty({ example: 'Black' })
  value!: string;
}

export class AdminImageDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  imageUrl!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  altText?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  variantId?: string | null;

  @ApiProperty()
  isPrimary!: boolean;

  @ApiProperty()
  sortOrder!: number;
}

export class AdminAttributeDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Material' })
  name!: string;

  @ApiProperty({ example: 'Cotton' })
  value!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  unit?: string | null;

  @ApiProperty()
  sortOrder!: number;
}

export class AdminOptionValueDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Black' })
  value!: string;

  @ApiProperty()
  sortOrder!: number;
}

export class AdminOptionDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Color' })
  name!: string;

  @ApiProperty()
  sortOrder!: number;

  @ApiProperty({ type: () => [AdminOptionValueDto] })
  values!: AdminOptionValueDto[];
}

export class AdminProductResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  slug!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  shortDescription?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  description?: string | null;

  @ApiProperty({ enum: ['DRAFT', 'ACTIVE', 'ARCHIVED'] })
  status!: 'DRAFT' | 'ACTIVE' | 'ARCHIVED';

  @ApiProperty()
  isFeatured!: boolean;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  brandId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '199.99' })
  priceMin?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '249.99' })
  priceMax?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  metaTitle?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  metaDescription?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, format: 'date-time' })
  publishedAt?: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;

  @ApiProperty({ type: () => [AdminVariantDto] })
  variants!: AdminVariantDto[];

  @ApiProperty({ type: () => [AdminImageDto] })
  images!: AdminImageDto[];

  @ApiProperty({ type: () => [AdminAttributeDto] })
  attributes!: AdminAttributeDto[];

  @ApiProperty({ type: () => [AdminOptionDto] })
  options!: AdminOptionDto[];

  @ApiProperty({ type: () => [AdminCategoryRefDto] })
  categories!: AdminCategoryRefDto[];

  @ApiPropertyOptional({ type: AdminBrandRefDto, nullable: true })
  brand?: AdminBrandRefDto | null;
}
