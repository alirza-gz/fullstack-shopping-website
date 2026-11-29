import { defineConfig } from 'vitest/config';

// Unit tests — specs live next to the code they test (src/**/*.spec.ts).
export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/main.ts', 'src/generated/**', 'src/**/*.module.ts', 'src/**/*.spec.ts'],
      reportsDirectory: 'coverage',
    },
  },
});
