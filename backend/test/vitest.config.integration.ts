import { defineConfig } from 'vitest/config';
import { TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD, TEST_DATABASE_URL } from './test-db.js';

// Integration e2e — boots the real AppModule against the ISOLATED test
// database (shopping_db_test). Development data is never touched.
// Run with: npm run test:e2e:integration
export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['test/*.e2e-integration-spec.ts'],
    testTimeout: 30000,
    // Spec files share the isolated test database — run them sequentially.
    fileParallelism: false,
    globalSetup: ['./test/global-setup.ts'],
    env: {
      NODE_ENV: 'test',
      PORT: '3029',
      DATABASE_URL: TEST_DATABASE_URL,
      JWT_SECRET: 'integration-e2e-secret-that-is-long-enough-1234567890',
      CORS_ORIGINS: 'http://localhost:3000',
      LOG_LEVEL: 'error',
      LOG_FORMAT: 'json',
      SWAGGER_ENABLED: 'false',
      BODY_LIMIT: '100kb',
      THROTTLE_LIMIT: '5000',
      THROTTLE_WINDOW_MS: '60000',
      AUTH_THROTTLE_LOGIN_LIMIT: '5000',
      AUTH_THROTTLE_REGISTER_LIMIT: '5000',
      AUTH_THROTTLE_REFRESH_LIMIT: '5000',
      INITIAL_ADMIN_EMAIL: TEST_ADMIN_EMAIL,
      INITIAL_ADMIN_PASSWORD: TEST_ADMIN_PASSWORD,
    },
  },
});
