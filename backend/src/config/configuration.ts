import { registerAs } from '@nestjs/config';
import { LogFormat, NodeEnv, type LogLevel } from './env.validation.js';

export const APP_NAME = 'Shopping Website API';

/**
 * Config namespace registered via `registerAs`. Note: `registerAs(...).KEY`
 * is the DI provider token (`CONFIGURATION(app)`), not this string —
 * `ConfigService.get` consumers must use this constant.
 */
export const APP_CONFIG_NAMESPACE = 'app';

/** Bumped alongside releases; exposed by the health-check endpoint. */
export const API_VERSION = '0.1.0';

/**
 * Fully-typed application configuration, resolved once at startup from
 * already-validated environment variables (see `env.validation.ts`).
 */
export interface AppConfig {
  readonly nodeEnv: NodeEnv;
  readonly port: number;
  readonly apiPrefix: string;
  readonly corsOrigins: string[];
  readonly swaggerEnabled: boolean;
  readonly swaggerPath: string;
  readonly logLevel: LogLevel;
  readonly logFormat: LogFormat;
  readonly bodyLimit: string;
  readonly throttle: {
    readonly ttlMs: number;
    readonly limit: number;
  };
  readonly databaseUrl: string;
}

function resolveLogLevel(nodeEnv: NodeEnv, raw: string | undefined): LogLevel {
  if (raw) return raw as LogLevel;
  return nodeEnv === NodeEnv.Production ? 'log' : 'debug';
}

function resolveLogFormat(nodeEnv: NodeEnv, raw: string | undefined): LogFormat {
  if (raw) return raw as LogFormat;
  // Machine-parseable logs in production, human-readable during development.
  return nodeEnv === NodeEnv.Production ? LogFormat.Json : LogFormat.Pretty;
}

function parseCorsOrigins(raw: string | undefined): string[] {
  return (raw ?? 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

export const configuration = registerAs(APP_CONFIG_NAMESPACE, (): AppConfig => {
  const nodeEnv = (process.env.NODE_ENV ?? NodeEnv.Development) as NodeEnv;

  return {
    nodeEnv,
    port: Number(process.env.PORT ?? 3001),
    apiPrefix: process.env.API_PREFIX ?? 'api/v1',
    corsOrigins: parseCorsOrigins(process.env.CORS_ORIGINS),
    swaggerEnabled: process.env.SWAGGER_ENABLED !== 'false',
    swaggerPath: process.env.SWAGGER_PATH ?? 'api/docs',
    logLevel: resolveLogLevel(nodeEnv, process.env.LOG_LEVEL),
    logFormat: resolveLogFormat(nodeEnv, process.env.LOG_FORMAT),
    bodyLimit: process.env.BODY_LIMIT ?? '100kb',
    throttle: {
      ttlMs: Number(process.env.THROTTLE_WINDOW_MS ?? 60000),
      limit: Number(process.env.THROTTLE_LIMIT ?? 100),
    },
    // Required by validation — safe to assert here.
    databaseUrl: process.env.DATABASE_URL as string,
  };
});
