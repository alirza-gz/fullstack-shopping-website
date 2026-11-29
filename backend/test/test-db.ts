/**
 * Shared configuration for the integration e2e suite. The suite runs against
 * a dedicated PostgreSQL database (shopping_db_test) so the development
 * database is never touched; cleanup (TRUNCATE) only ever targets this DB.
 */

export const TEST_DB_HOST = 'localhost';
export const TEST_DB_PORT = Number(process.env.TEST_DB_PORT ?? 5433);
export const TEST_DB_NAME = 'shopping_db_test';

export const TEST_DATABASE_URL = `postgresql://shopping:shopping_dev_password@${TEST_DB_HOST}:${TEST_DB_PORT}/${TEST_DB_NAME}?schema=public`;

/** Initial administrator seeded by globalSetup for the integration suite. */
export const TEST_ADMIN_EMAIL = 'admin@e2e.test';
export const TEST_ADMIN_PASSWORD = 'AdminE2E!234';
