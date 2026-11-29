import { ApiProperty } from '@nestjs/swagger';
import type { PageMeta } from './paginated-response.util.js';

/** OpenAPI model of the pagination metadata block. */
export class PageMetaDto {
  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 42 })
  totalItems!: number;

  @ApiProperty({ example: 3 })
  totalPages!: number;

  @ApiProperty({ example: true })
  hasNextPage!: boolean;

  @ApiProperty({ example: false })
  hasPreviousPage!: boolean;
}

export function toPageMetaDto(meta: PageMeta): PageMetaDto {
  return { ...meta };
}
