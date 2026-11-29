import { HttpStatus, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { expect } from 'vitest';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { Response } from 'supertest';
import { PasswordService } from '../src/auth/password.service.js';
import { AppModule } from '../src/app.module.js';
import { AppConfigService } from '../src/config/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD } from './test-db.js';

const COOKIE_NAME = 'refresh_token';
const INVALID_CREDENTIALS = 'Invalid email or password';

let app: INestApplication;
let prisma: PrismaService;
let emailCounter = 0;

function uniqueEmail(prefix = 'user'): string {
  emailCounter += 1;
  return `${prefix}-${Date.now()}-${emailCounter}@e2e.test`;
}

function extractRefreshCookie(response: Response): string {
  const setCookie = response.headers['set-cookie'];
  expect(setCookie, 'expected a Set-Cookie header').toBeTruthy();
  const cookie = (Array.isArray(setCookie) ? setCookie : [setCookie]).find((value) =>
    value.startsWith(`${COOKIE_NAME}=`),
  );
  expect(cookie, 'expected the refresh_token cookie to be set').toBeTruthy();
  return cookie as string;
}

function refreshCookieValue(cookie: string): string {
  return cookie.slice(`${COOKIE_NAME}=`.length, cookie.indexOf(';'));
}

async function registerUser(overrides: Record<string, unknown> = {}): Promise<Response> {
  return request(app.getHttpServer())
    .post('/api/v1/auth/register')
    .send({
      email: uniqueEmail(),
      password: 'Str0ngPass',
      firstName: 'Jane',
      lastName: 'Doe',
      ...overrides,
    });
}

async function login(email: string, password = 'Str0ngPass'): Promise<Response> {
  return request(app.getHttpServer()).post('/api/v1/auth/login').send({ email, password });
}

/** Creates an administrator directly in the (isolated) test database. */
async function createAdminInDb(email: string): Promise<{ id: string }> {
  const passwordHash = await new PasswordService().hash(TEST_ADMIN_PASSWORD);
  return prisma.user.create({
    data: {
      email,
      passwordHash,
      firstName: 'Site',
      lastName: 'Admin',
      roles: { create: [{ role: { connect: { code: 'ADMIN' } } }] },
    },
    select: { id: true },
  });
}

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  const appConfig = moduleRef.get(AppConfigService, { strict: false });
  app.setGlobalPrefix(appConfig.config.apiPrefix);
  // Normally registered by main.ts — mirror the production middleware here.
  app.use(cookieParser());
  await app.init();
  prisma = app.get(PrismaService, { strict: false });
});

afterEach(async () => {
  // Cleanup targets ONLY the isolated test database. The seeded initial
  // administrator is preserved — the catalog spec logs in with it. Row-level
  // DELETE cascades into sessions and role assignments.
  await prisma.$executeRaw`DELETE FROM "User" WHERE email <> ${TEST_ADMIN_EMAIL}`;
});

afterAll(async () => {
  await app.close();
});

