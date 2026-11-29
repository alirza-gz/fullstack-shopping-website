import { defineConfig } from 'vitest/config';

// End-to-end tests — boot the real AppModule with supertest against the
// HTTP server. PrismaService is overridden with a mock, so no database is
// required; the DATABASE_URL below only satisfies startup validation.
export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['test/*.e2e-spec.ts'],
    env: {
      NODE_ENV: 'test',
      PORT: '3019',
      DATABASE_URL:
        'postgresql://shopping:shopping_dev_password@localhost:5432/shopping_db?schema=public',
      JWT_SECRET: 'e2e-test-secret-that-is-long-enough-1234567890',
      CORS_ORIGINS: 'http://localhost:3000',
      LOG_LEVEL: 'error',
      LOG_FORMAT: 'json',
      SWAGGER_ENABLED: 'false',
      BODY_LIMIT: '100kb',
      THROTTLE_LIMIT: '1000',
      THROTTLE_WINDOW_MS: '60000',
      AUTH_THROTTLE_LOGIN_LIMIT: '1000',
      AUTH_THROTTLE_REGISTER_LIMIT: '1000',
      AUTH_THROTTLE_REFRESH_LIMIT: '1000',
    },
  },
});
