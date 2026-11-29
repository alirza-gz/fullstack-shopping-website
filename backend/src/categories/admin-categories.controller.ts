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
  CreateCategoryDto,
  ListCategoriesQueryDto,
  UpdateCategoryDto,
  UpdateCategoryStatusDto,
} from './dto/category.dtos.js';
import { CategoryResponseDto, toCategoryResponse } from './dto/category.response.dto.js';
import { CategoriesService } from './categories.service.js';

/**
 * Administrative category management — ADMIN only via the global RolesGuard.
 */
@ApiTags('Admin — Categories')
@ApiBearerAuth()
@Roles(ADMIN_ROLE)
@Controller('admin/categories')
export class AdminCategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Get()
  @ApiOperation({ summary: 'List categories (searchable, filterable) — ADMIN only' })
  @ApiOkResponse({ description: 'Paginated categories.', type: [CategoryResponseDto] })
  @ApiForbiddenResponse({ description: 'ADMIN role required.', type: ApiErrorResponseDto })
  async list(
    @Query() query: ListCategoriesQueryDto,
  ): Promise<PaginatedResponse<CategoryResponseDto>> {
    const result = await this.categoriesService.listAdmin(query);
    return { ...result, items: result.items.map(toCategoryResponse) };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Category detail (with children + product count) — ADMIN only' })
  @ApiOkResponse({ description: 'Category detail.', type: CategoryResponseDto })
  @ApiNotFoundResponse({ description: 'Category not found.', type: ApiErrorResponseDto })
  async getById(@Param('id', ParseUUIDPipe) id: string): Promise<CategoryResponseDto> {
    return toCategoryResponse(await this.categoriesService.getAdmin(id));
  }

  @Post()
  @ApiOperation({ summary: 'Create a category — ADMIN only' })
  @ApiOkResponse({ description: 'Category created.', type: CategoryResponseDto })
  @ApiBadRequestResponse({ description: 'Validation failed.', type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ description: 'Parent category not found.', type: ApiErrorResponseDto })
  async create(@Body() dto: CreateCategoryDto): Promise<CategoryResponseDto> {
    return toCategoryResponse(await this.categoriesService.create(dto));
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a category — ADMIN only' })
  @ApiOkResponse({ description: 'Category updated.', type: CategoryResponseDto })
  @ApiNotFoundResponse({ description: 'Category not found.', type: ApiErrorResponseDto })
  @ApiConflictResponse({
    description: 'Circular hierarchy or duplicate slug.',
    type: ApiErrorResponseDto,
  })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCategoryDto,
  ): Promise<CategoryResponseDto> {
    return toCategoryResponse(await this.categoriesService.update(id, dto));
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Activate/deactivate a category — ADMIN only' })
  @ApiOkResponse({ description: 'Status updated.', type: CategoryResponseDto })
  async updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCategoryStatusDto,
  ): Promise<CategoryResponseDto> {
    return toCategoryResponse(await this.categoriesService.updateStatus(id, dto.isActive));
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Delete a category — ADMIN only',
    description: 'Refused while the category has subcategories or attached products.',
  })
  @ApiOkResponse({ description: 'Category deleted.' })
  @ApiConflictResponse({
    description: 'Category has children or products.',
    type: ApiErrorResponseDto,
  })
  @HttpCode(HttpStatus.OK)
  async delete(@Param('id', ParseUUIDPipe) id: string): Promise<{ message: string }> {
    await this.categoriesService.delete(id);
    return { message: 'Category deleted' };
  }
}
