import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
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
} from 'class-validator';

const trim = Transform(({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : undefined,
);

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class CreateCategoryDto {
  @ApiProperty({ example: 'Electronics', minLength: 2, maxLength: 96 })
  @trim
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(96)
  name!: string;

  @ApiPropertyOptional({ description: 'Defaults to a slugified name.' })
  @trim
  @IsOptional()
  @IsString()
  @Matches(SLUG_PATTERN, {
    message: 'slug must be URL-friendly (lowercase letters, digits, dashes)',
  })
  @MaxLength(120)
  slug?: string;

  @ApiPropertyOptional()
  @trim
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ format: 'url' })
  @trim
  @IsOptional()
  @IsString()
  @Matches(/^https?:\/\/.+$/, { message: 'imageUrl must be a valid http(s) URL' })
  @MaxLength(500)
  imageUrl?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Parent category id.' })
  @IsOptional()
  @IsUUID('4')
  parentId?: string;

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
}

export class UpdateCategoryDto {
  @ApiPropertyOptional()
  @trim
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(96)
  name?: string;

  @ApiPropertyOptional()
  @trim
  @IsOptional()
  @IsString()
  @Matches(SLUG_PATTERN, {
    message: 'slug must be URL-friendly (lowercase letters, digits, dashes)',
  })
  @MaxLength(120)
  slug?: string;

  @ApiPropertyOptional()
  @trim
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional()
  @trim
  @IsOptional()
  @IsString()
  @Matches(/^https?:\/\/.+$/, { message: 'imageUrl must be a valid http(s) URL' })
  @MaxLength(500)
  imageUrl?: string;

  @ApiPropertyOptional({ description: 'Re-parent the category; circular chains are rejected.' })
  @IsOptional()
  @IsUUID('4')
  parentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;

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

export class UpdateCategoryStatusDto {
  @ApiProperty({ enum: ['true', 'false'], example: true })
  @Type(() => Boolean)
  @IsBoolean()
  isActive!: boolean;
}

export class ListCategoriesQueryDto {
  @ApiPropertyOptional({ description: 'Case-insensitive partial name match.' })
  @trim
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: ['active', 'inactive'] })
  @IsOptional()
  @IsIn(['active', 'inactive'])
  status?: 'active' | 'inactive';
}
