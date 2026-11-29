import type { Prisma } from '../generated/prisma/client.js';
import type { RoleCode } from '../auth/auth.constants.js';
import type { UserResponseDto } from './dto/user.response.dto.js';

/**
 * Strict Prisma select for user data that is safe to expose. Internal fields
 * (passwordHash) and relation internals are deliberately excluded — the API
 * response can only ever contain these columns.
 */
export const USER_PROFILE_SELECT = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  phone: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  roles: {
    select: {
      role: {
        select: { code: true },
      },
    },
  },
} satisfies Prisma.UserSelect;

export type UserProfileRow = Prisma.UserGetPayload<{ select: typeof USER_PROFILE_SELECT }>;

/** Maps a raw profile row (from USER_PROFILE_SELECT) to the API response shape. */
export function toUserProfile(row: UserProfileRow): UserResponseDto {
  return {
    id: row.id,
    email: row.email,
    firstName: row.firstName,
    lastName: row.lastName,
    phone: row.phone,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    // Role codes in the database are restricted to the seeded values.
    roles: row.roles.map((userRole) => ({ code: userRole.role.code as RoleCode })),
  };
}
