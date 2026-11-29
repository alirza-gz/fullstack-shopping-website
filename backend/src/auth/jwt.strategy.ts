import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AppConfigService } from '../config/app-config.service.js';
import { UserStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { USER_PROFILE_SELECT } from '../users/user-profile.util.js';
import type { RoleCode } from './auth.constants.js';
import type { AuthenticatedUser, JwtAccessTokenPayload } from './auth.types.js';

/**
 * JWT bearer authentication strategy.
 *
 * After verifying signature and expiration, the user is hydrated fresh from
 * the database on every request — role changes and suspensions therefore take
 * effect immediately, and deleted users cannot keep using old tokens.
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    configService: AppConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.config.jwt.secret,
    });
  }

  async validate(payload: JwtAccessTokenPayload): Promise<AuthenticatedUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: USER_PROFILE_SELECT,
    });

    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Account is unavailable');
    }

    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      status: user.status,
      roles: user.roles.map((userRole) => userRole.role.code as RoleCode),
    };
  }
}
