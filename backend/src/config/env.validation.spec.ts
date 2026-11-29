import { validateEnv } from './env.validation.js';

const VALID_DATABASE_URL =
  'postgresql://shopping:shopping_dev_password@localhost:5432/shopping_db?schema=public';

describe('validateEnv', () => {
  it('accepts a minimal valid environment and applies no implicit values', () => {
    const env = validateEnv({ DATABASE_URL: VALID_DATABASE_URL });

    expect(env.DATABASE_URL).toBe(VALID_DATABASE_URL);
    expect(env.NODE_ENV).toBeUndefined();
    expect(env.PORT).toBeUndefined();
  });

  it('accepts a fully populated environment', () => {
    const env = validateEnv({
      NODE_ENV: 'production',
      PORT: '3001',
      DATABASE_URL: VALID_DATABASE_URL,
      CORS_ORIGINS: 'http://localhost:3000, https://shop.example.com',
      API_PREFIX: 'api/v1',
      SWAGGER_ENABLED: 'false',
      SWAGGER_PATH: 'api/docs',
      LOG_LEVEL: 'warn',
      LOG_FORMAT: 'json',
      BODY_LIMIT: '1mb',
      THROTTLE_LIMIT: '50',
      THROTTLE_WINDOW_MS: '30000',
    });

    expect(env.NODE_ENV).toBe('production');
    expect(env.PORT).toBe('3001');
    expect(env.SWAGGER_ENABLED).toBe(false);
    expect(env.LOG_LEVEL).toBe('warn');
    expect(env.LOG_FORMAT).toBe('json');
    expect(env.BODY_LIMIT).toBe('1mb');
    expect(env.THROTTLE_LIMIT).toBe(50);
    expect(env.THROTTLE_WINDOW_MS).toBe(30000);
  });

  it('fails with a clear error when DATABASE_URL is missing', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL is required/);
  });

  it('fails when DATABASE_URL is not a PostgreSQL connection string', () => {
    const attempt = (): unknown =>
      validateEnv({ DATABASE_URL: 'mysql://user:pass@localhost:3306/db' });

    expect(attempt).toThrow(/DATABASE_URL must be a PostgreSQL connection string/);
  });

  it('fails when PORT is not a valid port', () => {
    const attempt = (): unknown =>
      validateEnv({ DATABASE_URL: VALID_DATABASE_URL, PORT: 'not-a-port' });

    expect(attempt).toThrow(/PORT/);
  });

  it('fails when THROTTLE_LIMIT is not an integer', () => {
    const attempt = (): unknown =>
      validateEnv({ DATABASE_URL: VALID_DATABASE_URL, THROTTLE_LIMIT: 'many' });

    expect(attempt).toThrow(/THROTTLE_LIMIT/);
  });

  it('fails when NODE_ENV is unknown', () => {
    const attempt = (): unknown =>
      validateEnv({ DATABASE_URL: VALID_DATABASE_URL, NODE_ENV: 'staging' });

    expect(attempt).toThrow(/NODE_ENV/);
  });
});
