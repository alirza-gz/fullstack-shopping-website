import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/api/pagination.query.dto.js';
import { MONEY_MESSAGE, MONEY_PATTERN } from '../../common/utils/money.util.js';

const trim = Transform(({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : undefined,
);

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const PRODUCT_STATUSES = ['DRAFT', 'ACTIVE', 'ARCHIVED'] as const;
export type ProductStatusValue = (typeof PRODUCT_STATUSES)[number];

const money = Transform(({ value }: { value: unknown }) => {
  if (typeof value !== 'string' || value.trim() === '') return undefined;
  return value.trim();
});

export class VariantInputDto {
  @ApiPropertyOptional({ description: 'Auto-generated from the product slug when omitted.' })
  @trim
  @IsOptional()
  @IsString()
  @MaxLength(64)
  sku?: string;

  @ApiPropertyOptional({ example: '4001234567890' })
  @trim
  @IsOptional()
  @IsString()
  @MaxLength(64)
  barcode?: string;

  @ApiProperty({ description: `Price — ${MONEY_MESSAGE}`, example: '199.99' })
  @money
  @IsString()
  @Matches(MONEY_PATTERN, { message: `price ${MONEY_MESSAGE}` })
  price!: string;

  @ApiPropertyOptional({
    description: `Original/"was" price — ${MONEY_MESSAGE}`,
    example: '249.99',
  })
  @money
  @IsOptional()
  @IsString()
  @Matches(MONEY_PATTERN, { message: `compareAtPrice ${MONEY_MESSAGE}` })
  compareAtPrice?: string;

  @ApiPropertyOptional({ default: 0, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  stockQuantity?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  trackInventory?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  allowBackorder?: boolean;

  @ApiPropertyOptional({ default: false, description: 'Exactly one default variant per product.' })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  isDefault?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional({
    description: 'Option values this variant represents (product options must exist).',
    format: 'uuid',
    isArray: true,
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('4', { each: true })
  optionValueIds?: string[];
}

export class CreateProductDto {
  @ApiProperty({ example: 'Wireless Headphones', minLength: 2, maxLength: 160 })
  @trim
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(160)
  name!: string;

  @ApiPropertyOptional({ description: 'Defaults to a slugified name.' })
  @trim
  @IsOptional()
  @IsString()
  @Matches(SLUG_PATTERN, {
    message: 'slug must be URL-friendly (lowercase letters, digits, dashes)',
  })
  @MaxLength(140)
  slug?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @trim
  @IsOptional()
  @IsString()
  @MaxLength(500)
  shortDescription?: string;

  @ApiPropertyOptional({ maxLength: 20000 })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  description?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  brandId?: string;

  @ApiProperty({ format: 'uuid', isArray: true, minItems: 1 })
  @IsArray()
  @ArrayMinSize(1, { message: 'at least one category is required' })
  @ArrayMaxSize(20)
  @IsUUID('4', { each: true })
  categoryIds!: string[];

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  isFeatured?: boolean;

  @ApiPropertyOptional({ maxLength: 200 })
  @trim
  @IsOptional()
  @IsString()
  @MaxLength(200)
  metaTitle?: string;

  @ApiPropertyOptional({ maxLength: 320 })
  @trim
  @IsOptional()
  @IsString()
  @MaxLength(320)
  metaDescription?: string;

  @ApiProperty({
    type: () => [VariantInputDto],
    minItems: 1,
    description: 'At least one variant (price) is required.',
  })
  @IsArray()
  @ArrayMinSize(1, { message: 'at least one variant is required' })
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => VariantInputDto)
  variants!: VariantInputDto[];
}

export class UpdateProductDto {
  @ApiPropertyOptional()
  @trim
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name?: string;

  @ApiPropertyOptional()
  @trim
  @IsOptional()
  @IsString()
  @Matches(SLUG_PATTERN, {
    message: 'slug must be URL-friendly (lowercase letters, digits, dashes)',
  })
  @MaxLength(140)
  slug?: string;

  @ApiPropertyOptional()
  @trim
  @IsOptional()
  @IsString()
  @MaxLength(500)
  shortDescription?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  description?: string;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description: 'UUID, or null to detach the brand.',
  })
  @IsOptional()
  @ValidateIf((object: UpdateProductDto) => object.brandId !== null)
  @IsUUID('4', { message: 'brandId must be a UUID or null' })
  brandId?: string | null;

  @ApiPropertyOptional({ format: 'uuid', isArray: true, description: 'Replaces the category set.' })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1, { message: 'at least one category is required' })
  @ArrayMaxSize(20)
  @IsUUID('4', { each: true })
  categoryIds?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  isFeatured?: boolean;

  @ApiPropertyOptional()
  @trim
  @IsOptional()
  @IsString()
  @MaxLength(200)
  metaTitle?: string;

  @ApiPropertyOptional()
  @trim
  @IsOptional()
  @IsString()
  @MaxLength(320)
  metaDescription?: string;
}

export class UpdateProductStatusDto {
  @ApiProperty({ enum: PRODUCT_STATUSES })
  @IsIn(PRODUCT_STATUSES)
  status!: ProductStatusValue;
}

export class AdminListProductsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Partial match on name/slug/SKU.' })
  @trim
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: PRODUCT_STATUSES })
  @IsOptional()
  @IsIn(PRODUCT_STATUSES)
  status?: ProductStatusValue;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  brandId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  featured?: boolean;

  @ApiPropertyOptional({ enum: ['name', 'createdAt'], default: 'createdAt' })
  @IsOptional()
  @IsIn(['name', 'createdAt'])
  override sortBy?: 'name' | 'createdAt';
}

