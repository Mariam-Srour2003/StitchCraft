import type { PrismaService } from '../../prisma/prisma.service';
import { UserSettingsService } from './user-settings.service';

describe('UserSettingsService', () => {
  const settings = {
    fabricCount: 18,
    drillSizeMm: 2.8,
    strands: 'auto' as const,
    stitchesPerHour: 60,
    shopRegion: 'auto',
  };

  function make(user: { settings: unknown; settingsUpdatedAt: Date | null } | null) {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue(user),
        update: jest
          .fn()
          .mockResolvedValue({ settingsUpdatedAt: new Date('2026-12-21T09:00:00Z') }),
      },
    };
    return { prisma, service: new UserSettingsService(prisma as unknown as PrismaService) };
  }

  it('answers null before the first save', async () => {
    const { service } = make({ settings: null, settingsUpdatedAt: null });
    expect(await service.get('u1')).toBeNull();
  });

  it('answers the saved settings with their time', async () => {
    const { service } = make({ settings, settingsUpdatedAt: new Date('2026-12-20T10:00:00Z') });
    expect(await service.get('u1')).toEqual({
      settings,
      updatedAt: '2026-12-20T10:00:00.000Z',
    });
  });

  it('stores only the known fields and stamps the time', async () => {
    const { prisma, service } = make(null);
    const saved = await service.save('u1', { ...settings, extra: 'x' } as never);
    expect(saved).toEqual({ settings, updatedAt: '2026-12-21T09:00:00.000Z' });
    const data = prisma.user.update.mock.calls[0][0].data;
    expect(data.settings).toEqual(settings);
    expect(data.settingsUpdatedAt).toBeInstanceOf(Date);
  });
});
