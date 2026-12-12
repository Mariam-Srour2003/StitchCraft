import { challengeStatus, compareFavourites } from './challenge.dto';

describe('challengeStatus', () => {
  const start = '2026-12-01T00:00:00.000Z';
  const end = '2026-12-31T00:00:00.000Z';
  const t = (iso: string) => Date.parse(iso);

  it('is upcoming before the start, open from the start, ended from the end', () => {
    expect(challengeStatus(start, end, t('2026-11-30T23:59:59.999Z'))).toBe('upcoming');
    expect(challengeStatus(start, end, t(start))).toBe('open');
    expect(challengeStatus(start, end, t('2026-12-30T23:59:59.999Z'))).toBe('open');
    expect(challengeStatus(start, end, t(end))).toBe('ended');
  });
});

describe('compareFavourites', () => {
  it('ranks by likes, then earliest submission, then id', () => {
    const entries = [
      { id: 'c', likeCount: 5, submittedAt: '2026-12-03T00:00:00Z' },
      { id: 'b', likeCount: 9, submittedAt: '2026-12-05T00:00:00Z' },
      { id: 'a', likeCount: 5, submittedAt: '2026-12-02T00:00:00Z' },
      { id: 'e', likeCount: 5, submittedAt: '2026-12-02T00:00:00Z' },
    ];
    expect([...entries].sort(compareFavourites).map((e) => e.id)).toEqual(['b', 'a', 'e', 'c']);
  });
});
