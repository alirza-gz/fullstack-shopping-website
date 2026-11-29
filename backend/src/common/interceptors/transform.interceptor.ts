import { type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import { map, type Observable } from 'rxjs';
import type { ApiSuccessResponse, ResponseMeta } from '../api/api-response.interface.js';

/**
 * Wraps every successful handler response into the standard envelope:
 * `{ success: true, data, meta: { requestId, timestamp } }`.
 *
 * Error responses are untouched — they are converted into the error
 * envelope by `AllExceptionsFilter`.
 */
export class TransformInterceptor<T> implements NestInterceptor<
  T,
  ApiSuccessResponse<T> | undefined
> {
  intercept(
    context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<ApiSuccessResponse<T> | undefined> {
    const request = context.switchToHttp().getRequest<Request>();

    return next.handle().pipe(map((data) => this.wrapResponse(data, request)));
  }

  private wrapResponse(data: T, request: Request): ApiSuccessResponse<T> | undefined {
    // Leave empty responses (e.g. 204 No Content) untouched.
    if (data === undefined || data === null) return undefined;

    const meta: ResponseMeta = {
      // `request.id` is assigned by the request-logging middleware; fall back
      // for hosts (e.g. tests) that skip that middleware.
      requestId: typeof request?.id === 'string' ? request.id : 'unknown',
      timestamp: new Date().toISOString(),
    };

    return { success: true as const, data, meta };
  }
}
