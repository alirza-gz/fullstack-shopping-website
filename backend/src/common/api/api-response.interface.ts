/**
 * Metadata attached to every API response for correlation and debugging.
 */
export interface ResponseMeta {
  /** Correlation id for tracing a single request across logs and responses. */
  readonly requestId: string;
  /** ISO-8601 timestamp of when the response was produced. */
  readonly timestamp: string;
}

/**
 * Success envelope — every successful handler response is wrapped by
 * `TransformInterceptor` into this shape.
 */
export interface ApiSuccessResponse<T> {
  readonly success: true;
  readonly data: T;
  readonly meta: ResponseMeta;
}

/** Machine-readable error details carried by every failed response. */
export interface ApiErrorDetail {
  /** Stable, uppercase error code, e.g. `VALIDATION_ERROR`, `NOT_FOUND`. */
  readonly code: string;
  /** Human-readable, production-safe error message. */
  readonly message: string;
  /** Optional structured details (e.g. per-field validation messages). */
  readonly details?: unknown;
}

/**
 * Error envelope — produced by `AllExceptionsFilter` for any thrown error.
 * Never exposes stack traces or internal details in production.
 */
export interface ApiErrorResponse {
  readonly success: false;
  readonly error: ApiErrorDetail;
  readonly meta: ResponseMeta;
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;
