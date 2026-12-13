import type { User as PrismaUser } from '@prisma/client';

import type { User, UserRole } from '@hobbygrid/types';

export function toUserDto(user: PrismaUser): User {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role as UserRole,
    createdAt: user.createdAt.toISOString(),
  };
}
