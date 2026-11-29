import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, UserStatus } from '../generated/prisma/client.js';
import { AppConfigService } from '../config/app-config.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  USER_PROFILE_SELECT,
  toUserProfile,
  type UserProfileRow,
} from '../users/user-profile.util.js';
import type { UserResponseDto } from '../users/dto/user.response.dto.js';
import { CUSTOMER_ROLE, INVALID_CREDENTIALS_MESSAGE, TIMING_DUMMY_HASH } from './auth.constants.js';
import type { RequestSessionMeta } from './auth.types.js';
import type { LoginDto } from './dto/login.dto.js';
import type { RegisterDto } from './dto/register.dto.js';
import { PasswordService } from './password.service.js';
import { type GeneratedRefreshToken, TokenService } from './token.service.js';

export interface AuthSuccess {
  accessToken: string;
  refreshToken: string;
  user: UserResponseDto;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Authentication domain service: registration, login, refresh-token rotation
 * and session revocation.
 *
 * Security invariants:
 * - credential failures always return the same generic message;
 * - suspended accounts cannot log in or refresh;
 * - only the SHA-256 hash of a refresh token is stored;
 * - refresh rotation is a single atomic compare-and-swap update, so a token
 *   can only ever be redeemed once (concurrent requests lose the race);
 * - no secrets are ever logged.
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordService: PasswordService,
    private readonly tokenService: TokenService,
    private readonly configService: AppConfigService,
  ) {}

  async register(dto: RegisterDto): Promise<UserResponseDto> {
    const passwordHash = await this.passwordService.hash(dto.password);

    try {
      const user = await this.prisma.user.create({
        data: {
          email: dto.email,
          passwordHash,
          firstName: dto.firstName,
          lastName: dto.lastName,
          phone: dto.phone ?? null,
          roles: { create: [{ role: { connect: { code: CUSTOMER_ROLE } } }] },
        },
        select: USER_PROFILE_SELECT,
      });
      this.logger.log(`New user registered: ${user.id}`);
      return toUserProfile(user);
    } catch (error) {
      // Duplicate email or phone.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('An account with this email or phone already exists');
      }
      throw error;
    }
  }

  async login(dto: LoginDto, meta: RequestSessionMeta): Promise<AuthSuccess> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { ...USER_PROFILE_SELECT, passwordHash: true, status: true },
    });

    const passwordValid =
      user && (await this.passwordService.verify(user.passwordHash, dto.password));

    if (!user || !passwordValid) {
      // Burn comparable Argon2 time for unknown emails to keep response
      // timing uniform (no user enumeration).
      if (!user) await this.passwordService.verify(TIMING_DUMMY_HASH, dto.password);
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }

    if (user.status === UserStatus.SUSPENDED) {
      throw new ForbiddenException('This account has been suspended');
    }

    return this.createSession(user, meta);
  }

  /**
   * Validates the presented refresh token and rotates it atomically.
   * Rotation replaces the session's stored hash, so reusing a rotated token
   * finds no matching session and is rejected.
   */
  async refresh(refreshToken: string | undefined, meta: RequestSessionMeta): Promise<AuthSuccess> {
    if (!refreshToken) {
      throw new UnauthorizedException('Missing refresh token');
    }

    const now = new Date();
    const nextRefreshToken: GeneratedRefreshToken = this.tokenService.generateRefreshToken();
    const expiresAt = this.newSessionExpiry();

    // Atomic compare-and-swap: only one concurrent request can rotate the
    // session — everyone else gets zero rows and is rejected.
    const rotated = await this.prisma.authSession.updateMany({
      where: {
        refreshTokenHash: this.tokenService.hashRefreshToken(refreshToken),
        revokedAt: null,
        expiresAt: { gt: now },
      },
      data: {
        refreshTokenHash: nextRefreshToken.hash,
        expiresAt,
        lastUsedAt: now,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });

    if (rotated.count === 0) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const session = await this.prisma.authSession.findFirst({
      where: { refreshTokenHash: nextRefreshToken.hash },
      select: { user: { select: { ...USER_PROFILE_SELECT, status: true } } },
    });

    if (!session) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (session.user.status === UserStatus.SUSPENDED) {
      await this.revokeSessionByHash(nextRefreshToken.hash);
      throw new ForbiddenException('This account has been suspended');
    }

    const accessToken = await this.tokenService.generateAccessToken({
      id: session.user.id,
      email: session.user.email,
      roles: session.user.roles.map((userRole) => userRole.role.code),
    });

    return { accessToken, refreshToken: nextRefreshToken.token, user: toUserProfile(session.user) };
  }

  /** Revokes the session matching the presented refresh token (if any). */
  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return; // Graceful for already-logged-out clients.
    await this.revokeSessionByHash(this.tokenService.hashRefreshToken(refreshToken));
  }

  /** Revokes every active session of the user (e.g. after a password change). */
  async logoutAll(userId: string): Promise<number> {
    const result = await this.prisma.authSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return result.count;
  }

  private async createSession(
    user: UserProfileRow & { passwordHash: string; status: UserStatus },
    meta: RequestSessionMeta,
  ): Promise<AuthSuccess> {
    const refreshToken: GeneratedRefreshToken = this.tokenService.generateRefreshToken();

    await this.prisma.authSession.create({
      data: {
        userId: user.id,
        refreshTokenHash: refreshToken.hash,
        expiresAt: this.newSessionExpiry(),
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        lastUsedAt: new Date(),
      },
    });

    const accessToken = await this.tokenService.generateAccessToken({
      id: user.id,
      email: user.email,
      roles: user.roles.map((userRole) => userRole.role.code),
    });

    return { accessToken, refreshToken: refreshToken.token, user: toUserProfile(user) };
  }

  private newSessionExpiry(): Date {
    return new Date(Date.now() + this.configService.config.refresh.ttlDays * MS_PER_DAY);
  }

  private async revokeSessionByHash(refreshTokenHash: string): Promise<void> {
    await this.prisma.authSession.updateMany({
      where: { refreshTokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
