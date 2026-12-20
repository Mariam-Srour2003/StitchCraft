import { BadRequestException, Injectable } from '@nestjs/common';

import {
  normalizeStashQuantity,
  STASH_LIMITS,
  StashEntry,
  stashId,
  StashKind,
} from '@hobbygrid/types';

import { PrismaService } from '../../prisma/prisma.service';
import { MergeStashDto, StashEntryDto, StashEntryRefDto } from './dto/stash-entry.dto';

type StashRow = {
  kind: string;
  key: string;
  label: string;
  hex: string;
  quantity: number;
  unit: string | null;
};

function toEntry(row: StashRow): StashEntry {
  return {
    kind: row.kind as StashKind,
    key: row.key,
    label: row.label,
    hex: row.hex.toUpperCase(),
    quantity: row.quantity,
    unit: row.unit,
  };
}

/** What a user owns, for every craft (#62). */
@Injectable()
export class StashService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string): Promise<StashEntry[]> {
    const rows: StashRow[] = await this.prisma.stashEntry.findMany({
      where: { userId },
      orderBy: [{ kind: 'asc' }, { key: 'asc' }],
    });
    return rows.map(toEntry);
  }

  /** Sets one entry; a quantity of 0 removes it. Returns the entry, or null when removed. */
  async upsert(userId: string, dto: StashEntryDto): Promise<StashEntry | null> {
    const quantity = normalizeStashQuantity(dto.quantity);
    const where = { userId_kind_key: { userId, kind: dto.kind, key: dto.key } };
    if (quantity === 0) {
      await this.prisma.stashEntry.deleteMany({ where: { userId, kind: dto.kind, key: dto.key } });
      return null;
    }
    const existing = await this.prisma.stashEntry.findUnique({ where });
    if (!existing) await this.assertRoom(userId, 1);
    const data = {
      label: dto.label,
      hex: dto.hex.toUpperCase(),
      quantity,
      unit: dto.unit ?? null,
    };
    const row = await this.prisma.stashEntry.upsert({
      where,
      create: { userId, kind: dto.kind, key: dto.key, ...data },
      update: data,
    });
    return toEntry(row);
  }

  /**
   * Adds these quantities to what is saved (new items are created), in one
   * transaction. Entries naming the same item are added together first.
   */
  async merge(userId: string, dto: MergeStashDto): Promise<StashEntry[]> {
    const incoming = new Map<string, StashEntryDto>();
    for (const entry of dto.entries) {
      const id = stashId(entry.kind, entry.key);
      const seen = incoming.get(id);
      incoming.set(id, seen ? { ...entry, quantity: seen.quantity + entry.quantity } : entry);
    }
    const existing: StashRow[] = await this.prisma.stashEntry.findMany({ where: { userId } });
    const byId = new Map<string, StashRow>(
      existing.map((row) => [stashId(row.kind as StashKind, row.key), row]),
    );
    const added = [...incoming.keys()].filter(
      (id) => !byId.has(id) && normalizeStashQuantity(incoming.get(id)!.quantity) > 0,
    ).length;
    if (existing.length + added > STASH_LIMITS.entries) {
      throw new BadRequestException(`A stash holds at most ${STASH_LIMITS.entries} items`);
    }
    await this.prisma.$transaction(
      [...incoming.entries()].flatMap(([id, entry]) => {
        const current = byId.get(id);
        const quantity = normalizeStashQuantity((current?.quantity ?? 0) + entry.quantity);
        if (quantity === 0) return [];
        const data = {
          label: entry.label,
          hex: entry.hex.toUpperCase(),
          quantity,
          unit: entry.unit ?? current?.unit ?? null,
        };
        return [
          this.prisma.stashEntry.upsert({
            where: { userId_kind_key: { userId, kind: entry.kind, key: entry.key } },
            create: { userId, kind: entry.kind, key: entry.key, ...data },
            update: data,
          }),
        ];
      }),
    );
    return this.list(userId);
  }

  async remove(userId: string, ref: StashEntryRefDto): Promise<void> {
    await this.prisma.stashEntry.deleteMany({ where: { userId, kind: ref.kind, key: ref.key } });
  }

  async clear(userId: string): Promise<void> {
    await this.prisma.stashEntry.deleteMany({ where: { userId } });
  }

  private async assertRoom(userId: string, adding: number): Promise<void> {
    const count = await this.prisma.stashEntry.count({ where: { userId } });
    if (count + adding > STASH_LIMITS.entries) {
      throw new BadRequestException(`A stash holds at most ${STASH_LIMITS.entries} items`);
    }
  }
}