export class CreateVariantDto extends VariantInputDto {}

export class UpdateVariantDto {
  @ApiPropertyOptional()
  @trim
  @IsOptional()
  @IsString()
  @MaxLength(64)
  sku?: string;

  @ApiPropertyOptional()
  @trim
  @IsOptional()
  @IsString()
  @MaxLength(64)
  barcode?: string;

  @ApiPropertyOptional({ description: `Price — ${MONEY_MESSAGE}` })
  @money
  @IsOptional()
  @IsString()
  @Matches(MONEY_PATTERN, { message: `price ${MONEY_MESSAGE}` })
  price?: string;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description: 'Decimal string, or null to remove.',
  })
  @money
  @IsOptional()
  @ValidateIf((object: UpdateVariantDto) => object.compareAtPrice !== null)
  @IsString()
  @Matches(MONEY_PATTERN, { message: `compareAtPrice ${MONEY_MESSAGE}` })
  compareAtPrice?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ description: 'Moves the default flag to this variant.' })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  isDefault?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional({
    description: 'Replaces the option-value links; values must cover distinct options.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('4', { each: true })
  optionValueIds?: string[];
}

export class CreateImageDto {
  @ApiProperty({ format: 'url' })
  @trim
  @IsString()
  @IsNotEmpty()
  @Matches(/^https?:\/\/.+$/, { message: 'imageUrl must be a valid http(s) URL' })
  @MaxLength(500)
  imageUrl!: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @trim
  @IsOptional()
  @IsString()
  @MaxLength(200)
  altText?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Associate the image with a specific variant.',
  })
  @IsOptional()
  @IsUUID('4')
  variantId?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  isPrimary?: boolean;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class UpdateImageDto {
  @ApiPropertyOptional({ format: 'url' })
  @trim
  @IsOptional()
  @IsString()
  @Matches(/^https?:\/\/.+$/, { message: 'imageUrl must be a valid http(s) URL' })
  @MaxLength(500)
  imageUrl?: string;

  @ApiPropertyOptional()
  @trim
  @IsOptional()
  @IsString()
  @MaxLength(200)
  altText?: string;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description: 'UUID, or null to detach from the variant.',
  })
  @IsOptional()
  @ValidateIf((object: UpdateImageDto) => object.variantId !== null)
  @IsUUID('4', { message: 'variantId must be a UUID or null' })
  variantId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class AttributeInputDto {
  @ApiProperty({ example: 'Material', maxLength: 96 })
  @trim
  @IsString()
  @IsNotEmpty()
  @MinLength(1)
  @MaxLength(96)
  name!: string;

  @ApiProperty({ example: 'Cotton', maxLength: 256 })
  @trim
  @IsString()
  @IsNotEmpty()
  @MaxLength(256)
  value!: string;

  @ApiPropertyOptional({ example: 'g', maxLength: 32 })
  @trim
  @IsOptional()
  @IsString()
  @MaxLength(32)
  unit?: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class ReplaceAttributesDto {
  @ApiProperty({
    type: () => [AttributeInputDto],
    maxItems: 50,
    description: 'Replaces the full attribute set; names must be unique.',
  })
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => AttributeInputDto)
  attributes!: AttributeInputDto[];
}

export class OptionValueInputDto {
  @ApiProperty({ example: 'Black', maxLength: 64 })
  @trim
  @IsString()
  @IsNotEmpty()
  @MinLength(1)
  @MaxLength(64)
  value!: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class OptionInputDto {
  @ApiProperty({ example: 'Color', maxLength: 64 })
  @trim
  @IsString()
  @IsNotEmpty()
  @MinLength(1)
  @MaxLength(64)
  name!: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiProperty({ type: () => [OptionValueInputDto], minItems: 1, maxItems: 50 })
  @IsArray()
  @ArrayMinSize(1, { message: 'each option needs at least one value' })
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => OptionValueInputDto)
  values!: OptionValueInputDto[];
}

export class ReplaceOptionsDto {
  @ApiProperty({
    type: () => [OptionInputDto],
    maxItems: 10,
    description: 'Replaces the option structure; existing variant-value links are cleared.',
  })
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => OptionInputDto)
  options!: OptionInputDto[];
}
