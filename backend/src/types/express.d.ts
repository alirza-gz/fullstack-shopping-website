// Augments Express requests with the correlation id assigned by
// `createRequestLoggingMiddleware`, so interceptors and filters can include
// it in responses and logs without extra plumbing.
import type {} from 'express-serve-static-core';

declare module 'express-serve-static-core' {
  interface Request {
    id: string;
  }
}
