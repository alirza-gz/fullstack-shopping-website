import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsPort,
  IsString,
  Matches,
  Min,
  validateSync,
  type ValidationError,
} from 'class-validator';
import { plainToInstance } from 'class-transformer';

/** Deployment environment of the application. */
export enum NodeEnv {
  Development = 'development',
  Test = 'test',
  Production = 'production',
}

/** Output format of application logs. */
export enum LogFormat {
  Json = 'json',
  Pretty = 'pretty',
}

/** Available log levels, ordered from most to least severe. */
export const LOG_LEVELS = ['error', 'warn', 'log', 'debug', 'verbose'] as const;

export type LogLevel = (typeof LOG_LEVELS)[number];

const ENV_VAR_HINT = 'See backend/.env.example for the full list of supported variables.';

/** Boolean environment values arrive as strings ("true"/"false"/"1"/"0"). */
const toBoolean = Transform(({ value }) => {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  return ['true', '1'].includes(String(value).toLowerCase());
});

/** Numeric environment values arrive as strings. */
const toInt = Transform(({ value }) => {
  if (value === undefined || value === null || value === '') return undefined;
  return Number(value);
});

/**
 * Declares every environment variable the application understands.
 * Validated at startup by `@nestjs/config` — the application fails fast
 * with a clear, actionable error when a variable is missing or invalid.
 */
export class EnvironmentVariables {
  @IsOptional()
  @IsEnum(NodeEnv, { message: `NODE_ENV must be one of: ${Object.values(NodeEnv).join(', ')}` })
  NODE_ENV?: string;

  @IsOptional()
  @IsPort({ message: 'PORT must be a valid port number (0-65535)' })
  PORT?: string;

  @IsString({ message: 'DATABASE_URL must be a string' })
  @IsNotEmpty({ message: 'DATABASE_URL is required' })
  @Matches(/^postgres(ql)?:\/\//, {
    message: 'DATABASE_URL must be a PostgreSQL connection string (postgres:// or postgresql://)',
  })
  DATABASE_URL!: string;

  @IsOptional()
  @IsString({ message: 'CORS_ORIGINS must be a comma-separated string of origins' })
  CORS_ORIGINS?: string;

  @IsOptional()
  @IsString({ message: 'API_PREFIX must be a string' })
  @IsNotEmpty({ message: 'API_PREFIX must not be empty when provided' })
  API_PREFIX?: string;

  @IsOptional()
  @IsString({ message: 'SWAGGER_PATH must be a string' })
  @IsNotEmpty({ message: 'SWAGGER_PATH must not be empty when provided' })
  SWAGGER_PATH?: string;

  @IsOptional()
  @toBoolean
  @IsBoolean({ message: 'SWAGGER_ENABLED must be a boolean ("true" or "false")' })
  SWAGGER_ENABLED?: boolean;

  @IsOptional()
  @IsIn(LOG_LEVELS, {
    message: `LOG_LEVEL must be one of: ${LOG_LEVELS.join(', ')}`,
  })
  LOG_LEVEL?: string;

  @IsOptional()
  @IsIn([LogFormat.Json, LogFormat.Pretty], {
    message: `LOG_FORMAT must be one of: ${LogFormat.Json}, ${LogFormat.Pretty}`,
  })
  LOG_FORMAT?: string;

  @IsOptional()
  @Matches(/^\d+(b|kb|mb|gb)$/i, {
    message: 'BODY_LIMIT must be a body-parser size string (e.g. 100kb, 1mb)',
  })
  BODY_LIMIT?: string;

  @IsOptional()
  @toInt
  @IsInt({ message: 'THROTTLE_LIMIT must be an integer' })
  @Min(1, { message: 'THROTTLE_LIMIT must be at least 1' })
  THROTTLE_LIMIT?: number;

  @IsOptional()
  @toInt
  @IsInt({ message: 'THROTTLE_WINDOW_MS must be an integer' })
  @Min(1, { message: 'THROTTLE_WINDOW_MS must be at least 1' })
  THROTTLE_WINDOW_MS?: number;
}

function formatValidationErrors(errors: ValidationError[]): string[] {
  const messages: string[] = [];
  for (const error of errors) {
    if (error.constraints) {
      messages.push(...Object.values(error.constraints).map((c) => `${error.property}: ${c}`));
    }
    if (error.children && error.children.length > 0) {
      messages.push(...formatValidationErrors(error.children));
    }
  }
  return messages;
}

/**
 * Validates raw environment variables at application startup.
 * Thrown errors list every invalid/missing variable so configuration
 * problems are obvious without digging through logs.
 */
export function validateEnv(config: Record<string, unknown>): EnvironmentVariables {
  const validated = plainToInstance(EnvironmentVariables, config);
  const errors = validateSync(validated, { skipMissingProperties: false });

  if (errors.length > 0) {
    const details = formatValidationErrors(errors);
    throw new Error(
      `Environment validation failed:\n${details.map((d) => `  - ${d}`).join('\n')}\n${ENV_VAR_HINT}`,
    );
  }

  return validated;
}
