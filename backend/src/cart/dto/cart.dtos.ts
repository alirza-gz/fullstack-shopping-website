import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsOptional, IsUUID, Max, Min } from 'class-validator';

const toInt = Transform(({ value }: { value: unknown }) =>
  value === undefined || value === null || value === '' ? undefined : Number(value),
);

export class AddCartItemDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4', { message: 'variantId must be a valid UUID' })
  @IsNotEmpty()
  variantId!: string;

  @ApiProperty({ minimum: 1, maximum: 999, example: 2 })
  @toInt
  @Type(() => Number)
  @IsInt({ message: 'quantity must be a positive integer' })
  @Min(1, { message: 'quantity must be at least 1' })
  @Max(999, { message: 'quantity must be at most 999' })
  quantity!: number;
}

export class UpdateCartItemDto {
  @ApiProperty({ minimum: 1, maximum: 999, example: 3 })
  @toInt
  @Type(() => Number)
  @IsInt({ message: 'quantity must be a positive integer' })
  @Min(1, { message: 'quantity must be at least 1' })
  @Max(999, { message: 'quantity must be at most 999' })
  quantity!: number;
}

export class WishlistQueryDto {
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

export class AddWishlistItemDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4', { message: 'productId must be a valid UUID' })
  @IsNotEmpty()
  productId!: string;
}

export class MoveToCartDto extends AddCartItemDto {}
