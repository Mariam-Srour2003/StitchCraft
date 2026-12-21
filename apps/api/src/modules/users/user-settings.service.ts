import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import type { SavedSettings, SyncedSettings } from '@hobbygrid/types';

import { PrismaService } from '../../prisma/prisma.service';
import type { SyncedSettingsDto } from './dto/settings.dto';

/**
 * Stitching defaults saved on the account. The last save wins: the app sends
 * its settings whenever they change, and on sign-in either sends changes made
 * on this device or takes the account's.
 */
@Injectable()
export class UserSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async get(userId: string): Promise<SavedSettings | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { settings: true, settingsUpdatedAt: true },
    });
    if (!user?.settings || !user.settingsUpdatedAt) return null;
    return {
      settings: user.settings as unknown as SyncedSettings,
      updatedAt: user.settingsUpdatedAt.toISOString(),
    };
  }

  async save(userId: string, dto: SyncedSettingsDto): Promise<SavedSettings> {
    // Only the known fields are stored, whatever else the body carried.
    const settings: SyncedSettings = {
      fabricCount: dto.fabricCount,
      drillSizeMm: dto.drillSizeMm,
      strands: dto.strands,
      stitchesPerHour: dto.stitchesPerHour,
      shopRegion: dto.shopRegion,
    };
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        settings: settings as unknown as Prisma.InputJsonValue,
        settingsUpdatedAt: new Date(),
      },
      select: { settingsUpdatedAt: true },
    });
    return { settings, updatedAt: updated.settingsUpdatedAt!.toISOString() };
  }
}
