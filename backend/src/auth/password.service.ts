import { Injectable } from '@nestjs/common';
import { hash as argon2Hash, verify as argon2Verify } from '@node-rs/argon2';
import { ARGON2_OPTIONS } from './argon2.options.js';

/**
 * Password hashing service. Plain-text passwords never leave this service,
 * and hashes are always Argon2id (parameters in `argon2.options.ts`).
 */
@Injectable()
export class PasswordService {
  async hash(plainPassword: string): Promise<string> {
    return argon2Hash(plainPassword, ARGON2_OPTIONS);
  }

  /**
   * Verifies a plain password against a stored hash. Corrupt or malformed
   * hashes resolve to `false` instead of throwing.
   */
  async verify(hash: string, plainPassword: string): Promise<boolean> {
    try {
      return await argon2Verify(hash, plainPassword, ARGON2_OPTIONS);
    } catch {
      return false;
    }
  }
}
