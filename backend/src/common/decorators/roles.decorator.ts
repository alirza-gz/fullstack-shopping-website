import { SetMetadata } from '@nestjs/common';
import { type RoleCode } from '../../auth/auth.constants.js';

/** Metadata key carrying the role codes required by a route. */
export const ROLES_KEY = 'roles';

/**
 * Restricts a route to the given role codes. Evaluated by `RolesGuard`
 * after `JwtAuthGuard`; routes without this decorator are open to any
 * authenticated user.
 */
export const Roles = (...roles: RoleCode[]): MethodDecorator & ClassDecorator =>
  SetMetadata(ROLES_KEY, roles);
