import type { Bead3dSpec } from './bead-3d';

export interface Project {
  id: string;
  userId: string;
  name: string;
  patternIds: string[];
  sourceImageRef?: string;
  /** Set when the project is a 3D fuse-bead build made from a template (read from its pieces). */
  bead3d?: Bead3dSpec;
  createdAt: string;
  updatedAt: string;
}

/**
 * What an account may do beyond its own data. `moderator` and `admin` can
 * review reports; nobody can change a role through the API.
 */
export type UserRole = 'user' | 'moderator' | 'admin';

export const USER_ROLE_VALUES: readonly UserRole[] = ['user', 'moderator', 'admin'];

/** Roles allowed to review reports and act on reported patterns. */
export const MODERATION_ROLES: readonly UserRole[] = ['moderator', 'admin'];

export function canModerate(role: UserRole | null | undefined): boolean {
  return role != null && MODERATION_ROLES.includes(role);
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt: string;
}
