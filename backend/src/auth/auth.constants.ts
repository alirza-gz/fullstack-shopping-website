/** Role codes seeded into the database. Extensible in later phases. */
export const ROLE_CODES = ['CUSTOMER', 'ADMIN'] as const;
export type RoleCode = (typeof ROLE_CODES)[number];

export const CUSTOMER_ROLE: RoleCode = 'CUSTOMER';
export const ADMIN_ROLE: RoleCode = 'ADMIN';

/** Seed definitions for `prisma/seed.ts`. */
export const ROLE_SEEDS: ReadonlyArray<{ code: RoleCode; name: string; description: string }> = [
  {
    code: 'CUSTOMER',
    name: 'Customer',
    description: 'Default role for registered users — customer-level access.',
  },
  {
    code: 'ADMIN',
    name: 'Administrator',
    description: 'Administrative access to user management and platform administration.',
  },
];

/** Registration/seed password policy (Phase 2 security requirements). */
export const PASSWORD_MIN_LENGTH = 8;

/** The password must contain at least one lowercase, one uppercase and one digit. */
export const PASSWORD_COMPLEXITY_PATTERNS = [/[a-z]/, /[A-Z]/, /\d/] as const;

export const PASSWORD_RULE_MESSAGE =
  'Password must be at least 8 characters long and contain lowercase, uppercase and digit characters';

/** Length of the raw refresh token before base64url encoding (64 chars). */
export const REFRESH_TOKEN_BYTES = 48;

/** Generic message returned for any failed credential check (no user enumeration). */
export const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password';

/**
 * Pre-computed Argon2id hash of an unrelated random value. Used to burn
 * comparable CPU time when the queried user does not exist, so that
 * "unknown email" and "wrong password" responses take a similar time.
 * This is NOT a credential — only its hash form is embedded.
 */
export const TIMING_DUMMY_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$OWtCTUlwc0hkcEpEa0d1Tg$N3cvJvPQYkXjj7Rk0LqBZwR5Yluq4ezvtUoxzO8cLxE';
