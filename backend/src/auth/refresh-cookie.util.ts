import type { Request, Response } from 'express';
import type { AppConfig } from '../config/configuration.js';

/**
 * HttpOnly cookie options for the refresh token. The cookie is scoped to the
 * auth endpoints by default, expires with the session TTL and is Secure in
 * production (or when explicitly configured).
 */
function refreshCookieOptions(config: AppConfig) {
  const cookie = config.refresh.cookie;
  return {
    httpOnly: true,
    secure: cookie.secure,
    sameSite: cookie.sameSite,
    domain: cookie.domain,
    path: cookie.path,
    maxAge: config.refresh.ttlDays * 24 * 60 * 60 * 1000,
  } as const;
}

/** Issues the refresh-token cookie on login / refresh. */
export function setRefreshTokenCookie(response: Response, token: string, config: AppConfig): void {
  response.cookie(config.refresh.cookie.name, token, refreshCookieOptions(config));
}

/** Clears the refresh-token cookie on logout / logout-all. */
export function clearRefreshTokenCookie(response: Response, config: AppConfig): void {
  response.clearCookie(config.refresh.cookie.name, refreshCookieOptions(config));
}

/** Reads the raw refresh token from the request cookie jar (may be undefined). */
export function readRefreshTokenCookie(request: Request, config: AppConfig): string | undefined {
  const cookies = request.cookies as Record<string, string> | undefined;
  return cookies?.[config.refresh.cookie.name];
}
