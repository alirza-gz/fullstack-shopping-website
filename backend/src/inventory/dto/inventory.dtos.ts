import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

const trim = Transform(({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : undefined,
);
const toInt = Transform(({ value }: { value: unknown }) =>
  value === undefined || value === null || value === '' ? undefined : Number(value),
);

export class InventoryQueryDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @toInt
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  @IsOptional()
  @toInt
  @IsInt()
  @Min(1)
  limit?: number;

  @ApiPropertyOptional({ description: 'Partial match on product name or SKU.', maxLength: 100 })
  @trim
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: ['in_stock', 'out_of_stock'] })
  @IsOptional()
  @IsIn(['in_stock', 'out_of_stock'])
  availability?: 'in_stock' | 'out_of_stock';

  @ApiPropertyOptional({ enum: ['sku', 'stockQuantity', 'updatedAt'], default: 'updatedAt' })
  @IsOptional()
  @IsIn(['sku', 'stockQuantity', 'updatedAt'])
  sortBy?: 'sku' | 'stockQuantity' | 'updatedAt';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc';
}

export class AdjustStockDto {
  @ApiProperty({
    example: 25,
    description: 'Signed change applied to the stock quantity (negative = decrease, not 0).',
  })
  @toInt
  @IsInt({ message: 'quantityChange must be an integer' })
  quantityChange!: number;

  @ApiProperty({ enum: ['RESTOCK', 'CORRECTION', 'DAMAGE', 'LOSS', 'OTHER'] })
  @IsIn(['RESTOCK', 'CORRECTION', 'DAMAGE', 'LOSS', 'OTHER'], {
    message: 'reason must be RESTOCK, CORRECTION, DAMAGE, LOSS or OTHER',
  })
  reason!: 'RESTOCK' | 'CORRECTION' | 'DAMAGE' | 'LOSS' | 'OTHER';

  @ApiPropertyOptional({ maxLength: 500 })
  @trim
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class MovementsQueryDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @toInt
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  @IsOptional()
  @toInt
  @IsInt()
  @Min(1)
  limit?: number;
}
