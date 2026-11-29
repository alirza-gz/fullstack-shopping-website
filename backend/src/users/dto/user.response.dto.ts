import { ApiProperty } from '@nestjs/swagger';
import { ROLE_CODES, type RoleCode } from '../../auth/auth.constants.js';

/** Sanitized view of a user role (code only — ids are internal). */
export class UserRoleDto {
  @ApiProperty({ enum: ROLE_CODES, example: 'CUSTOMER' })
  code!: RoleCode;
}

/**
 * Sanitized user object returned by every API response. `passwordHash` and
 * other internal fields are never included — data is fetched with a strict
 * Prisma `select` (see `user-profile.util.ts`).
 */
export class UserResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'customer@example.com' })
  email!: string;

  @ApiProperty({ example: 'Jane' })
  firstName!: string;

  @ApiProperty({ example: 'Doe' })
  lastName!: string;

  @ApiProperty({ example: '+989121234567', nullable: true, type: String, required: false })
  phone?: string | null;

  @ApiProperty({ enum: ['ACTIVE', 'SUSPENDED'], example: 'ACTIVE' })
  status!: 'ACTIVE' | 'SUSPENDED';

  @ApiProperty({ description: 'ISO-8601 timestamp', example: '2026-01-01T12:00:00.000Z' })
  createdAt!: string;

  @ApiProperty({ description: 'ISO-8601 timestamp', example: '2026-01-01T12:00:00.000Z' })
  updatedAt!: string;

  @ApiProperty({ type: [UserRoleDto] })
  roles!: UserRoleDto[];
}
