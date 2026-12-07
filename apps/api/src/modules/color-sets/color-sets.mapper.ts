import type { ColorSet as PrismaColorSet } from '@prisma/client';

import type { ColorSet, ColorSetColor } from '@hobbygrid/types';

export function toColorSetDto(set: PrismaColorSet): ColorSet {
  return {
    id: set.id,
    userId: set.userId,
    name: set.name,
    ...(set.craftHint ? { craftHint: set.craftHint } : {}),
    colors: set.colors as unknown as ColorSetColor[],
    createdAt: set.createdAt.toISOString(),
    updatedAt: set.updatedAt.toISOString(),
  };
}
