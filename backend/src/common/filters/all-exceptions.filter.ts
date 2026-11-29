import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Prisma } from '../../generated/prisma/client.js';
import { AppConfigService } from '../../config/app-config.service.js';
import type { ApiErrorDetail, ResponseMeta } from '../api/api-response.interface.js';
import { redactUrlQuery } from '../utils/redact.util.js';

interface MappedException {
  readonly status: number;
  readonly error: ApiErrorDetail;
}

interface ThrownResponse {
  readonly message?: unknown;
  readonly details?: unknown;
  /** Optional domain-specific error code overriding the status-based one. */
  readonly code?: unknown;
}

/** Stable error codes per HTTP status for the standard error envelope. */
const STATUS_CODE_MAP: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.GONE]: 'GONE',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'UNPROCESSABLE_ENTITY',
  [HttpStatus.TOO_MANY_REQUESTS]: 'RATE_LIMITED',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'SERVICE_UNAVAILABLE',
};

function codeForStatus(status: number): string {
  return STATUS_CODE_MAP[status] ?? `HTTP_${status}`;
}

/**
 * Maps Prisma client errors to HTTP responses. Raw Prisma messages can
 * leak schema details, so production responses always use generic,
 * code-specific texts.
 */
function mapPrismaError(exception: Prisma.PrismaClientKnownRequestError): MappedException {
  switch (exception.code) {
    case 'P2002':
      return {
        status: HttpStatus.CONFLICT,
        error: {
          code: 'CONFLICT',
          message: 'A resource with the same unique value already exists.',
        },
      };
    case 'P2025':
      return {
        status: HttpStatus.NOT_FOUND,
        error: { code: 'NOT_FOUND', message: 'The requested resource was not found.' },
      };
    case 'P2003':
      return {
        status: HttpStatus.CONFLICT,
        error: {
          code: 'CONFLICT',
          message: 'The operation violates a referential constraint.',
        },
      };
    case 'P2004':
      return {
        status: HttpStatus.SERVICE_UNAVAILABLE,
        error: { code: 'DATABASE_ERROR', message: 'A database constraint failed.' },
      };
    default:
      return {
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        error: { code: 'DATABASE_ERROR', message: 'A database error occurred.' },
      };
  }
}

/**
 * Global exception filter — the single place where every thrown error is
 * converted into the standard error envelope
 * `{ success: false, error: { code, message, details? }, meta }`.
 *
 * Handles:
 * - HTTP exceptions (incl. global ValidationPipe failures → per-field details),
 * - rate-limit exceptions (429),
 * - known Prisma database errors,
 * - unexpected server errors (sanitized in production, full message in dev).
 *
 * 5xx errors are logged with stack traces server-side; clients never
 * receive stack traces or internal details.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(private readonly config: AppConfigService) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const mapped = this.mapException(exception);
    const requestId = typeof request?.id === 'string' ? request.id : 'unknown';
    const meta: ResponseMeta = { requestId, timestamp: new Date().toISOString() };

    if (mapped.status >= 500) {
      this.logger.error(
        `${request.method} ${redactUrlQuery(request.originalUrl ?? '')} -> ${mapped.status} ${mapped.error.code}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    } else {
      this.logger.warn(
        `${request.method} ${redactUrlQuery(request.originalUrl ?? '')} -> ${mapped.status} ${mapped.error.code}: ${mapped.error.message}`,
      );
    }

    response.status(mapped.status).json({
      success: false as const,
      error: mapped.error,
      meta,
    });
  }

  private mapException(exception: unknown): MappedException {
    if (exception instanceof HttpException) {
      return this.mapHttpException(exception);
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      return mapPrismaError(exception);
    }

    if (exception instanceof Prisma.PrismaClientInitializationError) {
      return {
        status: HttpStatus.SERVICE_UNAVAILABLE,
        error: { code: 'DATABASE_UNAVAILABLE', message: 'The database is unavailable.' },
      };
    }

    if (exception instanceof Prisma.PrismaClientValidationError) {
      // Programming/configuration bug — details are logged, never exposed.
      return {
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' },
      };
    }

    if (exception instanceof Error) {
      const message = this.config.isProduction
        ? 'An unexpected error occurred.'
        : exception.message;
      return {
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        error: { code: 'INTERNAL_ERROR', message },
      };
    }

    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' },
    };
  }

  private mapHttpException(exception: HttpException): MappedException {
    const status = exception.getStatus();
    const thrown = exception.getResponse() as string | ThrownResponse;

    // ValidationPipe failures: `message` is an array of per-field messages.
    if (typeof thrown !== 'string' && Array.isArray(thrown.message)) {
      return {
        status,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Validation failed',
          details: thrown.message,
        },
      };
    }

    const message =
      typeof thrown === 'string'
        ? thrown
        : (typeof thrown.message === 'string' && thrown.message) || exception.message;

    const details =
      typeof thrown === 'object' && thrown.details !== undefined ? thrown.details : undefined;

    const isRateLimited = status === Number(HttpStatus.TOO_MANY_REQUESTS);
    // Domain code from the exception body wins; otherwise derive from status.
    const domainCode =
      typeof thrown === 'object' && typeof thrown.code === 'string' ? thrown.code : undefined;
    const code = isRateLimited ? 'RATE_LIMITED' : (domainCode ?? codeForStatus(status));

    return {
      status,
      error: {
        code,
        message: isRateLimited ? 'Too many requests, please try again later.' : message,
        ...(details !== undefined ? { details } : {}),
      },
    };
  }
}
