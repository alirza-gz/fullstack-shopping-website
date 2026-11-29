import { validateEnv } from './env.validation.js';

const VALID_DATABASE_URL =
  'postgresql://shopping:shopping_dev_password@localhost:5432/shopping_db?schema=public';
const VALID_JWT_SECRET = 'unit-test-secret-that-is-long-enough-1234567890';

describe('validateEnv', () => {
  it('accepts a minimal valid environment and applies no implicit values', () => {
    const env = validateEnv({ DATABASE_URL: VALID_DATABASE_URL, JWT_SECRET: VALID_JWT_SECRET });

    expect(env.DATABASE_URL).toBe(VALID_DATABASE_URL);
    expect(env.JWT_SECRET).toBe(VALID_JWT_SECRET);
    expect(env.NODE_ENV).toBeUndefined();
    expect(env.PORT).toBeUndefined();
  });

  it('accepts a fully populated environment', () => {
    const env = validateEnv({
      NODE_ENV: 'production',
      PORT: '3001',
      DATABASE_URL: VALID_DATABASE_URL,
      JWT_SECRET: VALID_JWT_SECRET,
      CORS_ORIGINS: 'http://localhost:3000, https://shop.example.com',
      API_PREFIX: 'api/v1',
      SWAGGER_ENABLED: 'false',
      SWAGGER_PATH: 'api/docs',
      LOG_LEVEL: 'warn',
      LOG_FORMAT: 'json',
      BODY_LIMIT: '1mb',
      THROTTLE_LIMIT: '50',
      THROTTLE_WINDOW_MS: '30000',
      JWT_ACCESS_EXPIRES_IN: '1h',
      REFRESH_TOKEN_TTL_DAYS: '7',
      REFRESH_COOKIE_SAMESITE: 'none',
      REFRESH_COOKIE_SECURE: 'true',
      AUTH_THROTTLE_LOGIN_LIMIT: '10',
      INITIAL_ADMIN_EMAIL: 'admin@example.com',
      INITIAL_ADMIN_PASSWORD: 'Str0ngPass',
    });

    expect(env.NODE_ENV).toBe('production');
    expect(env.SWAGGER_ENABLED).toBe(false);
    expect(env.REFRESH_COOKIE_SAMESITE).toBe('none');
    expect(env.REFRESH_COOKIE_SECURE).toBe(true);
    expect(env.AUTH_THROTTLE_LOGIN_LIMIT).toBe(10);
    expect(env.INITIAL_ADMIN_EMAIL).toBe('admin@example.com');
  });

  it('fails with a clear error when DATABASE_URL is missing', () => {
    expect(() => validateEnv({ JWT_SECRET: VALID_JWT_SECRET })).toThrow(/DATABASE_URL is required/);
  });

  it('fails when DATABASE_URL is not a PostgreSQL connection string', () => {
    const attempt = (): unknown =>
      validateEnv({
        DATABASE_URL: 'mysql://user:pass@localhost:3306/db',
        JWT_SECRET: VALID_JWT_SECRET,
      });

    expect(attempt).toThrow(/DATABASE_URL must be a PostgreSQL connection string/);
  });

  it('fails when PORT is not a valid port', () => {
    const attempt = (): unknown =>
      validateEnv({
        DATABASE_URL: VALID_DATABASE_URL,
        JWT_SECRET: VALID_JWT_SECRET,
        PORT: 'not-a-port',
      });

    expect(attempt).toThrow(/PORT/);
  });

  it('fails when THROTTLE_LIMIT is not an integer', () => {
    const attempt = (): unknown =>
      validateEnv({
        DATABASE_URL: VALID_DATABASE_URL,
        JWT_SECRET: VALID_JWT_SECRET,
        THROTTLE_LIMIT: 'many',
      });

    expect(attempt).toThrow(/THROTTLE_LIMIT/);
  });

  it('fails when NODE_ENV is unknown', () => {
    const attempt = (): unknown =>
      validateEnv({
        DATABASE_URL: VALID_DATABASE_URL,
        JWT_SECRET: VALID_JWT_SECRET,
        NODE_ENV: 'staging',
      });

    expect(attempt).toThrow(/NODE_ENV/);
  });

  it('fails when JWT_SECRET is missing', () => {
    expect(() => validateEnv({ DATABASE_URL: VALID_DATABASE_URL })).toThrow(
      /JWT_SECRET is required/,
    );
  });

  it('fails when JWT_SECRET is too short', () => {
    const attempt = (): unknown =>
      validateEnv({ DATABASE_URL: VALID_DATABASE_URL, JWT_SECRET: 'short' });

    expect(attempt).toThrow(/JWT_SECRET must be at least 32 characters/);
  });

  it('fails when JWT_ACCESS_EXPIRES_IN is not a duration string', () => {
    const attempt = (): unknown =>
      validateEnv({
        DATABASE_URL: VALID_DATABASE_URL,
        JWT_SECRET: VALID_JWT_SECRET,
        JWT_ACCESS_EXPIRES_IN: '15 minutes',
      });

    expect(attempt).toThrow(/JWT_ACCESS_EXPIRES_IN/);
  });

  it('fails when REFRESH_COOKIE_SAMESITE is unknown', () => {
    const attempt = (): unknown =>
      validateEnv({
        DATABASE_URL: VALID_DATABASE_URL,
        JWT_SECRET: VALID_JWT_SECRET,
        REFRESH_COOKIE_SAMESITE: 'sometimes',
      });

    expect(attempt).toThrow(/REFRESH_COOKIE_SAMESITE/);
  });

  it('fails when an initial admin email is provided without a password', () => {
    const attempt = (): unknown =>
      validateEnv({
        DATABASE_URL: VALID_DATABASE_URL,
        JWT_SECRET: VALID_JWT_SECRET,
        INITIAL_ADMIN_EMAIL: 'admin@example.com',
      });

    expect(attempt).toThrow(
      /INITIAL_ADMIN_PASSWORD: required when INITIAL_ADMIN_EMAIL is provided/,
    );
  });
});
