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
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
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
import { ProductsService } from './products.service.js';
import { ProductVariantsService } from './product-variants.service.js';
import { ProductImagesService } from './product-images.service.js';
import { ProductConfigurationService } from './product-configuration.service.js';
import { toAdminProduct } from './product-mappers.util.js';
import type { AdminProductListRow } from './products.service.js';
import {
  AdminAttributeDto,
  AdminImageDto,
  AdminOptionDto,
  AdminProductResponseDto,
  AdminVariantDto,
} from './dto/admin-product.response.dto.js';
import {
  AdminListProductsQueryDto,
  CreateImageDto,
  CreateProductDto,
  CreateVariantDto,
  ReplaceAttributesDto,
  ReplaceOptionsDto,
  UpdateImageDto,
  UpdateProductDto,
  UpdateProductStatusDto,
  UpdateVariantDto,
} from './dto/product.dtos.js';

/** Administrative product management — ADMIN only. */
@ApiTags('Admin — Products')
@ApiBearerAuth()
@Roles(ADMIN_ROLE)
@Controller('admin/products')
export class AdminProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly variantsService: ProductVariantsService,
    private readonly imagesService: ProductImagesService,
    private readonly configurationService: ProductConfigurationService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List products (search/filter/paginate) — ADMIN only' })
  @ApiOkResponse({ description: 'Paginated products.' })
  @ApiForbiddenResponse({ description: 'ADMIN role required.', type: ApiErrorResponseDto })
  async list(
    @Query() query: AdminListProductsQueryDto,
  ): Promise<PaginatedResponse<AdminProductListRow>> {
    return this.productsService.listAdmin(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Full product detail — ADMIN only' })
  @ApiOkResponse({
    description: 'Product with variants, images, attributes and options.',
    type: AdminProductResponseDto,
  })
  @ApiNotFoundResponse({ description: 'Product not found.', type: ApiErrorResponseDto })
  async getById(@Param('id', ParseUUIDPipe) id: string): Promise<AdminProductResponseDto> {
    return toAdminProduct(await this.productsService.getAdmin(id));
  }

  @Post()
  @ApiOperation({
    summary: 'Create a product with variants — ADMIN only',
    description: 'Products are created as DRAFT. Publish via the status endpoint.',
  })
  @ApiCreatedResponse({ description: 'Product created.', type: AdminProductResponseDto })
  @ApiBadRequestResponse({ description: 'Validation failed.', type: ApiErrorResponseDto })
  @ApiConflictResponse({ description: 'Duplicate SKU.', type: ApiErrorResponseDto })
  async create(@Body() dto: CreateProductDto): Promise<AdminProductResponseDto> {
    return this.productsService.create(dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update product base fields/categories/brand — ADMIN only' })
  @ApiOkResponse({ description: 'Product updated.', type: AdminProductResponseDto })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductDto,
  ): Promise<AdminProductResponseDto> {
    return this.productsService.update(id, dto);
  }

  @Patch(':id/status')
  @ApiOperation({
    summary: 'Change product status (publish/archive/draft) — ADMIN only',
    description: 'Publishing requires ≥1 category and an active default variant.',
  })
  @ApiOkResponse({ description: 'Status updated.', type: AdminProductResponseDto })
  @ApiConflictResponse({ description: 'Publish requirements not met.', type: ApiErrorResponseDto })
  async updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductStatusDto,
  ): Promise<AdminProductResponseDto> {
    return this.productsService.updateStatus(id, dto);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Archive a product — ADMIN only',
    description: 'Soft delete: sets the status to ARCHIVED, preserving history.',
  })
  @ApiOkResponse({ description: 'Product archived.' })
  @HttpCode(HttpStatus.OK)
  async archive(@Param('id', ParseUUIDPipe) id: string): Promise<{ message: string }> {
    return this.productsService.archive(id);
  }

  // ── Variants ────────────────────────────────────────────────────────────

  @Post(':id/variants')
  @ApiOperation({ summary: 'Add a variant to a product — ADMIN only' })
  @ApiOkResponse({ description: 'Variant created.', type: AdminVariantDto })
  @ApiNotFoundResponse({ description: 'Product not found.', type: ApiErrorResponseDto })
  @ApiConflictResponse({
    description: 'Duplicate SKU or conflicting options.',
    type: ApiErrorResponseDto,
  })
  async addVariant(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateVariantDto,
  ): Promise<AdminVariantDto> {
    return this.variantsService.createVariant(id, dto);
  }

  @Patch(':id/variants/:variantId')
  @ApiOperation({ summary: 'Update a variant (price/options/default flag) — ADMIN only' })
  @ApiOkResponse({ description: 'Variant updated.', type: AdminVariantDto })
  @ApiNotFoundResponse({ description: 'Product or variant not found.', type: ApiErrorResponseDto })
  async updateVariant(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() dto: UpdateVariantDto,
  ): Promise<AdminVariantDto> {
    return this.variantsService.updateVariant(id, variantId, dto);
  }

  // ── Images ──────────────────────────────────────────────────────────────

  @Post(':id/images')
  @ApiOperation({ summary: 'Add an image — ADMIN only' })
  @ApiOkResponse({ description: 'Image added.', type: AdminImageDto })
  @ApiNotFoundResponse({ description: 'Product or variant not found.', type: ApiErrorResponseDto })
  async addImage(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateImageDto,
  ): Promise<AdminImageDto> {
    return this.imagesService.addImage(id, dto);
  }

  @Patch(':id/images/:imageId')
  @ApiOperation({ summary: 'Update image metadata/ordering — ADMIN only' })
  @ApiOkResponse({ description: 'Image updated.', type: AdminImageDto })
  async updateImage(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
    @Body() dto: UpdateImageDto,
  ): Promise<AdminImageDto> {
    return this.imagesService.updateImage(id, imageId, dto);
  }

  @Delete(':id/images/:imageId')
  @ApiOperation({
    summary: 'Remove an image — ADMIN only',
    description: 'If the primary image is removed, the earliest remaining image becomes primary.',
  })
  @ApiOkResponse({ description: 'Image removed.' })
  @HttpCode(HttpStatus.OK)
  async deleteImage(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
  ): Promise<{ message: string }> {
    return this.imagesService.deleteImage(id, imageId);
  }

  @Post(':id/images/:imageId/primary')
  @ApiOperation({ summary: 'Set the primary image (transactional) — ADMIN only' })
  @ApiOkResponse({ description: 'Primary image set.', type: AdminImageDto })
  async setPrimaryImage(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
  ): Promise<AdminImageDto> {
    return this.imagesService.setPrimary(id, imageId);
  }

  // ── Attributes & options ───────────────────────────────────────────────

  @Put(':id/attributes')
  @ApiOperation({ summary: 'Replace the attribute (specifications) set — ADMIN only' })
  @ApiOkResponse({ description: 'Attributes replaced.', type: [AdminAttributeDto] })
  async replaceAttributes(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReplaceAttributesDto,
  ): Promise<AdminAttributeDto[]> {
    return this.configurationService.replaceAttributes(id, dto);
  }

  @Put(':id/options')
  @ApiOperation({
    summary: 'Replace the option (variation axes) structure — ADMIN only',
    description: 'Clears existing variant↔value links; reassign variants afterwards.',
  })
  @ApiOkResponse({ description: 'Options replaced.', type: [AdminOptionDto] })
  async replaceOptions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReplaceOptionsDto,
  ): Promise<AdminOptionDto[]> {
    return this.configurationService.replaceOptions(id, dto);
  }
}
