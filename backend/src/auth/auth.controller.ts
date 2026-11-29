import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ApiErrorResponseDto } from '../common/api/api-error.dto.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { AppConfigService } from '../config/app-config.service.js';
import { UsersService } from '../users/users.service.js';
import { UserResponseDto } from '../users/dto/user.response.dto.js';
import { authThrottle } from './auth-throttle.util.js';
import type { AuthenticatedUser } from './auth.types.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import {
  LoginResponseDto,
  LogoutResponseDto,
  RefreshResponseDto,
} from './dto/auth.response.dto.js';
import { AuthService } from './auth.service.js';
import {
  clearRefreshTokenCookie,
  readRefreshTokenCookie,
  setRefreshTokenCookie,
} from './refresh-cookie.util.js';

function sessionMeta(request: Request): { ipAddress: string | null; userAgent: string | null } {
  return {
    ipAddress: request.ip ?? null,
    userAgent: request.headers['user-agent']?.slice(0, 255) ?? null,
  };
}

/**
 * Authentication endpoints. The refresh token is delivered and consumed
 * exclusively through an HttpOnly cookie scoped to this controller's path.
 */
@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly usersService: UsersService,
    private readonly configService: AppConfigService,
  ) {}

  @Post('register')
  @Public()
  @HttpCode(HttpStatus.CREATED)
  @Throttle(authThrottle('register'))
  @ApiOperation({ summary: 'Register a new customer account' })
  @ApiOkResponse({ description: 'Account created.', type: UserResponseDto })
  @ApiBadRequestResponse({ description: 'Validation failed.', type: ApiErrorResponseDto })
  @ApiConflictResponse({
    description: 'An account with this email or phone already exists.',
    type: ApiErrorResponseDto,
  })
  async register(@Body() dto: RegisterDto): Promise<UserResponseDto> {
    return this.authService.register(dto);
  }

  @Post('login')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle(authThrottle('login'))
  @ApiOperation({ summary: 'Log in and receive an access token (refresh token via cookie)' })
  @ApiOkResponse({
    description: 'Authenticated. Sets the refresh-token cookie.',
    type: LoginResponseDto,
  })
  @ApiUnauthorizedResponse({ description: 'Invalid credentials.', type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ description: 'Account suspended.', type: ApiErrorResponseDto })
  async login(
    @Body() dto: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LoginResponseDto> {
    const result = await this.authService.login(dto, sessionMeta(request));
    setRefreshTokenCookie(response, result.refreshToken, this.configService.config);
    return { accessToken: result.accessToken, user: result.user };
  }

  @Post('refresh')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle(authThrottle('refresh'))
  @ApiCookieAuth('refresh_token')
  @ApiOperation({
    summary: 'Rotate the refresh token and receive a new access token',
    description:
      'Reads the HttpOnly refresh cookie, validates and rotates the session atomically. ' +
      'The previous refresh token becomes unusable; a new one is set via cookie.',
  })
  @ApiOkResponse({
    description: 'Session refreshed. Sets a new refresh-token cookie.',
    type: RefreshResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid, reused, revoked or expired refresh token.',
    type: ApiErrorResponseDto,
  })
  @ApiForbiddenResponse({ description: 'Account suspended.', type: ApiErrorResponseDto })
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<RefreshResponseDto> {
    const refreshToken = readRefreshTokenCookie(request, this.configService.config);
    const result = await this.authService.refresh(refreshToken, sessionMeta(request));
    setRefreshTokenCookie(response, result.refreshToken, this.configService.config);
    return { accessToken: result.accessToken };
  }

  @Post('logout')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('refresh_token')
  @ApiOperation({
    summary: 'Revoke the current session and clear the refresh cookie',
    description: 'Idempotent and safe to call without an active session.',
  })
  @ApiOkResponse({ description: 'Session revoked and cookie cleared.', type: LogoutResponseDto })
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LogoutResponseDto> {
    const refreshToken = readRefreshTokenCookie(request, this.configService.config);
    await this.authService.logout(refreshToken);
    clearRefreshTokenCookie(response, this.configService.config);
    return { message: 'Logged out' };
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Revoke all active sessions of the authenticated user',
    description: 'Requires a valid access token. Clears the refresh cookie as well.',
  })
  @ApiOkResponse({ description: 'All sessions revoked.', type: LogoutResponseDto })
  @ApiUnauthorizedResponse({ description: 'Authentication required.', type: ApiErrorResponseDto })
  async logoutAll(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LogoutResponseDto> {
    await this.authService.logoutAll(user.id);
    clearRefreshTokenCookie(response, this.configService.config);
    return { message: 'All sessions have been revoked' };
  }

  @Get('me')
  @ApiOperation({ summary: 'Get the authenticated user profile with roles' })
  @ApiOkResponse({ description: 'Current user profile.', type: UserResponseDto })
  @ApiUnauthorizedResponse({ description: 'Authentication required.', type: ApiErrorResponseDto })
  async me(@CurrentUser() user: AuthenticatedUser): Promise<UserResponseDto> {
    return this.usersService.getProfile(user.id);
  }
}
