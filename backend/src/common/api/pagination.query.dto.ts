import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Max, Min } from 'class-validator';

/**
 * Shared query parameters for future paginated list endpoints
 * (products, orders, ...). Use as `@Query() query: PaginationQueryDto`.
 */
export class PaginationQueryDto {
  @ApiProperty({ required: false, minimum: 1, default: 1, description: 'Page number (1-based).' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiProperty({
    required: false,
    minimum: 1,
    maximum: 100,
    default: 20,
    description: 'Items per page (max 100).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;

  @ApiProperty({
    required: false,
    description: 'Field to sort by. Allowed values are defined per endpoint.',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  sortBy?: string;

  @ApiProperty({ required: false, enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder: 'asc' | 'desc' = 'desc';
}
