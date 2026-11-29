import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

/** Administrator action to activate or suspend an account. */
export class UpdateUserStatusDto {
  @ApiProperty({ enum: ['ACTIVE', 'SUSPENDED'] })
  @IsIn(['ACTIVE', 'SUSPENDED'], { message: 'status must be ACTIVE or SUSPENDED' })
  status!: 'ACTIVE' | 'SUSPENDED';
}
