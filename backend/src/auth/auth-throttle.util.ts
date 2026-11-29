import type { ThrottlerOptions } from '@nestjs/throttler';

export type AuthRouteKind = 'login' | 'register' | 'refresh';

function limitFor(kind: AuthRouteKind): number {
  switch (kind) {
    case 'login':
      return Number(process.env.AUTH_THROTTLE_LOGIN_LIMIT ?? 5);
    case 'register':
      return Number(process.env.AUTH_THROTTLE_REGISTER_LIMIT ?? 3);
    case 'refresh':
      return Number(process.env.AUTH_THROTTLE_REFRESH_LIMIT ?? 30);
  }
}

/**
 * Stricter per-endpoint rate limits for auth routes, expressed through the
 * global ThrottlerGuard via the `@Throttle()` decorator. Read from env with
 * the same defaults as the typed config; env values are guaranteed to be
 * loaded before decorators evaluate (see `main.ts` dotenv preload).
 */
export function authThrottle(kind: AuthRouteKind): { default: ThrottlerOptions } {
  return {
    default: {
      ttl: Number(process.env.AUTH_THROTTLE_WINDOW_MS ?? 60000),
      limit: limitFor(kind),
    },
  };
}
