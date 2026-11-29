import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/api/pagination.query.dto.js';
import { MONEY_MESSAGE, MONEY_PATTERN } from '../../common/utils/money.util.js';

const trim = Transform(({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : undefined,
);
const toMoney = Transform(({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined,
);

/** Public catalog listing query — filters, price range, availability, sorting. */
export class PublicListProductsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Partial match on name/description/SKU.', maxLength: 100 })
  @trim
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ description: 'Category slug filter.' })
  @trim
  @IsOptional()
  @IsString()
  @MaxLength(140)
  category?: string;

  @ApiPropertyOptional({ description: 'Brand slug filter.' })
  @trim
  @IsOptional()
  @IsString()
  @MaxLength(140)
  brand?: string;

  @ApiPropertyOptional({ description: `Minimum price — ${MONEY_MESSAGE}` })
  @toMoney
  @IsOptional()
  @IsString()
  @Matches(MONEY_PATTERN, { message: `minPrice ${MONEY_MESSAGE}` })
  minPrice?: string;

  @ApiPropertyOptional({ description: `Maximum price — ${MONEY_MESSAGE}` })
  @toMoney
  @IsOptional()
  @IsString()
  @Matches(MONEY_PATTERN, { message: `maxPrice ${MONEY_MESSAGE}` })
  maxPrice?: string;

  @ApiPropertyOptional({ description: 'Only products with at least one purchasable variant.' })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  inStock?: boolean;

  @ApiPropertyOptional({ description: 'Only featured products.' })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  featured?: boolean;

  @ApiPropertyOptional({ enum: ['createdAt', 'price', 'name'], default: 'createdAt' })
  @IsOptional()
  @IsIn(['createdAt', 'price', 'name'])
  override sortBy?: 'createdAt' | 'price' | 'name';
}
