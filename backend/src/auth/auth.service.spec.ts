import { ConflictException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, UserStatus } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { PasswordService } from './password.service.js';
import { TokenService } from './token.service.js';
import { AuthService } from './auth.service.js';
import { INVALID_CREDENTIALS_MESSAGE } from './auth.constants.js';
import type { UserProfileRow } from '../users/user-profile.util.js';

const USER_ID = 'a1111111-1111-4222-8333-444455556666';
const EMAIL = 'customer@example.com';
const PASSWORD = 'Str0ngPass';

type RoleRow = { role: { code: string } };

/** Builds a DB-shaped profile row as returned by USER_PROFILE_SELECT. */
function profileRow(overrides: Partial<Record<string, unknown>> = {}): UserProfileRow & {
  passwordHash: string;
  status: UserStatus;
} {
  const roles: RoleRow[] = (overrides.roles as RoleRow[] | undefined) ?? [
    { role: { code: 'CUSTOMER' } },
  ];
  const now = new Date();
  return {
    id: USER_ID,
    email: EMAIL,
    firstName: 'Jane',
    lastName: 'Doe',
    phone: null,
    status: (overrides.status as UserStatus) ?? UserStatus.ACTIVE,
    createdAt: now,
    updatedAt: now,
    roles,
    passwordHash: (overrides.passwordHash as string) ?? '',
  };
}

function createPrismaMock(): {
  user: {
    create: ReturnType<typeof vi.fn>;
    findUnique: ReturnType<typeof vi.fn>;
  };
  authSession: {
    create: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
    findFirst: ReturnType<typeof vi.fn>;
  };
} {
  return {
    user: { create: vi.fn(), findUnique: vi.fn() },
    authSession: { create: vi.fn(), updateMany: vi.fn(), findFirst: vi.fn() },
  };
}

