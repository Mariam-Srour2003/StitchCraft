import type { ExecutionContext } from '@nestjs/common';
import { ForbiddenException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';

import type { PrismaService } from '../../prisma/prisma.service';
import { ModerationController } from '../moderation/moderation.controller';
import { JwtAuthGuard } from './jwt-auth.guard';
import { Roles, ROLES_KEY } from './roles.decorator';
import { RolesGuard } from './roles.guard';

class Fixture {
  @Roles('moderator', 'admin')
  moderate(): void {
    /* route */
  }

  open(): void {
    /* route without @Roles */
  }
}

function contextFor(handler: keyof Fixture, user: { id: string; email: string } | undefined) {
  const request = { user } as { user?: { id: string; email: string; role?: string } };
  const context = {
    getHandler: () => Fixture.prototype[handler],
    getClass: () => Fixture,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { context, request };
}

describe('RolesGuard', () => {
  let findUnique: jest.Mock;
  let guard: RolesGuard;

  beforeEach(() => {
    findUnique = jest.fn();
    guard = new RolesGuard(new Reflector(), {
      user: { findUnique },
    } as unknown as PrismaService);
  });

  it('refuses a plain user with 403', async () => {
    findUnique.mockResolvedValueOnce({ role: 'user' });
    const { context } = contextFor('moderate', { id: 'u1', email: 'u@x.dev' });
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lets a moderator through and records the role on the request', async () => {
    findUnique.mockResolvedValueOnce({ role: 'moderator' });
    const { context, request } = contextFor('moderate', { id: 'm1', email: 'm@x.dev' });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(findUnique).toHaveBeenCalledWith({ where: { id: 'm1' }, select: { role: true } });
    expect(request.user?.role).toBe('moderator');
  });

  it('lets an admin through', async () => {
    findUnique.mockResolvedValueOnce({ role: 'admin' });
    const { context } = contextFor('moderate', { id: 'a1', email: 'a@x.dev' });
    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  it('reads the role from the database, so a demoted account is refused at once', async () => {
    findUnique.mockResolvedValueOnce({ role: 'user' });
    const { context } = contextFor('moderate', { id: 'm1', email: 'm@x.dev' });
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('refuses when the account no longer exists or there is no signed-in user', async () => {
    findUnique.mockResolvedValueOnce(null);
    await expect(
      guard.canActivate(contextFor('moderate', { id: 'gone', email: 'g@x.dev' }).context),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      guard.canActivate(contextFor('moderate', undefined).context),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('leaves routes without @Roles() alone', async () => {
    const { context } = contextFor('open', { id: 'u1', email: 'u@x.dev' });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(findUnique).not.toHaveBeenCalled();
  });
});

describe('ModerationController access', () => {
  it('requires a signed-in moderator or admin on every route', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, ModerationController)).toEqual([
      JwtAuthGuard,
      RolesGuard,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, ModerationController)).toEqual(['moderator', 'admin']);
  });
});
