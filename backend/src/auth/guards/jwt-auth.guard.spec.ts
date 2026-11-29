import { UnauthorizedException } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { JwtAuthGuard } from './jwt-auth.guard.js';

describe('JwtAuthGuard', () => {
  function createGuard(isPublic: boolean): JwtAuthGuard {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(isPublic),
    } as unknown as Reflector;
    return new JwtAuthGuard(reflector);
  }

  it('short-circuits to allowed for @Public() routes', () => {
    const guard = createGuard(true);
    const context = {
      getHandler: () => (): void => undefined,
      getClass: () => class {},
    } as never;

    expect(guard.canActivate(context)).toBe(true);
  });

  it('throws a generic unauthorized error when no user is resolved', () => {
    const guard = createGuard(false);

    expect(() => guard.handleRequest(null, false)).toThrow(UnauthorizedException);
    expect(() => guard.handleRequest(null, false)).toThrow(/valid bearer access token/);
  });

  it('rethrows passport errors as-is', () => {
    const guard = createGuard(false);
    const error = new Error('jwt expired');

    expect(() => guard.handleRequest(error, undefined)).toThrow(error);
  });

  it('returns the hydrated user on success', () => {
    const guard = createGuard(false);
    const user = { id: 'abc', roles: ['CUSTOMER'] };

    expect(guard.handleRequest(null, user)).toBe(user);
  });
});
