import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ADMIN_ROLE } from '../auth/auth.constants.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { ApiErrorResponseDto } from '../common/api/api-error.dto.js';
import type { PaginatedResponse } from '../common/api/paginated-response.util.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { UserResponseDto } from './dto/user.response.dto.js';
import { ListUsersQueryDto } from './dto/list-users.query.dto.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { UpdateUserRolesDto } from './dto/update-roles.dto.js';
import { UpdateUserStatusDto } from './dto/update-status.dto.js';
import { UsersService } from './users.service.js';

/**
 * User management. `me` endpoints are self-service; all other routes are
 * ADMIN-only via the global RolesGuard.
 */
@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get own profile' })
  @ApiOkResponse({ description: 'Own profile.', type: UserResponseDto })
  @ApiUnauthorizedResponse({ description: 'Authentication required.', type: ApiErrorResponseDto })
  async me(@CurrentUser() user: AuthenticatedUser): Promise<UserResponseDto> {
    return this.usersService.getProfile(user.id);
  }

  @Patch('me')
  @ApiOperation({
    summary: 'Update own profile',
    description: 'Only firstName, lastName and phone can be changed; roles and status cannot.',
  })
  @ApiOkResponse({ description: 'Updated profile.', type: UserResponseDto })
  @ApiBadRequestResponse({ description: 'Validation failed.', type: ApiErrorResponseDto })
  @ApiConflictResponse({ description: 'Phone number already in use.', type: ApiErrorResponseDto })
  @ApiUnauthorizedResponse({ description: 'Authentication required.', type: ApiErrorResponseDto })
  async updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateProfileDto,
  ): Promise<UserResponseDto> {
    return this.usersService.updateProfile(user.id, dto);
  }

  @Get()
  @Roles(ADMIN_ROLE)
  @ApiOperation({
    summary: 'List users (paginated, searchable, filterable) — ADMIN only',
    description:
      'Supports `page`, `limit`, `sortBy` (createdAt|email|firstName|lastName|phone), `sortOrder`, ' +
      '`search` (partial match on email/name/phone), `status` and `role` filters.',
  })
  @ApiOkResponse({ description: 'Paginated users.', type: UserResponseDto })
  @ApiForbiddenResponse({ description: 'ADMIN role required.', type: ApiErrorResponseDto })
  async list(@Query() query: ListUsersQueryDto): Promise<PaginatedResponse<UserResponseDto>> {
    return this.usersService.listUsers(query);
  }

  @Get(':id')
  @Roles(ADMIN_ROLE)
  @ApiOperation({ summary: 'Get a user by id — ADMIN only' })
  @ApiOkResponse({ description: 'User profile.', type: UserResponseDto })
  @ApiNotFoundResponse({ description: 'User not found.', type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ description: 'ADMIN role required.', type: ApiErrorResponseDto })
  async getById(@Param('id', ParseUUIDPipe) id: string): Promise<UserResponseDto> {
    return this.usersService.getUserById(id);
  }

  @Patch(':id/status')
  @Roles(ADMIN_ROLE)
  @ApiOperation({
    summary: 'Activate or suspend a user — ADMIN only',
    description: 'Self-suspension and suspension of the last active administrator are rejected.',
  })
  @ApiOkResponse({ description: 'Updated user.', type: UserResponseDto })
  @ApiBadRequestResponse({ description: 'Validation failed.', type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ description: 'User not found.', type: ApiErrorResponseDto })
  @ApiConflictResponse({
    description: 'Self-suspension or last-active-administrator protection triggered.',
    type: ApiErrorResponseDto,
  })
  @ApiForbiddenResponse({ description: 'ADMIN role required.', type: ApiErrorResponseDto })
  async updateStatus(
    @CurrentUser() actingUser: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserStatusDto,
  ): Promise<UserResponseDto> {
    return this.usersService.updateUserStatus(actingUser.id, id, dto);
  }

  @Patch(':id/roles')
  @Roles(ADMIN_ROLE)
  @ApiOperation({
    summary: 'Replace a user’s role set — ADMIN only',
    description: 'The last active administrator cannot be demoted.',
  })
  @ApiOkResponse({ description: 'Updated user.', type: UserResponseDto })
  @ApiBadRequestResponse({ description: 'Validation failed.', type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ description: 'User not found.', type: ApiErrorResponseDto })
  @ApiConflictResponse({
    description: 'Unknown role or last-active-administrator protection.',
    type: ApiErrorResponseDto,
  })
  @ApiForbiddenResponse({ description: 'ADMIN role required.', type: ApiErrorResponseDto })
  async updateRoles(
    @CurrentUser() actingUser: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserRolesDto,
  ): Promise<UserResponseDto> {
    return this.usersService.updateUserRoles(actingUser.id, id, dto);
  }
}