describe('Auth API (integration e2e)', () => {
  // 1 ── successful customer registration
  it('registers a customer and returns a sanitized profile', async () => {
    const response = await registerUser({ email: uniqueEmail('customer') });

    expect(response.status).toBe(HttpStatus.CREATED);
    expect(response.body.success).toBe(true);
    expect(response.body.data.email).toMatch(/^customer-/);
    expect(response.body.data.status).toBe('ACTIVE');
    expect(response.body.data.roles).toEqual([{ code: 'CUSTOMER' }]);
  });

  // 2 ── duplicate email registration
  it('rejects duplicate email registration with a conflict', async () => {
    const email = uniqueEmail('dup');
    await registerUser({ email });
    const second = await registerUser({ email });

    expect(second.status).toBe(HttpStatus.CONFLICT);
    expect(second.body.error.code).toBe('CONFLICT');
  });

  // 3 ── invalid registration data
  it('rejects invalid registration data with field details', async () => {
    const response = await registerUser({
      email: 'not-an-email',
      password: 'weak',
      firstName: 'J',
      lastName: 'D',
    });

    expect(response.status).toBe(HttpStatus.BAD_REQUEST);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(response.body.error.details)).toBe(true);
    expect(response.body.error.details.length).toBeGreaterThanOrEqual(3);
  });

  // 4 ── successful login
  it('logs in and delivers an access token plus an HttpOnly refresh cookie', async () => {
    const email = uniqueEmail('login');
    await registerUser({ email });
    const response = await login(email);

    expect(response.status).toBe(HttpStatus.OK);
    expect(typeof response.body.data.accessToken).toBe('string');
    expect(response.body.data.user.email).toBe(email);
    expect(response.body.data.user.roles).toEqual([{ code: 'CUSTOMER' }]);

    const cookie = extractRefreshCookie(response);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Path=/api/v1/auth');
    expect(cookie).toContain('SameSite=Lax');
    expect(refreshCookieValue(cookie)).toMatch(/^[A-Za-z0-9_-]{64}$/);
  });

  // 5 ── invalid login credentials
  it('returns the same generic error for unknown emails and wrong passwords', async () => {
    const email = uniqueEmail('creds');
    await registerUser({ email });

    const unknownEmail = await login('ghost@e2e.test');
    const wrongPassword = await login(email, 'WrongPass1');

    expect(unknownEmail.status).toBe(HttpStatus.UNAUTHORIZED);
    expect(wrongPassword.status).toBe(HttpStatus.UNAUTHORIZED);
    expect(unknownEmail.body.error.message).toBe(INVALID_CREDENTIALS);
    expect(wrongPassword.body.error.message).toBe(INVALID_CREDENTIALS);
    expect(unknownEmail.body.error.code).toBe('UNAUTHORIZED');
  });

  // 6 ── suspended user login rejection
  it('rejects login for suspended accounts', async () => {
    const email = uniqueEmail('suspended');
    const registration = await registerUser({ email });
    await prisma.user.update({
      where: { id: registration.body.data.id },
      data: { status: 'SUSPENDED' },
    });

    const response = await login(email);

    expect(response.status).toBe(HttpStatus.FORBIDDEN);
    expect(response.body.error.message).toMatch(/suspended/i);
  });

  // 7 ── protected endpoint without a token
  it('requires authentication for protected endpoints', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/users/me');

    expect(response.status).toBe(HttpStatus.UNAUTHORIZED);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
  });

  // 8 ── protected endpoint with a valid token
  it('returns the profile for a valid access token', async () => {
    const email = uniqueEmail('me');
    await registerUser({ email });
    const loginResponse = await login(email);

    const response = await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${loginResponse.body.data.accessToken}`);

    expect(response.status).toBe(HttpStatus.OK);
    expect(response.body.data.email).toBe(email);
    expect(response.body.data).not.toHaveProperty('passwordHash');
  });

  // 9 ── refreshing an access token
  it('rotates the refresh token and issues a new access token', async () => {
    const email = uniqueEmail('refresh');
    await registerUser({ email });
    const loginResponse = await login(email);
    const originalCookie = extractRefreshCookie(loginResponse);

    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', originalCookie);

    expect(response.status).toBe(HttpStatus.OK);
    expect(typeof response.body.data.accessToken).toBe('string');
    const rotatedCookie = extractRefreshCookie(response);
    expect(refreshCookieValue(rotatedCookie)).not.toBe(refreshCookieValue(originalCookie));
  });

  // 10 ── reusing an old refresh token
  it('rejects reuse of an already-rotated refresh token', async () => {
    const email = uniqueEmail('reuse');
    await registerUser({ email });
    const loginResponse = await login(email);
    const originalCookie = extractRefreshCookie(loginResponse);

    const firstRefresh = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', originalCookie);
    expect(firstRefresh.status).toBe(HttpStatus.OK);

    const reuse = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', originalCookie);

    expect(reuse.status).toBe(HttpStatus.UNAUTHORIZED);
    expect(reuse.body.error.code).toBe('UNAUTHORIZED');
  });

  // 11 ── logging out and revoking a session
  it('revokes the session on logout and clears the cookie', async () => {
    const email = uniqueEmail('logout');
    await registerUser({ email });
    const loginResponse = await login(email);
    const cookie = extractRefreshCookie(loginResponse);

    const logout = await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Cookie', cookie);

    expect(logout.status).toBe(HttpStatus.OK);
    const clearedCookie = extractRefreshCookie(logout);
    expect(clearedCookie).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/);

    const refreshWithRevokedToken = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie);
    expect(refreshWithRevokedToken.status).toBe(HttpStatus.UNAUTHORIZED);
  });

  // 12 ── revoking all active sessions
  it('revokes every active session on logout-all', async () => {
    const email = uniqueEmail('logoutall');
    await registerUser({ email });
    const firstLogin = await login(email);
    const secondLogin = await login(email);
    const cookieA = extractRefreshCookie(firstLogin);
    const cookieB = extractRefreshCookie(secondLogin);

    const logoutAll = await request(app.getHttpServer())
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${firstLogin.body.data.accessToken}`);

    expect(logoutAll.status).toBe(HttpStatus.OK);

    const refreshA = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieA);
    const refreshB = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieB);
    expect(refreshA.status).toBe(HttpStatus.UNAUTHORIZED);
    expect(refreshB.status).toBe(HttpStatus.UNAUTHORIZED);
  });

  // 13 ── customer access restrictions on administrative endpoints
  it('forbids customers from administrative endpoints', async () => {
    const email = uniqueEmail('customer');
    const registration = await registerUser({ email });
    const loginResponse = await login(email);
    const admin = await createAdminInDb(uniqueEmail('admin'));

    const listAttempt = await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${loginResponse.body.data.accessToken}`);
    const roleAttempt = await request(app.getHttpServer())
      .patch(`/api/v1/users/${admin.id}/roles`)
      .set('Authorization', `Bearer ${loginResponse.body.data.accessToken}`)
      .send({ roles: ['CUSTOMER'] });
    const statusAttempt = await request(app.getHttpServer())
      .patch(`/api/v1/users/${registration.body.data.id}/status`)
      .set('Authorization', `Bearer ${loginResponse.body.data.accessToken}`)
      .send({ status: 'SUSPENDED' });

    expect(listAttempt.status).toBe(HttpStatus.FORBIDDEN);
    expect(roleAttempt.status).toBe(HttpStatus.FORBIDDEN);
    expect(statusAttempt.status).toBe(HttpStatus.FORBIDDEN);
    expect(listAttempt.body.error.code).toBe('FORBIDDEN');
  });

  // 14 ── admin access to user management endpoints
  it('lists, searches, filters and manages users as an administrator', async () => {
    const adminEmail = uniqueEmail('admin');
    const admin = await createAdminInDb(adminEmail);
    const adminLogin = await login(adminEmail, TEST_ADMIN_PASSWORD);
    expect(adminLogin.status).toBe(HttpStatus.OK);

    for (let i = 0; i < 3; i += 1) {
      await registerUser({ email: uniqueEmail('bulk'), firstName: 'Bulk', lastName: 'User' });
    }

    const bearer = { Authorization: `Bearer ${adminLogin.body.data.accessToken}` };

    const page = await request(app.getHttpServer()).get('/api/v1/users?limit=2&page=1').set(bearer);
    expect(page.status).toBe(HttpStatus.OK);
    expect(page.body.success).toBe(true);
    expect(page.body.data.items).toHaveLength(2);
    expect(page.body.data.pagination.totalItems).toBe(5); // 3 customers + helper admin + seeded admin
    expect(page.body.data.items[0]).not.toHaveProperty('passwordHash');

    const filtered = await request(app.getHttpServer()).get('/api/v1/users?role=ADMIN').set(bearer);
    // Helper admin + the seeded initial administrator.
    expect(filtered.body.data.pagination.totalItems).toBe(2);
    expect(filtered.body.data.items.map((u: { id: string }) => u.id)).toContain(admin.id);

    const searched = await request(app.getHttpServer())
      .get('/api/v1/users?search=bulk')
      .set(bearer);
    expect(searched.body.data.pagination.totalItems).toBe(3);

    const detail = await request(app.getHttpServer()).get(`/api/v1/users/${admin.id}`).set(bearer);
    expect(detail.status).toBe(HttpStatus.OK);
    expect(detail.body.data.roles).toEqual([{ code: 'ADMIN' }]);

    const statusUpdate = await request(app.getHttpServer())
      .patch(`/api/v1/users/${page.body.data.items[0].id}/status`)
      .set(bearer)
      .send({ status: 'SUSPENDED' });
    expect(statusUpdate.status).toBe(HttpStatus.OK);
    expect(statusUpdate.body.data.status).toBe('SUSPENDED');

    const roleUpdate = await request(app.getHttpServer())
      .patch(`/api/v1/users/${page.body.data.items[1].id}/roles`)
      .set(bearer)
      .send({ roles: ['CUSTOMER', 'ADMIN'] });
    expect(roleUpdate.status).toBe(HttpStatus.OK);
    expect(roleUpdate.body.data.roles).toHaveLength(2);
  });

  // 15 ── preventing users from modifying their own roles
  it('prevents customers from changing roles and admins from suspending themselves', async () => {
    const customerEmail = uniqueEmail('noescalation');
    const registration = await registerUser({ email: customerEmail });
    const customerLogin = await login(customerEmail);

    const selfRoleChange = await request(app.getHttpServer())
      .patch(`/api/v1/users/${registration.body.data.id}/roles`)
      .set('Authorization', `Bearer ${customerLogin.body.data.accessToken}`)
      .send({ roles: ['ADMIN'] });
    expect(selfRoleChange.status).toBe(HttpStatus.FORBIDDEN);

    // Admin attempts to suspend their own account (single-admin fixture).
    const adminEmail = uniqueEmail('admin');
    const admin = await createAdminInDb(adminEmail);
    const adminLogin = await login(adminEmail, TEST_ADMIN_PASSWORD);
    const selfSuspend = await request(app.getHttpServer())
      .patch(`/api/v1/users/${admin.id}/status`)
      .set('Authorization', `Bearer ${adminLogin.body.data.accessToken}`)
      .send({ status: 'SUSPENDED' });
    expect(selfSuspend.status).toBe(HttpStatus.CONFLICT);
    expect(selfSuspend.body.error.code).toBe('CONFLICT');
  });

  // 16 ── sensitive fields never appear in responses
  it('never exposes password hashes or refresh-token hashes anywhere', async () => {
    const email = uniqueEmail('sanitized');
    const registration = await registerUser({ email });
    const loginResponse = await login(email);
    const adminEmail = uniqueEmail('admin');
    await createAdminInDb(adminEmail);
    const adminLogin = await login(adminEmail, TEST_ADMIN_PASSWORD);

    const list = await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${adminLogin.body.data.accessToken}`);

    const everything = JSON.stringify([
      registration.body,
      loginResponse.body,
      adminLogin.body,
      list.body,
    ]);
    expect(everything).not.toContain('passwordHash');
    expect(everything).not.toContain('refreshTokenHash');

    const cookieValue = refreshCookieValue(extractRefreshCookie(loginResponse));
    expect(everything).not.toContain(cookieValue);
  });

  // Regression guard: phase-1 behaviour is untouched.
  it('still serves the public health endpoint', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/health');

    expect(response.status).toBe(HttpStatus.OK);
    expect(response.body.success).toBe(true);
  });
});
