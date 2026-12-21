/**
 * Dates for challenges and stitch-alongs are stored and sent as UTC ISO
 * strings. Screens show them in the viewer's own time zone (DatePipe does
 * that by default) and the forms use `<input type="datetime-local">`, whose
 * value is a wall-clock time with no zone: these helpers convert between
 * the two using the browser's zone.
 */

const pad = (n: number) => String(n).padStart(2, '0');

/** `2026-12-10T14:30` in the viewer's zone, for a datetime-local input. */
export function toLocalInputValue(iso: string | Date): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The UTC ISO instant for a datetime-local value read in the viewer's zone; null if empty or invalid. */
export function fromLocalInputValue(value: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m.map(Number);
  const date = new Date(y, mo - 1, d, h, mi, s || 0, 0);
  // Reject values the Date constructor rolled over (e.g. 31 February).
  if (date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
  return date.toISOString();
}

/** The viewer's time zone name for form hints, e.g. "Europe/Berlin". */
export function localTimeZoneName(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'your local time';
  } catch {
    return 'your local time';
  }
}

/**
 * `count` unlock dates starting at `first` (UTC ISO), `intervalDays` apart
 * in the viewer's calendar, so a weekly schedule keeps its wall-clock time
 * across a daylight-saving change.
 */
export function evenSchedule(first: string, count: number, intervalDays: number): string[] {
  const start = new Date(first);
  if (Number.isNaN(start.getTime()) || count < 1) return [];
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(start);
    d.setDate(d.getDate() + i * intervalDays);
    return d.toISOString();
  });
}

/** Writes one part of a countdown: 3 and 'd' gives "3d" in English. */
export type CountdownUnit = (value: string, unit: 'd' | 'h' | 'm' | 's') => string;

const ENGLISH_UNIT: CountdownUnit = (value, unit) => `${value}${unit}`;

/**
 * "3d 4h", "4h 05m", "5m 09s", "9s"; `now` at or below zero. Other
 * languages pass their own unit writer and word for now.
 */
export function formatCountdown(
  ms: number,
  unit: CountdownUnit = ENGLISH_UNIT,
  now = 'now',
): string {
  if (ms <= 0) return now;
  const total = Math.ceil(ms / 1000);
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  const seconds = total % 60;
  if (days > 0) return `${unit(String(days), 'd')} ${unit(String(hours), 'h')}`;
  if (hours > 0) return `${unit(String(hours), 'h')} ${unit(pad(minutes), 'm')}`;
  if (minutes > 0) return `${unit(String(minutes), 'm')} ${unit(pad(seconds), 's')}`;
  return unit(String(seconds), 's');
}
