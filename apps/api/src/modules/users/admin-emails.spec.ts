import type { ConfigService } from '@nestjs/config';

import type { PrismaService } from '../../prisma/prisma.service';
import { AdminEmailsBootstrap, parseAdminEmails } from './admin-emails';

describe('parseAdminEmails', () => {
  it('splits, trims, lower-cases and de-duplicates', () => {
    expect(parseAdminEmails(' Ada@Example.com, bob@example.com ,,ada@example.com')).toEqual([
      'ada@example.com',
      'bob@example.com',
    ]);
  });

  it('ignores empty and malformed values', () => {
    expect(parseAdminEmails(undefined)).toEqual([]);
    expect(parseAdminEmails('')).toEqual([]);
    expect(parseAdminEmails(' , not-an-email ')).toEqual([]);
  });
});

describe('AdminEmailsBootstrap', () => {
  const setup = (value: string | undefined) => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const bootstrap = new AdminEmailsBootstrap(
      { user: { updateMany } } as unknown as PrismaService,
      { get: () => value } as unknown as ConfigService,
    );
    return { bootstrap, updateMany };
  };

  it('promotes existing listed accounts to admin at start-up, matching case-insensitively', async () => {
    const { bootstrap, updateMany } = setup('Ada@Example.com');
    await bootstrap.onApplicationBootstrap();
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        email: { in: ['ada@example.com'], mode: 'insensitive' },
        role: { not: 'admin' },
      },
      data: { role: 'admin' },
    });
  });

  it('does nothing when unset', async () => {
    const { bootstrap, updateMany } = setup(undefined);
    await bootstrap.onApplicationBootstrap();
    expect(updateMany).not.toHaveBeenCalled();
  });
});
