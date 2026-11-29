import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

const trim = Transform(({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : undefined,
);
const normalizePhone = Transform(({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return undefined;
  // Strip visual separators so uniqueness is judged on digits alone.
  return value.replace(/[\s-]/g, '');
});

/** Phone: optional leading +, then 7-19 digits. */
const PHONE_PATTERN = /^\+?[0-9]{7,19}$/;

/**
 * Self-service profile update. Users can never change their own roles or
 * account status through this endpoint.
 */
export class UpdateProfileDto {
  @ApiPropertyOptional({ example: 'Jane', minLength: 2, maxLength: 64 })
  @trim
  @IsOptional()
  @IsString({ message: 'firstName must be a string' })
  @MinLength(2, { message: 'firstName must be at least 2 characters long' })
  @MaxLength(64, { message: 'firstName must be at most 64 characters long' })
  firstName?: string;

  @ApiPropertyOptional({ example: 'Doe', minLength: 2, maxLength: 64 })
  @trim
  @IsOptional()
  @IsString({ message: 'lastName must be a string' })
  @MinLength(2, { message: 'lastName must be at least 2 characters long' })
  @MaxLength(64, { message: 'lastName must be at most 64 characters long' })
  lastName?: string;

  @ApiPropertyOptional({ example: '+989121234567' })
  @normalizePhone
  @IsOptional()
  @IsString({ message: 'phone must be a string' })
  @Matches(PHONE_PATTERN, { message: 'phone must be a valid phone number (7-20 digits)' })
  phone?: string;
}
