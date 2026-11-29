import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma, UserStatus } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { UsersService } from './users.service.js';
import type { UserProfileRow } from './user-profile.util.js';

const ADMIN_ID = 'b2222222-1111-4222-8333-444455556666';
const TARGET_ID = 'c3333333-1111-4222-8333-444455556666';

type RoleRow = { role: { code: string } };

function profileRow(
  overrides: { id?: string; status?: UserStatus; roles?: RoleRow[] } = {},
): UserProfileRow {
  const now = new Date();
  return {
    id: overrides.id ?? TARGET_ID,
    email: 'target@example.com',
    firstName: 'Jane',
    lastName: 'Doe',
    phone: null,
    status: overrides.status ?? UserStatus.ACTIVE,
    createdAt: now,
    updatedAt: now,
    roles: overrides.roles ?? [{ role: { code: 'CUSTOMER' } }],
  };
}

type PrismaMock = {
  user: {
    findUnique: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    count: ReturnType<typeof vi.fn>;
  };
  role: { findMany: ReturnType<typeof vi.fn> };
  userRole: {
    deleteMany: ReturnType<typeof vi.fn>;
    createMany: ReturnType<typeof vi.fn>;
  };
  $transaction: ReturnType<typeof vi.fn>;
};

function createPrismaMock(): PrismaMock {
  const prismaMock: PrismaMock = {
    user: { findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn(), count: vi.fn() },
    role: { findMany: vi.fn() },
    userRole: { deleteMany: vi.fn(), createMany: vi.fn() },
    $transaction: vi.fn(async (operations: unknown) => {
      // Support both the array and the interactive-transaction overloads.
      if (Array.isArray(operations)) return Promise.all(operations);
      return (operations as (tx: PrismaMock) => unknown)(prismaMock);
    }),
  };
  return prismaMock;
}

