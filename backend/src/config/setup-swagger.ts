import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ApiErrorResponseDto } from '../common/api/api-error.dto.js';
import { API_VERSION, APP_NAME, type AppConfig } from './configuration.js';

const DESCRIPTION = `${APP_NAME} — REST API for the shopping-website platform.

## Response conventions

Every response uses a consistent envelope:

- **Success (2xx)**: \`{ "success": true, "data": <payload>, "meta": { "requestId", "timestamp" } }\`
- **Error (4xx/5xx)**: \`{ "success": false, "error": { "code", "message", "details?" }, "meta": { "requestId", "timestamp" } }\`

Error responses are modeled by the \`ApiErrorResponseDto\` schema below. \`error.code\`
is a stable machine-readable identifier (e.g. \`VALIDATION_ERROR\`, \`NOT_FOUND\`,
\`RATE_LIMITED\`, \`DATABASE_ERROR\`).

## Pagination

Paginated list endpoints accept \`page\`, \`limit\` (1–100), \`sortBy\` and
\`sortOrder\` query parameters and return
\`data: { "items": [...], "pagination": { page, limit, totalItems, totalPages, hasNextPage, hasPreviousPage } }\`.

## Authentication

JWT bearer authentication is planned for a later phase; the bearer scheme is
pre-registered here so endpoints can be marked as secured as they land.`;

/**
 * Registers Swagger / OpenAPI documentation at `config.swaggerPath`
 * (default `/api/docs`). Callers gate this on `config.swaggerEnabled`.
 */
export function setupSwagger(app: INestApplication, config: AppConfig): void {
  const openApiOptions = new DocumentBuilder()
    .setTitle(APP_NAME)
    .setDescription(DESCRIPTION)
    .setVersion(API_VERSION)
    .addBearerAuth({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
      description: 'JWT authentication (to be introduced in a later phase).',
    })
    .addTag('Health', 'Service health and readiness.')
    .build();

  const document = SwaggerModule.createDocument(app, openApiOptions, {
    extraModels: [ApiErrorResponseDto],
  });

  SwaggerModule.setup(config.swaggerPath, app, document, {
    customSiteTitle: `${APP_NAME} — OpenAPI Documentation`,
    swaggerOptions: {
      persistAuthorization: true,
      displayRequestDuration: true,
      tagsSorter: 'alpha',
      operationsSorter: 'alpha',
    },
  });
}
