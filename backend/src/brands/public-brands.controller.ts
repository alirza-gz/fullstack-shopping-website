import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiErrorResponseDto } from '../common/api/api-error.dto.js';
import type { PaginatedResponse } from '../common/api/paginated-response.util.js';
import { Public } from '../common/decorators/public.decorator.js';
import { ListBrandsQueryDto } from './dto/brand.dtos.js';
import { BrandResponseDto, toBrandResponse } from './dto/brand.response.dto.js';
import { BrandsService } from './brands.service.js';

/** Customer-facing brand endpoints — only active brands are exposed. */
@ApiTags('Catalog — Brands')
@Public()
@Controller('brands')
export class PublicBrandsController {
  constructor(private readonly brandsService: BrandsService) {}

  @Get()
  @ApiOperation({ summary: 'Active brands (paginated, searchable)' })
  @ApiOkResponse({ description: 'Paginated active brands.', type: [BrandResponseDto] })
  async list(@Query() query: ListBrandsQueryDto): Promise<PaginatedResponse<BrandResponseDto>> {
    const result = await this.brandsService.listPublic(query);
    return { ...result, items: result.items.map(toBrandResponse) };
  }

  @Get(':slug')
  @ApiOperation({ summary: 'Active brand by slug' })
  @ApiOkResponse({ description: 'Active brand.', type: BrandResponseDto })
  @ApiNotFoundResponse({ description: 'Brand not found or inactive.', type: ApiErrorResponseDto })
  async getBySlug(@Param('slug') slug: string): Promise<BrandResponseDto> {
    return toBrandResponse(await this.brandsService.getPublicBySlug(slug));
  }
}
