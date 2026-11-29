import { ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import type { Observable } from 'rxjs';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator.js';

/**
 * Global JWT authentication guard. Routes (or controllers) decorated with
 * `@Public()` are skipped; everything else requires a valid Bearer access
 * token, after which `request.user` holds the freshly-hydrated user.
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  override canActivate(
    context: ExecutionContext,
  ): boolean | Promise<boolean> | Observable<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    return super.canActivate(context);
  }

  // Errors are always generic — never leak whether the token was missing,
  // malformed, expired, or signed by someone else.
  override handleRequest<User>(err: unknown, user: User | false | null | undefined): User {
    if (err instanceof Error) throw err;
    if (!user)
      throw new UnauthorizedException(
        'Authentication required: provide a valid bearer access token',
      );
    return user;
  }
}