describe('UsersService', () => {
  let prismaMock: PrismaMock;
  let service: UsersService;

  beforeEach(() => {
    prismaMock = createPrismaMock();
    service = new UsersService(prismaMock as unknown as PrismaService);
  });

  describe('getProfile', () => {
    it('throws NotFound for unknown ids', async () => {
      prismaMock.user.findUnique.mockResolvedValue(null);

      await expect(service.getProfile(TARGET_ID)).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateProfile', () => {
    it('maps a duplicate phone (P2002) to a 409 conflict', async () => {
      prismaMock.user.update.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('unique', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );

      await expect(service.updateProfile(TARGET_ID, { phone: '+989121234567' })).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('updateUserStatus', () => {
    it('rejects self-suspension', async () => {
      prismaMock.user.findUnique.mockResolvedValue(
        profileRow({ id: ADMIN_ID, roles: [{ role: { code: 'ADMIN' } }] }),
      );

      await expect(
        service.updateUserStatus(ADMIN_ID, ADMIN_ID, { status: 'SUSPENDED' }),
      ).rejects.toThrow(/cannot suspend their own account/);
    });

    it('rejects suspending the last active administrator', async () => {
      prismaMock.user.findUnique.mockResolvedValue(
        profileRow({ roles: [{ role: { code: 'ADMIN' } }] }),
      );
      prismaMock.user.count.mockResolvedValue(0); // no other active admins

      await expect(
        service.updateUserStatus(ADMIN_ID, TARGET_ID, { status: 'SUSPENDED' }),
      ).rejects.toThrow(/last active administrator/);
      expect(prismaMock.user.update).not.toHaveBeenCalled();
    });

    it('allows suspension when another active administrator exists', async () => {
      prismaMock.user.findUnique.mockResolvedValue(
        profileRow({ roles: [{ role: { code: 'ADMIN' } }] }),
      );
      prismaMock.user.count.mockResolvedValue(1);
      prismaMock.user.update.mockResolvedValue(
        profileRow({ status: UserStatus.SUSPENDED, roles: [{ role: { code: 'ADMIN' } }] }),
      );

      const result = await service.updateUserStatus(ADMIN_ID, TARGET_ID, { status: 'SUSPENDED' });

      expect(result.status).toBe(UserStatus.SUSPENDED);
    });

    it('allows suspending the last CUSTOMER freely', async () => {
      prismaMock.user.findUnique.mockResolvedValue(profileRow());
      prismaMock.user.update.mockResolvedValue(profileRow({ status: UserStatus.SUSPENDED }));

      await expect(
        service.updateUserStatus(ADMIN_ID, TARGET_ID, { status: 'SUSPENDED' }),
      ).resolves.toMatchObject({ status: UserStatus.SUSPENDED });
      expect(prismaMock.user.count).not.toHaveBeenCalled();
    });
  });

  describe('updateUserRoles', () => {
    it('rejects unknown role codes', async () => {
      prismaMock.user.findUnique.mockResolvedValue(profileRow());
      prismaMock.role.findMany.mockResolvedValue([{ id: 'r1', code: 'CUSTOMER' }]);

      await expect(
        service.updateUserRoles(ADMIN_ID, TARGET_ID, { roles: ['CUSTOMER', 'SUPPORT' as never] }),
      ).rejects.toThrow(/Unknown role code\(s\): SUPPORT/);
    });

    it('rejects demoting the last active administrator', async () => {
      prismaMock.user.findUnique.mockResolvedValue(
        profileRow({ roles: [{ role: { code: 'ADMIN' } }] }),
      );
      prismaMock.role.findMany.mockResolvedValue([{ id: 'r1', code: 'CUSTOMER' }]);
      prismaMock.user.count.mockResolvedValue(0);

      await expect(
        service.updateUserRoles(ADMIN_ID, TARGET_ID, { roles: ['CUSTOMER'] }),
      ).rejects.toThrow(/last active administrator/);
      expect(prismaMock.userRole.deleteMany).not.toHaveBeenCalled();
    });

    it('replaces the role set atomically on success', async () => {
      prismaMock.user.findUnique
        .mockResolvedValueOnce(profileRow({ roles: [{ role: { code: 'CUSTOMER' } }] }))
        .mockResolvedValueOnce(profileRow({ roles: [{ role: { code: 'ADMIN' } }] }));
      prismaMock.role.findMany.mockResolvedValue([{ id: 'r-admin', code: 'ADMIN' }]);

      const result = await service.updateUserRoles(ADMIN_ID, TARGET_ID, { roles: ['ADMIN'] });

      expect(prismaMock.userRole.deleteMany).toHaveBeenCalledWith({
        where: { userId: TARGET_ID },
      });
      expect(prismaMock.userRole.createMany).toHaveBeenCalledWith({
        data: [{ userId: TARGET_ID, roleId: 'r-admin' }],
      });
      expect(result.roles).toEqual([{ code: 'ADMIN' }]);
    });
  });

  describe('listUsers', () => {
    it('applies pagination and returns standard paginated metadata', async () => {
      const rows = Array.from({ length: 2 }, (_, index) =>
        profileRow({ id: `id-${index}`, status: UserStatus.ACTIVE }),
      );
      prismaMock.user.findMany.mockResolvedValue(rows);
      prismaMock.user.count.mockResolvedValue(2);
      prismaMock.$transaction.mockResolvedValue([rows, 2] as never);

      const result = await service.listUsers({
        page: 2,
        limit: 2,
        sortBy: 'createdAt',
        sortOrder: 'desc',
      } as never);

      expect(prismaMock.user.findMany.mock.calls[0][0]).toMatchObject({
        skip: 2,
        take: 2,
        orderBy: { createdAt: 'desc' },
      });
      expect(result.pagination).toEqual({
        page: 2,
        limit: 2,
        totalItems: 2,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: true,
      });
    });

    it('builds search/filter conditions from the query', async () => {
      prismaMock.user.findMany.mockResolvedValue([]);
      prismaMock.user.count.mockResolvedValue(0);
      prismaMock.$transaction.mockResolvedValue([[], 0] as never);

      await service.listUsers({
        page: 1,
        limit: 20,
        sortBy: 'email',
        sortOrder: 'asc',
        search: 'jane',
        status: 'ACTIVE',
        role: 'ADMIN',
      } as never);

      const findManyArgs = prismaMock.user.findMany.mock.calls[0][0];
      expect(findManyArgs.where.status).toBe(UserStatus.ACTIVE);
      expect(findManyArgs.where.roles.some.role.code).toBe('ADMIN');
      expect(findManyArgs.where.OR).toHaveLength(4);
      expect(findManyArgs.orderBy).toEqual({ email: 'asc' });
    });
  });
});
