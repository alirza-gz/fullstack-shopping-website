// Idempotent seed: creates the base roles and — when INITIAL_ADMIN_* env
// variables are configured — the initial administrator account.
// Run with: npm run db:seed (wraps `prisma db seed`)
//
// The admin credentials are read from the environment only; there is no
// public endpoint for administrator creation, and passwords are never logged.

import 'dotenv/config';
import { hash as argon2Hash } from '@node-rs/argon2';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { ARGON2_OPTIONS } from '../src/auth/argon2.options.js';
import {
  PASSWORD_COMPLEXITY_PATTERNS,
  PASSWORD_MIN_LENGTH,
  PASSWORD_RULE_MESSAGE,
  ROLE_SEEDS,
} from '../src/auth/auth.constants.js';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

function assertStrongPassword(password: string): void {
  const isStrong =
    password.length >= PASSWORD_MIN_LENGTH &&
    PASSWORD_COMPLEXITY_PATTERNS.every((pattern) => pattern.test(password));
  if (!isStrong) {
    throw new Error(`INITIAL_ADMIN_PASSWORD is too weak: ${PASSWORD_RULE_MESSAGE}`);
  }
}

async function seedRoles(): Promise<void> {
  for (const role of ROLE_SEEDS) {
    await prisma.role.upsert({
      where: { code: role.code },
      update: { name: role.name, description: role.description },
      create: role,
    });
  }
}

async function seedInitialAdmin(): Promise<boolean> {
  const email = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.INITIAL_ADMIN_PASSWORD;
  const firstName = process.env.INITIAL_ADMIN_FIRST_NAME?.trim() || 'Admin';
  const lastName = process.env.INITIAL_ADMIN_LAST_NAME?.trim() || 'User';

  if (!email || !password) return false;

  assertStrongPassword(password);
  const passwordHash = await argon2Hash(password, ARGON2_OPTIONS);

  const admin = await prisma.user.upsert({
    where: { email },
    // An existing admin account is left untouched — re-running the seed
    // never resets passwords or overwrites profiles.
    update: {},
    create: {
      email,
      passwordHash,
      firstName,
      lastName,
      roles: { create: [{ role: { connect: { code: 'ADMIN' } } }] },
    },
    select: { id: true },
  });

  // Ensure the ADMIN role is attached even when the account already existed.
  const adminRole = await prisma.role.findUniqueOrThrow({ where: { code: 'ADMIN' } });
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: admin.id, roleId: adminRole.id } },
    update: {},
    create: { userId: admin.id, roleId: adminRole.id },
  });

  return true;
}

async function main(): Promise<void> {
  await seedRoles();
  const adminSeeded = await seedInitialAdmin();
  console.log(`Seed complete: roles ensured${adminSeeded ? ', initial administrator ensured' : ' (no initial admin configured)'}.`);
}

main()
  .catch((error: unknown) => {
    console.error('Seed failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
