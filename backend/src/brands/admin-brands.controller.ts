import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ADMIN_ROLE } from '../auth/auth.constants.js';
import { ApiErrorResponseDto } from '../common/api/api-error.dto.js';
import type { PaginatedResponse } from '../common/api/paginated-response.util.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import {
  CreateBrandDto,
  ListBrandsQueryDto,
  UpdateBrandDto,
  UpdateBrandStatusDto,
} from './dto/brand.dtos.js';
import {
  BrandResponseDto,
  toBrandResponse,
  toBrandWithCountResponse,
} from './dto/brand.response.dto.js';
import { BrandsService } from './brands.service.js';

/** Administrative brand management — ADMIN only. */
@ApiTags('Admin — Brands')
@ApiBearerAuth()
@Roles(ADMIN_ROLE)
@Controller('admin/brands')
export class AdminBrandsController {
  constructor(private readonly brandsService: BrandsService) {}

  @Get()
  @ApiOperation({ summary: 'List brands (search/filter/sort/paginate) — ADMIN only' })
  @ApiOkResponse({ description: 'Paginated brands.', type: [BrandResponseDto] })
  @ApiForbiddenResponse({ description: 'ADMIN role required.', type: ApiErrorResponseDto })
  async list(@Query() query: ListBrandsQueryDto): Promise<PaginatedResponse<BrandResponseDto>> {
    const result = await this.brandsService.listAdmin(query);
    return { ...result, items: result.items.map(toBrandWithCountResponse) };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Brand detail with product count — ADMIN only' })
  @ApiOkResponse({ description: 'Brand detail.', type: BrandResponseDto })
  @ApiNotFoundResponse({ description: 'Brand not found.', type: ApiErrorResponseDto })
  async getById(@Param('id', ParseUUIDPipe) id: string): Promise<BrandResponseDto> {
    return toBrandWithCountResponse(await this.brandsService.getAdmin(id));
  }

  @Post()
  @ApiOperation({ summary: 'Create a brand — ADMIN only' })
  @ApiOkResponse({ description: 'Brand created.', type: BrandResponseDto })
  @ApiBadRequestResponse({ description: 'Validation failed.', type: ApiErrorResponseDto })
  @ApiConflictResponse({ description: 'Duplicate name or slug.', type: ApiErrorResponseDto })
  async create(@Body() dto: CreateBrandDto): Promise<BrandResponseDto> {
    return toBrandResponse(await this.brandsService.create(dto));
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a brand — ADMIN only' })
  @ApiOkResponse({ description: 'Brand updated.', type: BrandResponseDto })
  @ApiNotFoundResponse({ description: 'Brand not found.', type: ApiErrorResponseDto })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBrandDto,
  ): Promise<BrandResponseDto> {
    return toBrandResponse(await this.brandsService.update(id, dto));
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Activate/deactivate a brand — ADMIN only' })
  @ApiOkResponse({ description: 'Status updated.', type: BrandResponseDto })
  async updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBrandStatusDto,
  ): Promise<BrandResponseDto> {
    return toBrandResponse(await this.brandsService.updateStatus(id, dto.isActive));
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Delete a brand — ADMIN only',
    description: 'Refused while products are assigned to the brand.',
  })
  @ApiOkResponse({ description: 'Brand deleted.' })
  @ApiConflictResponse({ description: 'Brand has attached products.', type: ApiErrorResponseDto })
  @HttpCode(HttpStatus.OK)
  async delete(@Param('id', ParseUUIDPipe) id: string): Promise<{ message: string }> {
    await this.brandsService.delete(id);
    return { message: 'Brand deleted' };
  }
}
