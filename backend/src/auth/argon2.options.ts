/**
 * OWASP-recommended Argon2id parameters (m=19MiB, t=2, p=1).
 * Shared by the PasswordService and the seed script so that every hash in
 * the system uses identical, deterministic parameters. The algorithm field
 * is omitted deliberately: Argon2id is @node-rs/argon2's default, and the
 * library exports it as an ambient const enum which cannot be referenced
 * under `isolatedModules`.
 */
export const ARGON2_OPTIONS = {
  memorySize: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;
