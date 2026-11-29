import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  PASSWORD_COMPLEXITY_PATTERNS,
  PASSWORD_MIN_LENGTH,
  PASSWORD_RULE_MESSAGE,
} from '../auth.constants.js';

const trim = Transform(({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : undefined,
);
const normalizeEmail = Transform(({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : undefined,
);

/** E.164-ish phone: optional leading +, then 7–19 digits/spaces/dashes. */
const PHONE_PATTERN = /^\+?[0-9][0-9\s-]{6,19}$/;

/**
 * Registration payload. The email is normalized to lowercase before any
 * duplicate check, and self-assigned roles are impossible — the CUSTOMER
 * role is assigned server-side only (see AuthService.register).
 */
export class RegisterDto {
  @ApiProperty({ example: 'customer@example.com' })
  @normalizeEmail
  @IsEmail({}, { message: 'email must be a valid email address' })
  @IsNotEmpty({ message: 'email is required' })
  email!: string;

  @ApiProperty({
    example: 'Str0ngPass',
    description: PASSWORD_RULE_MESSAGE,
    minLength: PASSWORD_MIN_LENGTH,
  })
  @IsString({ message: 'password must be a string' })
  @IsNotEmpty({ message: 'password is required' })
  @MinLength(PASSWORD_MIN_LENGTH, { message: PASSWORD_RULE_MESSAGE })
  @Matches(PASSWORD_COMPLEXITY_PATTERNS[0], { message: PASSWORD_RULE_MESSAGE })
  @Matches(PASSWORD_COMPLEXITY_PATTERNS[1], { message: PASSWORD_RULE_MESSAGE })
  @Matches(PASSWORD_COMPLEXITY_PATTERNS[2], { message: PASSWORD_RULE_MESSAGE })
  password!: string;

  @ApiProperty({ example: 'Jane', minLength: 2, maxLength: 64 })
  @trim
  @IsString({ message: 'firstName must be a string' })
  @IsNotEmpty({ message: 'firstName is required' })
  @MinLength(2, { message: 'firstName must be at least 2 characters long' })
  @MaxLength(64, { message: 'firstName must be at most 64 characters long' })
  firstName!: string;

  @ApiProperty({ example: 'Doe', minLength: 2, maxLength: 64 })
  @trim
  @IsString({ message: 'lastName must be a string' })
  @IsNotEmpty({ message: 'lastName is required' })
  @MinLength(2, { message: 'lastName must be at least 2 characters long' })
  @MaxLength(64, { message: 'lastName must be at most 64 characters long' })
  lastName!: string;

  @ApiProperty({ example: '+989121234567', required: false })
  @trim
  @IsOptional()
  @IsString({ message: 'phone must be a string' })
  @Matches(PHONE_PATTERN, { message: 'phone must be a valid phone number (7-20 digits)' })
  phone?: string;
}
