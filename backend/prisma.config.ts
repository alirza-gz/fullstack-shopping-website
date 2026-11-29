import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';

// Prisma 7 configuration. The CLI no longer auto-loads .env files and no
// longer reads the datasource url from schema.prisma, so both are handled
// here. This file is used by all Prisma CLI commands (validate, migrate,
// studio, ...). The application runtime connects through a driver adapter
// configured in src/prisma/prisma.service.ts.
//
// The datasource url is set only when DATABASE_URL is available: schema-only
// commands such as `prisma generate` (run automatically on `npm install`)
// do not need a database, while migration/introspection commands require it
// and fail fast with Prisma's own error message when it is missing.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  ...(process.env.DATABASE_URL
    ? { datasource: { url: env('DATABASE_URL') } }
    : {}),
});
