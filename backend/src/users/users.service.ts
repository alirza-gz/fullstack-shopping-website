import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ADMIN_ROLE } from '../auth/auth.constants.js';
import { Prisma, UserStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  buildPaginatedResponse,
  type PaginatedResponse,
} from '../common/api/paginated-response.util.js';
import type { UserResponseDto } from './dto/user.response.dto.js';
import type { ListUsersQueryDto, UserSortField } from './dto/list-users.query.dto.js';
import type { UpdateProfileDto } from './dto/update-profile.dto.js';
import type { UpdateUserRolesDto } from './dto/update-roles.dto.js';
import type { UpdateUserStatusDto } from './dto/update-status.dto.js';
import { USER_PROFILE_SELECT, toUserProfile, type UserProfileRow } from './user-profile.util.js';

const INSENSITIVE = { mode: 'insensitive' as const };

/**
 * User management service: self-service profiles plus admin operations
 * (list, detail, status, roles). Business rules:
 * - profiles cannot change roles/status via the self-service endpoint;
 * - duplicate phones are rejected (DB unique constraint + friendly mapping);
 * - administrators cannot suspend themselves;
 * - the last active administrator can never be suspended or demoted.
 */
@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async getProfile(userId: string): Promise<UserResponseDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: USER_PROFILE_SELECT,
    });
    if (!user) throw new NotFoundException('User not found');
    return toUserProfile(user);
  }

  async updateProfile(userId: string, dto: UpdateProfileDto): Promise<UserResponseDto> {
    try {
      const user = await this.prisma.user.update({
        where: { id: userId },
        data: {
          firstName: dto.firstName,
          lastName: dto.lastName,
          phone: dto.phone,
        },
        select: USER_PROFILE_SELECT,
      });
      return toUserProfile(user);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('This phone number is already in use by another account');
      }
      throw error;
    }
  }

  async listUsers(query: ListUsersQueryDto): Promise<PaginatedResponse<UserResponseDto>> {
    const where: Prisma.UserWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.role ? { roles: { some: { role: { code: query.role } } } } : {}),
      ...(query.search
        ? {
            OR: [
              { email: { contains: query.search, ...INSENSITIVE } },
              { firstName: { contains: query.search, ...INSENSITIVE } },
              { lastName: { contains: query.search, ...INSENSITIVE } },
              { phone: { contains: query.search, ...INSENSITIVE } },
            ],
          }
        : {}),
    };

    // sortBy is validated against USER_SORT_FIELDS by the DTO — safe orderBy key.
    const sortBy: UserSortField = query.sortBy ?? 'createdAt';
    const orderBy: Prisma.UserOrderByWithRelationInput = {
      [sortBy]: query.sortOrder,
    };

    const skip = (query.page - 1) * query.limit;

    const [rows, totalItems] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: USER_PROFILE_SELECT,
        orderBy,
        skip,
        take: query.limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    return buildPaginatedResponse(rows.map(toUserProfile), query.page, query.limit, totalItems);
  }

  async getUserById(userId: string): Promise<UserResponseDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: USER_PROFILE_SELECT,
    });
    if (!user) throw new NotFoundException('User not found');
    return toUserProfile(user);
  }

  async updateUserStatus(
    actingUserId: string,
    targetUserId: string,
    dto: UpdateUserStatusDto,
  ): Promise<UserResponseDto> {
    const target = await this.requireUser(targetUserId);

    if (target.id === actingUserId && dto.status === UserStatus.SUSPENDED) {
      throw new ConflictException('Administrators cannot suspend their own account');
    }

    const demotesLastAdmin =
      target.status === UserStatus.ACTIVE &&
      dto.status === UserStatus.SUSPENDED &&
      target.roles.some((userRole) => userRole.role.code === ADMIN_ROLE);

    if (demotesLastAdmin && (await this.countActiveAdminsExcluding(target.id)) === 0) {
      throw new ConflictException('Cannot suspend the last active administrator');
    }

    const user = await this.prisma.user.update({
      where: { id: targetUserId },
      data: { status: dto.status },
      select: USER_PROFILE_SELECT,
    });
    return toUserProfile(user);
  }

  async updateUserRoles(
    _actingUserId: string,
    targetUserId: string,
    dto: UpdateUserRolesDto,
  ): Promise<UserResponseDto> {
    const target = await this.requireUser(targetUserId);

    const roles = await this.prisma.role.findMany({
      where: { code: { in: dto.roles } },
      select: { id: true, code: true },
    });
    if (roles.length !== dto.roles.length) {
      const found = new Set(roles.map((role) => role.code));
      const missing = dto.roles.filter((code) => !found.has(code));
      throw new ConflictException(`Unknown role code(s): ${missing.join(', ')}`);
    }

    const removesAdminFromActiveAdmin =
      target.status === UserStatus.ACTIVE &&
      target.roles.some((userRole) => userRole.role.code === ADMIN_ROLE) &&
      !dto.roles.includes(ADMIN_ROLE);

    if (removesAdminFromActiveAdmin && (await this.countActiveAdminsExcluding(target.id)) === 0) {
      throw new ConflictException(
        'Cannot remove the ADMIN role from the last active administrator',
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.userRole.deleteMany({ where: { userId: targetUserId } });
      await tx.userRole.createMany({
        data: roles.map((role) => ({ userId: targetUserId, roleId: role.id })),
      });
      return tx.user.findUnique({ where: { id: targetUserId }, select: USER_PROFILE_SELECT });
    });

    if (!updated) throw new NotFoundException('User not found');
    return toUserProfile(updated);
  }

  private async requireUser(userId: string): Promise<UserProfileRow> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: USER_PROFILE_SELECT,
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  /** Active administrators other than `excludedUserId`. */
  private countActiveAdminsExcluding(excludedUserId: string): Promise<number> {
    return this.prisma.user.count({
      where: {
        status: UserStatus.ACTIVE,
        id: { not: excludedUserId },
        roles: { some: { role: { code: ADMIN_ROLE } } },
      },
    });
  }
}
