/**
 * A project journal entry: what was worked on, for how long, with an
 * optional progress photo. Dated, newest first.
 */
export interface JournalEntry {
  id: string;
  projectId: string;
  /** When the work happened (defaults to when the entry was written). */
  workedOn: string;
  note: string;
  /** Time spent, in minutes; null when not recorded. */
  minutes: number | null;
  /** A signed, expiring link to the photo; null when there is none. */
  photoUrl: string | null;
  createdAt: string;
}

export interface ProjectJournal {
  entries: JournalEntry[];
  /** Every entry's minutes added up. */
  totalMinutes: number;
}

export const JOURNAL_LIMITS = {
  noteLength: 2000,
  /** One entry records at most a day of work. */
  maxMinutes: 24 * 60,
  entriesPerProject: 1000,
  photoBytes: 15 * 1024 * 1024,
  /** Photos are stored at most this many pixels on their longer side. */
  photoMaxSide: 1600,
} as const;

/** "2 h 15 min", "45 min", "0 min". */
export function formatMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}
