// Preload .env before any module evaluates — auth route decorators read
// throttle configuration from environment variables at import time.
import 'dotenv/config';
import cookieParser from 'cookie-parser';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import 'reflect-metadata';
import { AppModule } from './app.module.js';
import { AppLogger } from './common/logging/app.logger.js';
import { createRequestLoggingMiddleware } from './common/middleware/request-logging.middleware.js';
import { API_VERSION, APP_NAME, AppConfigService } from './config/index.js';
import { setupSwagger } from './config/setup-swagger.js';

const ALLOWED_HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] as const;

async function bootstrap(): Promise<void> {
  // Body parsers are registered manually below so their payload size limit
  // comes from configuration (BODY_LIMIT).
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
    logger: false,
  });

  const configService = app.get(AppConfigService);
  const config = configService.config;
  const logger = new AppLogger(config);

  app.useLogger(logger);

  // ── Security baseline ─────────────────────────────────────────────────
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({
    origin: config.corsOrigins.length > 0 ? config.corsOrigins : false,
    credentials: true,
    methods: [...ALLOWED_HTTP_METHODS],
  });
  app.useBodyParser('json', { limit: config.bodyLimit });
  app.useBodyParser('urlencoded', { limit: config.bodyLimit, extended: true });

  // ── Routing & observability ───────────────────────────────────────────
  app.setGlobalPrefix(config.apiPrefix);
  app.use(createRequestLoggingMiddleware({ swaggerBasePath: `/${config.swaggerPath}` }));
  app.enableShutdownHooks();

  if (config.swaggerEnabled) {
    setupSwagger(app, config);
  }

  await app.listen(config.port);

  const appUrl = await app.getUrl();
  logger.log(`${APP_NAME} v${API_VERSION} is running (env: ${config.nodeEnv})`);
  logger.log(`REST API:     ${appUrl}/${config.apiPrefix}`);
  logger.log(`Health check: ${appUrl}/${config.apiPrefix}/health`);
  if (config.swaggerEnabled) {
    logger.log(`API docs:     ${appUrl}/${config.swaggerPath}`);
  }
}

bootstrap().catch((error: unknown) => {
  // Bootstrap failures happen before the app logger is attached — log to
  // stderr so the process exits with a visible, actionable error.
  console.error('Fatal error during application bootstrap:');
  console.error(error instanceof Error ? error.stack : error);
  process.exitCode = 1;
});
