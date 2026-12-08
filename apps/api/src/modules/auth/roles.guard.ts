import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import type { UserRole } from '@hobbygrid/types';

import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { PrismaService } from '../../prisma/prisma.service';
import { ROLES_KEY } from './roles.decorator';

/**
 * Allows a request only when the signed-in user holds one of the roles named
 * by `@Roles()` on the route or its controller. Runs after `JwtAuthGuard`.
 *
 * The role is read from the database on every guarded request rather than
 * trusted from the access token, so promoting or demoting someone takes
 * effect immediately and a token issued before a demotion grants nothing.
 * Routes without `@Roles()` are left alone.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const userId = request.user?.id;
    if (!userId) throw new ForbiddenException('You do not have access to this page');

    const user = (await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    })) as { role: UserRole } | null;
    if (!user || !required.includes(user.role)) {
      throw new ForbiddenException('You do not have access to this page');
    }
    request.user.role = user.role;
    return true;
  }
}
