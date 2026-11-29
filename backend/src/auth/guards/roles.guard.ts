import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ROLES_KEY } from '../../common/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../auth.types.js';
import type { RoleCode } from '../auth.constants.js';

/**
 * Global role-based authorization guard. Evaluates after `JwtAuthGuard`:
 * routes decorated with `@Roles(...)` require the authenticated user to hold
 * at least one of the listed role codes; routes without the decorator are
 * open to any authenticated user.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<RoleCode[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!required || required.length === 0) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const user = request.user;

    if (!user || !required.some((role) => user.roles.includes(role))) {
      throw new ForbiddenException('Insufficient permissions for this resource');
    }

    return true;
  }
}
