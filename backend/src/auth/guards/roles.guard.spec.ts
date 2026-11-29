import { ForbiddenException } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { ExecutionContext } from '@nestjs/common';
import { RolesGuard } from './roles.guard.js';
import type { AuthenticatedUser } from '../auth.types.js';

function createContext(user: AuthenticatedUser | undefined): ExecutionContext {
  return {
    getHandler: () => (): void => undefined,
    getClass: () => class {},
    switchToHttp: () => ({
      getRequest: () => ({ user }),
      getResponse: () => ({}),
    }),
  } as unknown as ExecutionContext;
}

function createUser(roles: string[]): AuthenticatedUser {
  return {
    id: '1f1f1f1f-1111-4222-8333-444455556666',
    email: 'user@example.com',
    firstName: 'Jane',
    lastName: 'Doe',
    status: 'ACTIVE',
    roles,
  };
}

describe('RolesGuard', () => {
  function createGuard(requiredRoles: string[] | undefined): {
    guard: RolesGuard;
    reflector: Reflector;
  } {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(requiredRoles),
    } as unknown as Reflector;
    return { guard: new RolesGuard(reflector), reflector };
  }

  it('allows any authenticated user when no @Roles metadata exists', () => {
    const { guard } = createGuard(undefined);

    expect(guard.canActivate(createContext(createUser(['CUSTOMER'])))).toBe(true);
  });

  it('allows users holding one of the required roles', () => {
    const { guard } = createGuard(['ADMIN', 'SUPPORT']);

    expect(guard.canActivate(createContext(createUser(['CUSTOMER', 'ADMIN'])))).toBe(true);
  });

  it('rejects users without the required role', () => {
    const { guard } = createGuard(['ADMIN']);

    expect(() => guard.canActivate(createContext(createUser(['CUSTOMER'])))).toThrow(
      ForbiddenException,
    );
  });

  it('rejects requests without an authentication context', () => {
    const { guard } = createGuard(['ADMIN']);

    expect(() => guard.canActivate(createContext(undefined))).toThrow(ForbiddenException);
  });
});
