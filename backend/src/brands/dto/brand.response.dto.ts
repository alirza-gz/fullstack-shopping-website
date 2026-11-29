import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { BrandRow, BrandWithCountRow } from '../brands.service.js';

export class BrandResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Acme' })
  name!: string;

  @ApiProperty({ example: 'acme' })
  slug!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  description?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  logoUrl?: string | null;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;

  @ApiPropertyOptional({ type: Number })
  productCount?: number;
}

export function toBrandResponse(row: BrandRow): BrandResponseDto {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    logoUrl: row.logoUrl,
    isActive: row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function toBrandWithCountResponse(row: BrandWithCountRow): BrandResponseDto {
  return { ...toBrandResponse(row), productCount: row._count.products };
}
