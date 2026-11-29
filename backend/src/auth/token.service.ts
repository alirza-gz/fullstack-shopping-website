import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'node:crypto';
import { REFRESH_TOKEN_BYTES } from './auth.constants.js';
import type { JwtAccessTokenPayload } from './auth.types.js';

/** A freshly generated refresh token together with its stored (hashed) form. */
export interface GeneratedRefreshToken {
  /** Opaque value delivered to the client (cookie) — never stored. */
  readonly token: string;
  /** SHA-256 digest persisted on the session record. */
  readonly hash: string;
}

/**
 * Issues JWT access tokens and cryptographically-random refresh tokens.
 *
 * - Access tokens are signed with JWT_SECRET and contain a minimal payload
 *   (`sub`, email, role codes) plus standard iat/exp claims.
 * - Refresh tokens are 48 random bytes (base64url, 64 chars, ~384 bits of
 *   entropy). Only their SHA-256 hash is ever persisted; SHA-256 is fine for
 *   high-entropy random values (preimage attacks are infeasible).
 */
@Injectable()
export class TokenService {
  constructor(private readonly jwtService: JwtService) {}

  async generateAccessToken(user: { id: string; email: string; roles: string[] }): Promise<string> {
    return this.jwtService.signAsync(
      { email: user.email, roles: user.roles },
      { subject: user.id },
    );
  }

  generateRefreshToken(): GeneratedRefreshToken {
    const token = randomBytes(REFRESH_TOKEN_BYTES).toString('base64url');
    return { token, hash: this.hashRefreshToken(token) };
  }

  hashRefreshToken(token: string): string {
    return createHash('sha256').update(token, 'utf8').digest('hex');
  }

  decodeAccessTokenPayload(token: string): JwtAccessTokenPayload | null {
    try {
      return this.jwtService.decode<JwtAccessTokenPayload>(token) ?? null;
    } catch {
      return null;
    }
  }
}
