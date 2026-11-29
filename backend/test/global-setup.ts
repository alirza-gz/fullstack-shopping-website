// Vitest globalSetup for the integration e2e suite:
// 1. creates the isolated test database if it does not exist,
// 2. applies migrations (`prisma migrate deploy`),
// 3. seeds base roles + an initial administrator (`prisma db seed`).
// Only ever touches shopping_db_test — never the development database.

import { execSync } from 'node:child_process';
import { Client } from 'pg';
import {
  TEST_ADMIN_EMAIL,
  TEST_ADMIN_PASSWORD,
  TEST_DB_NAME,
  TEST_DATABASE_URL,
} from './test-db.js';

function parseConnectionString(url: string): {
  host: string;
  port: number;
  user: string;
  password: string;
} {
  const parsed = new URL(url);
  return {
    host: parsed.hostname,
    port: Number(parsed.port),
    user: parsed.username,
    password: decodeURIComponent(parsed.password),
  };
}

async function ensureDatabase(): Promise<void> {
  const { host, port, user, password } = parseConnectionString(TEST_DATABASE_URL);
  const client = new Client({ host, port, user, password, database: 'postgres' });
  await client.connect();

  const existing = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [
    TEST_DB_NAME,
  ]);
  if (existing.rowCount === 0) {
    // Identifiers cannot be parameterized; the name comes from a test constant.
    await client.query(`CREATE DATABASE "${TEST_DB_NAME}"`);
    console.log(`Created test database "${TEST_DB_NAME}".`);
  }
  await client.end();
}

function run(command: string): void {
  execSync(command, {
    stdio: 'inherit',
    env: {
      ...process.env,
      DATABASE_URL: TEST_DATABASE_URL,
      INITIAL_ADMIN_EMAIL: TEST_ADMIN_EMAIL,
      INITIAL_ADMIN_PASSWORD: TEST_ADMIN_PASSWORD,
    },
  });
}

export default async function setup(): Promise<void> {
  await ensureDatabase();
  run('npx prisma migrate deploy');
  run('npx prisma db seed');
}
