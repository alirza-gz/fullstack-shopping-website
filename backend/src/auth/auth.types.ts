import type { UserStatus } from '../generated/prisma/client.js';

/**
 * Hydrated authentication context attached to `request.user` by
 * `JwtStrategy.validate()`. Values are read fresh from the database on every
 * authenticated request (not from the JWT), so role changes and suspensions
 * take effect immediately.
 */
export interface AuthenticatedUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  status: UserStatus;
  roles: string[];
}

/** Minimal JWT access-token payload (`sub` = user id). */
export interface JwtAccessTokenPayload {
  sub: string;
  email: string;
  roles: string[];
  iat?: number;
  exp?: number;
}

/** Client metadata captured when a session is created or refreshed. */
export interface RequestSessionMeta {
  ipAddress: string | null;
  userAgent: string | null;
}
