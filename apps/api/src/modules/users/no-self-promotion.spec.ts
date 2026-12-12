import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { getMetadataStorage } from 'class-validator';

import { LoginDto } from '../auth/dto/login.dto';
import { RefreshTokenDto } from '../auth/dto/refresh-token.dto';
import { RegisterDto } from '../auth/dto/register.dto';
import { toUserDto } from './users.mapper';

/**
 * Roles are granted outside the API (SQL or ADMIN_EMAILS at start-up). These
 * tests pin that no body a user can send carries a role through: the
 * account DTOs declare no `role`, and the global ValidationPipe settings
 * (whitelist + forbidNonWhitelisted, as in main.ts) reject one.
 */
describe('no self-promotion through account DTOs', () => {
  const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });

  it('no account DTO declares a role', () => {
    for (const dto of [RegisterDto, LoginDto, RefreshTokenDto]) {
      const properties = getMetadataStorage()
        .getTargetValidationMetadatas(dto, '', true, false)
        .map((m) => m.propertyName);
      expect(properties).not.toContain('role');
    }
  });

  it('rejects a registration that tries to set a role', async () => {
    await expect(
      pipe.transform(
        { email: 'a@b.dev', password: 'password123', name: 'Ada', role: 'admin' },
        { type: 'body', metatype: RegisterDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accepts the same registration without one', async () => {
    await expect(
      pipe.transform(
        { email: 'a@b.dev', password: 'password123', name: 'Ada' },
        { type: 'body', metatype: RegisterDto },
      ),
    ).resolves.toBeInstanceOf(RegisterDto);
  });

  it('the current-user DTO exposes the role read-only', () => {
    expect(
      toUserDto({
        id: 'u1',
        email: 'a@b.dev',
        name: 'Ada',
        role: 'moderator',
        passwordHash: 'secret',
        refreshTokenHash: 'secret',
        createdAt: new Date('2026-01-01'),
        updatedAt: new Date('2026-01-01'),
      } as Parameters<typeof toUserDto>[0]),
    ).toEqual({
      id: 'u1',
      email: 'a@b.dev',
      name: 'Ada',
      role: 'moderator',
      createdAt: '2026-01-01T00:00:00.000Z',
    });
  });
});
