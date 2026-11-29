import { ApiProperty } from '@nestjs/swagger';

/**
 * OpenAPI model describing the `meta` block attached to every response.
 */
export class ResponseMetaDto {
  @ApiProperty({ example: 'a4f1c9e2-7b3d-4a55-9f2e-8d6c5b4a3210' })
  requestId!: string;

  @ApiProperty({ example: '2026-01-01T12:00:00.000Z' })
  timestamp!: string;
}

/**
 * OpenAPI model describing the `error` block of the standard error envelope.
 */
export class ApiErrorDetailDto {
  @ApiProperty({
    description: 'Stable machine-readable error code.',
    example: 'VALIDATION_ERROR',
  })
  code!: string;

  @ApiProperty({
    description: 'Human-readable, production-safe error message.',
    example: 'Validation failed',
  })
  message!: string;

  @ApiProperty({
    description: 'Optional structured details (e.g. per-field validation messages).',
    required: false,
    oneOf: [{ type: 'object' }, { type: 'array', items: { type: 'string' } }],
  })
  details?: unknown;
}

/**
 * OpenAPI model of the global error response envelope. Registered as an
 * extra model so every endpoint can reference it via `@ApiResponse`.
 */
export class ApiErrorResponseDto {
  @ApiProperty({ example: false })
  success!: boolean;

  @ApiProperty({ type: ApiErrorDetailDto })
  error!: ApiErrorDetailDto;

  @ApiProperty({ type: ResponseMetaDto })
  meta!: ResponseMetaDto;
}
