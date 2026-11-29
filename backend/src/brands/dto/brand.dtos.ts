import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const trim = Transform(({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : undefined,
);

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class CreateBrandDto {
  @ApiProperty({ example: 'Acme', minLength: 2, maxLength: 96 })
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
  @Matches(/^https?:\/\/.+$/, { message: 'logoUrl must be a valid http(s) URL' })
  @MaxLength(500)
  logoUrl?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateBrandDto {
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

  @ApiPropertyOptional({ format: 'url' })
  @trim
  @IsOptional()
  @IsString()
  @Matches(/^https?:\/\/.+$/, { message: 'logoUrl must be a valid http(s) URL' })
  @MaxLength(500)
  logoUrl?: string;
}

export class UpdateBrandStatusDto {
  @ApiProperty({ example: true })
  @Type(() => Boolean)
  @IsBoolean()
  isActive!: boolean;
}

export class ListBrandsQueryDto {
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

  @ApiPropertyOptional({ enum: ['name', 'createdAt'], default: 'name' })
  @IsOptional()
  @IsIn(['name', 'createdAt'])
  sortBy?: 'name' | 'createdAt';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'asc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc';

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number;
}
