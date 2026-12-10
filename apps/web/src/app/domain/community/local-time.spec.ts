import {
  evenSchedule,
  formatCountdown,
  fromLocalInputValue,
  toLocalInputValue,
} from './local-time';

describe('local time helpers', () => {
  it('round-trips a datetime-local value through UTC in the viewer’s zone', () => {
    const iso = fromLocalInputValue('2026-12-10T14:30')!;
    expect(new Date(iso).getHours()).toBe(14);
    expect(new Date(iso).getMinutes()).toBe(30);
    expect(toLocalInputValue(iso)).toBe('2026-12-10T14:30');
  });

  it('rejects empty, malformed and impossible values', () => {
    expect(fromLocalInputValue('')).toBeNull();
    expect(fromLocalInputValue('tomorrow')).toBeNull();
    expect(fromLocalInputValue('2027-02-31T10:00')).toBeNull();
    expect(toLocalInputValue('nope')).toBe('');
  });

  it('builds an even schedule that keeps the local wall-clock time', () => {
    const first = fromLocalInputValue('2027-03-20T19:00')!;
    const dates = evenSchedule(first, 3, 7);
    expect(dates.map(toLocalInputValue)).toEqual([
      '2027-03-20T19:00',
      '2027-03-27T19:00',
      '2027-04-03T19:00',
    ]);
    expect(evenSchedule('bad', 3, 7)).toEqual([]);
  });

  it.each([
    [0, 'now'],
    [-5, 'now'],
    [9_000, '9s'],
    [9_001, '10s'],
    [5 * 60_000 + 9_000, '5m 09s'],
    [4 * 3_600_000 + 5 * 60_000, '4h 05m'],
    [3 * 86_400_000 + 4 * 3_600_000, '3d 4h'],
  ])('formats %p ms as %p', (ms, text) => {
    expect(formatCountdown(ms)).toBe(text);
  });
});
