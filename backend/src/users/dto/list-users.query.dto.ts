import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/api/pagination.query.dto.js';
import { ROLE_CODES, type RoleCode } from '../../auth/auth.constants.js';

/** Fields an administrator may sort users by (allow-list → safe orderBy). */
export const USER_SORT_FIELDS = ['createdAt', 'email', 'firstName', 'lastName', 'phone'] as const;
export type UserSortField = (typeof USER_SORT_FIELDS)[number];

/**
 * Admin list-users query: pagination (inherited) plus search, status/role
 * filters and a validated sort-field allow-list.
 */
export class ListUsersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Case-insensitive partial match on email, firstName, lastName or phone.',
    maxLength: 100,
  })
  @IsOptional()
  @IsString({ message: 'search must be a string' })
  @MaxLength(100, { message: 'search must be at most 100 characters long' })
  search?: string;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'SUSPENDED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'SUSPENDED'], { message: 'status must be ACTIVE or SUSPENDED' })
  status?: 'ACTIVE' | 'SUSPENDED';

  @ApiPropertyOptional({ enum: ROLE_CODES })
  @IsOptional()
  @IsIn(ROLE_CODES, {
    message: `role must be one of: ${ROLE_CODES.join(', ')}`,
  })
  role?: RoleCode;

  @ApiPropertyOptional({ enum: USER_SORT_FIELDS, default: 'createdAt' })
  @IsOptional()
  @IsIn(USER_SORT_FIELDS, {
    message: `sortBy must be one of: ${USER_SORT_FIELDS.join(', ')}`,
  })
  override sortBy?: UserSortField;
}
