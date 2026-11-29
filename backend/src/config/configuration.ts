import { registerAs } from '@nestjs/config';
import { CookieSameSite, LogFormat, NodeEnv, type LogLevel } from './env.validation.js';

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
  readonly jwt: {
    readonly secret: string;
    readonly accessExpiresIn: string;
  };
  readonly refresh: {
    readonly ttlDays: number;
    readonly cookie: {
      readonly name: string;
      readonly sameSite: CookieSameSite;
      readonly secure: boolean;
      readonly domain?: string;
      readonly path: string;
    };
  };
  readonly authThrottle: {
    readonly windowMs: number;
    readonly loginLimit: number;
    readonly registerLimit: number;
    readonly refreshLimit: number;
  };
  /** Present only when INITIAL_ADMIN_* variables are fully configured. */
  readonly initialAdmin: {
    readonly email: string;
    readonly password: string;
    readonly firstName: string;
    readonly lastName: string;
  } | null;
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
    jwt: {
      // Required by validation — safe to assert here.
      secret: process.env.JWT_SECRET as string,
      accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? '15m',
    },
    refresh: {
      ttlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? 30),
      cookie: {
        name: process.env.REFRESH_COOKIE_NAME ?? 'refresh_token',
        sameSite:
          (process.env.REFRESH_COOKIE_SAMESITE as CookieSameSite | undefined) ?? CookieSameSite.Lax,
        // Secure by default in production; explicit override via env.
        secure:
          process.env.REFRESH_COOKIE_SECURE !== undefined
            ? process.env.REFRESH_COOKIE_SECURE === 'true'
            : nodeEnv === NodeEnv.Production,
        domain: process.env.REFRESH_COOKIE_DOMAIN || undefined,
        path: process.env.REFRESH_COOKIE_PATH ?? '/api/v1/auth',
      },
    },
    authThrottle: {
      windowMs: Number(process.env.AUTH_THROTTLE_WINDOW_MS ?? 60000),
      loginLimit: Number(process.env.AUTH_THROTTLE_LOGIN_LIMIT ?? 5),
      registerLimit: Number(process.env.AUTH_THROTTLE_REGISTER_LIMIT ?? 3),
      refreshLimit: Number(process.env.AUTH_THROTTLE_REFRESH_LIMIT ?? 30),
    },
    initialAdmin:
      process.env.INITIAL_ADMIN_EMAIL && process.env.INITIAL_ADMIN_PASSWORD
        ? {
            email: process.env.INITIAL_ADMIN_EMAIL.toLowerCase(),
            password: process.env.INITIAL_ADMIN_PASSWORD,
            firstName: process.env.INITIAL_ADMIN_FIRST_NAME ?? 'Admin',
            lastName: process.env.INITIAL_ADMIN_LAST_NAME ?? 'User',
          }
        : null,
  };
});
