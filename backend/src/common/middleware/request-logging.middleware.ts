import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { redactUrlQuery } from '../utils/redact.util.js';

const logger = new Logger('HTTP');

/** Requests per client; spoofed or malformed ids are ignored. */
const EXTERNAL_REQUEST_ID_PATTERN = /^[\w-]{8,128}$/;

export interface RequestLoggingOptions {
  /** Base path of Swagger UI assets — requests under it are not logged to avoid noise. */
  swaggerBasePath?: string;
}

function resolveRequestId(request: Request): string {
  const incoming = request.headers['x-request-id'];
  const candidate = Array.isArray(incoming) ? incoming[0] : incoming;
  return candidate && EXTERNAL_REQUEST_ID_PATTERN.test(candidate) ? candidate : randomUUID();
}

function isNoisePath(url: string, swaggerBasePath?: string): boolean {
  return swaggerBasePath !== undefined && url.startsWith(swaggerBasePath);
}

/**
 * Creates an Express middleware that:
 * - assigns every request a correlation id (`X-Request-Id`), honoring an
 *   inbound value from trusted sources;
 * - logs one line per completed request with method, redacted URL, status
 *   and duration. Bodies and query secrets are never logged.
 */
export function createRequestLoggingMiddleware(
  options: RequestLoggingOptions = {},
): (request: Request, response: Response, next: NextFunction) => void {
  return function requestLoggingMiddleware(request, response, next): void {
    const requestId = resolveRequestId(request);
    request.id = requestId;
    response.setHeader('X-Request-Id', requestId);

    const start = process.hrtime.bigint();
    const { method, originalUrl } = request;

    response.on('finish', () => {
      if (isNoisePath(originalUrl, options.swaggerBasePath)) return;

      const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
      const message = `${method} ${redactUrlQuery(originalUrl)} ${response.statusCode} ${durationMs.toFixed(1)}ms`;

      if (response.statusCode >= 500) logger.error(message);
      else if (response.statusCode >= 400) logger.warn(message);
      else logger.log(message);
    });

    next();
  };
}
