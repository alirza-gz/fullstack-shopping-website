import { ApiProperty } from '@nestjs/swagger';
import { ArrayMinSize, IsArray, IsIn } from 'class-validator';
import { ROLE_CODES, type RoleCode } from '../../auth/auth.constants.js';

/**
 * Replaces the full role set of a user. Business rules enforced in the
 * service: roles must exist, and the last active administrator cannot be
 * demoted.
 */
export class UpdateUserRolesDto {
  @ApiProperty({ enum: ROLE_CODES, isArray: true, example: ['CUSTOMER'] })
  @IsArray({ message: 'roles must be an array of role codes' })
  @ArrayMinSize(1, { message: 'at least one role must be assigned' })
  @IsIn(ROLE_CODES, {
    each: true,
    message: `every role must be one of: ${ROLE_CODES.join(', ')}`,
  })
  roles!: RoleCode[];
}
