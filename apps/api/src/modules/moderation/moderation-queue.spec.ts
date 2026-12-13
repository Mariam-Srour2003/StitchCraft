import { BadRequestException } from '@nestjs/common';

import {
  buildModerationQueueQuery,
  decodeModerationCursor,
  encodeModerationCursor,
} from './moderation-queue';

describe('moderation queue query', () => {
  it('lists patterns with open reports, oldest report first, one extra row', () => {
    const query = buildModerationQueueQuery({ limit: 20 });
    expect(query.where).toEqual({ status: 'open' });
    expect(query.by).toEqual(['patternId']);
    expect(query.orderBy).toEqual([{ _min: { createdAt: 'asc' } }, { patternId: 'asc' }]);
    expect(query.take).toBe(21);
    expect('having' in query).toBe(false);
  });

  it('continues strictly after the cursor, using the pattern id to break ties', () => {
    const cursor = encodeModerationCursor({ at: '2026-12-01T10:00:00.000Z', id: 'p-5' });
    const query = buildModerationQueueQuery({ cursor, limit: 5 });
    const at = new Date('2026-12-01T10:00:00.000Z');
    expect((query as { having?: unknown }).having).toEqual({
      OR: [
        { createdAt: { _min: { gt: at } } },
        { AND: [{ createdAt: { _min: { equals: at } } }, { patternId: { gt: 'p-5' } }] },
      ],
    });
  });

  it('round-trips the cursor and rejects tampered ones', () => {
    const raw = encodeModerationCursor({ at: '2026-12-01T10:00:00.000Z', id: 'p-5' });
    expect(decodeModerationCursor(raw)).toEqual({ at: '2026-12-01T10:00:00.000Z', id: 'p-5' });
    for (const bad of [
      'not-base64-json',
      Buffer.from('{"at":"yesterday","id":"x"}').toString('base64url'),
      Buffer.from('{"at":"2026-12-01T10:00:00Z"}').toString('base64url'),
      Buffer.from(JSON.stringify({ at: '2026-12-01T10:00:00Z', id: 'x'.repeat(65) })).toString(
        'base64url',
      ),
    ]) {
      expect(() => decodeModerationCursor(bad)).toThrow(BadRequestException);
    }
  });
});
