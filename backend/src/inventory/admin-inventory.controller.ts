import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ADMIN_ROLE } from '../auth/auth.constants.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { ApiErrorResponseDto } from '../common/api/api-error.dto.js';
import type { PaginatedResponse } from '../common/api/paginated-response.util.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { InventoryService } from './inventory.service.js';
import { AdjustStockDto, InventoryQueryDto, MovementsQueryDto } from './dto/inventory.dtos.js';
import type { InventoryListRow, MovementRow } from './inventory.service.js';

/**
 * Inventory administration — ADMIN only. Public catalog responses never
 * expose the exact stock quantities surfaced here.
 */
@ApiTags('Admin — Inventory')
@ApiBearerAuth()
@Roles(ADMIN_ROLE)
@Controller('admin/inventory')
export class AdminInventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get()
  @ApiOperation({
    summary: 'Inventory across variants — ADMIN only',
    description: 'Search by product name or SKU; filter by availability; paginate and sort.',
  })
  @ApiOkResponse({ description: 'Paginated variants with stock info.' })
  @ApiForbiddenResponse({ description: 'ADMIN role required.', type: ApiErrorResponseDto })
  async list(@Query() query: InventoryQueryDto): Promise<PaginatedResponse<InventoryListRow>> {
    return this.inventoryService.list(query);
  }

  @Get(':variantId')
  @ApiOperation({ summary: 'Inventory detail for one variant — ADMIN only' })
  @ApiOkResponse({ description: 'Variant with stock info.' })
  @ApiNotFoundResponse({ description: 'Variant not found.', type: ApiErrorResponseDto })
  async getVariant(
    @Param('variantId', ParseUUIDPipe) variantId: string,
  ): Promise<InventoryListRow> {
    return this.inventoryService.getVariant(variantId);
  }

  @Post(':variantId/adjustments')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Manually adjust stock — ADMIN only',
    description:
      'Updates stock and writes an immutable audit movement in ONE transaction. ' +
      'Negative stock is rejected unless the variant allows backorder.',
  })
  @ApiOkResponse({ description: 'Updated variant + movement record.' })
  @ApiNotFoundResponse({ description: 'Variant not found.', type: ApiErrorResponseDto })
  @ApiConflictResponse({
    description: 'Adjustment would create negative stock.',
    type: ApiErrorResponseDto,
  })
  async adjust(
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() dto: AdjustStockDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{ variant: InventoryListRow; movement: MovementRow }> {
    return this.inventoryService.adjust(
      variantId,
      { quantityChange: dto.quantityChange, reason: dto.reason, note: dto.note },
      user.id,
    );
  }

  @Get(':variantId/movements')
  @ApiOperation({ summary: 'Audit trail of stock movements — ADMIN only' })
  @ApiOkResponse({ description: 'Paginated movements, newest first.' })
  @ApiNotFoundResponse({ description: 'Variant not found.', type: ApiErrorResponseDto })
  async movements(
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Query() query: MovementsQueryDto,
  ): Promise<PaginatedResponse<MovementRow>> {
    return this.inventoryService.listMovements(variantId, query.page ?? 1, query.limit ?? 20);
  }
}
