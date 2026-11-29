import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiErrorResponseDto } from '../common/api/api-error.dto.js';
import type { PaginatedResponse } from '../common/api/paginated-response.util.js';
import { Public } from '../common/decorators/public.decorator.js';
import { PublicCatalogService } from './public-catalog.service.js';
import { PublicListProductsQueryDto } from './dto/public-list-products.query.dto.js';
import {
  PublicProductDetailDto,
  PublicProductSummaryDto,
} from './dto/public-product.response.dto.js';

/**
 * Customer-facing product catalog. Only ACTIVE products with an active brand
 * and an active category are exposed; exact stock quantities stay internal.
 */
@ApiTags('Catalog — Products')
@Public()
@Controller('products')
export class PublicProductsController {
  constructor(private readonly catalogService: PublicCatalogService) {}

  @Get()
  @ApiOperation({
    summary: 'Public product listing',
    description:
      'Supports pagination, search, category/brand slugs, price range, in-stock and ' +
      'featured filters, and sorting by newest/price/name.',
  })
  @ApiOkResponse({ description: 'Paginated active products.', type: [PublicProductSummaryDto] })
  async list(
    @Query() query: PublicListProductsQueryDto,
  ): Promise<PaginatedResponse<PublicProductSummaryDto>> {
    return this.catalogService.listProducts(query);
  }

  @Get(':slug')
  @ApiOperation({
    summary: 'Public product detail by slug',
    description:
      'Returns descriptions, media, attributes, options and purchasable variants (no exact stock).',
  })
  @ApiOkResponse({ description: 'Active product detail.', type: PublicProductDetailDto })
  @ApiNotFoundResponse({
    description: 'Product not found or not publicly visible.',
    type: ApiErrorResponseDto,
  })
  async getBySlug(@Param('slug') slug: string): Promise<PublicProductDetailDto> {
    return this.catalogService.getProductBySlug(slug);
  }
}
