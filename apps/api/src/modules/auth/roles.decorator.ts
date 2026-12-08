import { SetMetadata } from '@nestjs/common';

import type { UserRole } from '@hobbygrid/types';

export const ROLES_KEY = 'roles';

/**
 * Restricts a controller or route to accounts holding one of `roles`.
 * Needs `RolesGuard` after `JwtAuthGuard`:
 * `@UseGuards(JwtAuthGuard, RolesGuard) @Roles('moderator', 'admin')`.
 */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