describe('AuthService', () => {
  let prismaMock: ReturnType<typeof createPrismaMock>;
  let authService: AuthService;
  let passwordHash: string;

  const meta = { ipAddress: '127.0.0.1', userAgent: 'vitest' };

  beforeAll(async () => {
    passwordHash = await new PasswordService().hash(PASSWORD);
  });

  beforeEach(() => {
    prismaMock = createPrismaMock();
    const jwtService = new JwtService({
      secret: 'auth-service-spec-secret-that-is-long-enough-1234567890',
      signOptions: { expiresIn: '15m' },
    });
    authService = new AuthService(
      prismaMock as unknown as PrismaService,
      new PasswordService(),
      new TokenService(jwtService),
      { config: { refresh: { ttlDays: 30 } } } as never,
    );
  });

  describe('register', () => {
    const dto = {
      email: EMAIL,
      password: PASSWORD,
      firstName: 'Jane',
      lastName: 'Doe',
    };

    it('creates the account with the CUSTOMER role and a sanitized response', async () => {
      prismaMock.user.create.mockResolvedValue(profileRow());

      const user = await authService.register(dto);

      expect(user.roles).toEqual([{ code: 'CUSTOMER' }]);
      expect(user).not.toHaveProperty('passwordHash');
      expect(prismaMock.user.create).toHaveBeenCalledTimes(1);
    });

    it('never exposes the plain password via the created data', async () => {
      prismaMock.user.create.mockResolvedValue(profileRow());
      await authService.register(dto);

      const data = prismaMock.user.create.mock.calls[0][0].data;
      expect(data.passwordHash).toMatch(/^\$argon2id\$/);
      expect(JSON.stringify(data)).not.toContain(PASSWORD);
    });

    it('maps duplicate email/phone (P2002) to a 409 conflict', async () => {
      prismaMock.user.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('unique', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );

      await expect(authService.register(dto as never)).rejects.toThrow(ConflictException);
    });
  });

  describe('login', () => {
    it('returns access token, refresh token and user for valid credentials', async () => {
      prismaMock.user.findUnique.mockResolvedValue(profileRow({ passwordHash }));
      prismaMock.authSession.create.mockResolvedValue({ id: 'session-1' });

      const result = await authService.login({ email: EMAIL, password: PASSWORD }, meta);

      expect(result.user.email).toBe(EMAIL);
      expect(result.refreshToken).toMatch(/^[A-Za-z0-9_-]{64}$/);
      const payload = new TokenService(
        new JwtService({ secret: 'auth-service-spec-secret-that-is-long-enough-1234567890' }),
      ).decodeAccessTokenPayload(result.accessToken);
      expect(payload?.sub).toBe(USER_ID);
      expect(payload?.roles).toEqual(['CUSTOMER']);
      expect(prismaMock.authSession.create).toHaveBeenCalledTimes(1);
    });

    it('rejects a wrong password with the generic message', async () => {
      prismaMock.user.findUnique.mockResolvedValue(profileRow({ passwordHash }));

      await expect(
        authService.login({ email: EMAIL, password: 'WrongPass9' }, meta),
      ).rejects.toThrow(UnauthorizedException);
      await expect(
        authService.login({ email: EMAIL, password: 'WrongPass9' }, meta),
      ).rejects.toThrow(INVALID_CREDENTIALS_MESSAGE);
    });

    it('rejects unknown emails with the same generic message (no enumeration)', async () => {
      prismaMock.user.findUnique.mockResolvedValue(null);

      await expect(
        authService.login({ email: 'ghost@example.com', password: PASSWORD }, meta),
      ).rejects.toThrow(INVALID_CREDENTIALS_MESSAGE);
    });

    it('rejects suspended accounts with 403', async () => {
      prismaMock.user.findUnique.mockResolvedValue(
        profileRow({ passwordHash, status: UserStatus.SUSPENDED }),
      );

      await expect(authService.login({ email: EMAIL, password: PASSWORD }, meta)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('refresh', () => {
    const oldToken = 'a'.repeat(64);
    const oldHash = createHash(oldToken);

    function createHash(token: string): string {
      return new TokenService(
        new JwtService({ secret: 'auth-service-spec-secret-that-is-long-enough-1234567890' }),
      ).hashRefreshToken(token);
    }

    it('rotates the refresh token and issues a new access token', async () => {
      prismaMock.authSession.updateMany.mockResolvedValue({ count: 1 });
      prismaMock.authSession.findFirst.mockResolvedValue({ user: profileRow({ passwordHash }) });

      const result = await authService.refresh(oldToken, meta);

      expect(result.refreshToken).not.toBe(oldToken);
      expect(result.user.email).toBe(EMAIL);
      // Rotation stored a different hash than the one presented.
      const updateWhere = prismaMock.authSession.updateMany.mock.calls[0][0].where;
      expect(updateWhere.refreshTokenHash).toBe(oldHash);
    });

    it('rejects reuse of an already-rotated token (atomic CAS miss)', async () => {
      prismaMock.authSession.updateMany.mockResolvedValue({ count: 0 });

      await expect(authService.refresh(oldToken, meta)).rejects.toThrow(
        new UnauthorizedException('Invalid or expired refresh token'),
      );
      expect(prismaMock.authSession.findFirst).not.toHaveBeenCalled();
    });

    it('rejects missing refresh tokens', async () => {
      await expect(authService.refresh(undefined, meta)).rejects.toThrow('Missing refresh token');
    });

    it('revokes the session and rejects refresh for suspended users', async () => {
      prismaMock.authSession.updateMany.mockResolvedValue({ count: 1 });
      prismaMock.authSession.findFirst.mockResolvedValue({
        user: profileRow({ passwordHash, status: UserStatus.SUSPENDED }),
      });

      await expect(authService.refresh(oldToken, meta)).rejects.toThrow(ForbiddenException);
      // Two updateMany calls: rotation + revocation.
      expect(prismaMock.authSession.updateMany).toHaveBeenCalledTimes(2);
    });
  });

  describe('logout', () => {
    it('revokes the session matching the presented token', async () => {
      prismaMock.authSession.updateMany.mockResolvedValue({ count: 1 });

      await authService.logout('b'.repeat(64));

      expect(prismaMock.authSession.updateMany).toHaveBeenCalledTimes(1);
    });

    it('is graceful when no cookie is present', async () => {
      await authService.logout(undefined);

      expect(prismaMock.authSession.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('logoutAll', () => {
    it('revokes all active sessions of the user', async () => {
      prismaMock.authSession.updateMany.mockResolvedValue({ count: 2 });

      const revoked = await authService.logoutAll(USER_ID);

      expect(revoked).toBe(2);
      const args = prismaMock.authSession.updateMany.mock.calls[0][0];
      expect(args.where).toMatchObject({ userId: USER_ID, revokedAt: null });
    });
  });
});
