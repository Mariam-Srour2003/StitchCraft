/**
 * The settings that follow a signed-in user between devices: stitching and
 * estimating defaults. Display choices (canvas theme, language, beginner
 * mode) stay with each browser, since a phone and a laptop often want
 * different ones.
 */
export interface SyncedSettings {
  /** Default Aida count, 6-40. */
  fabricCount: number;
  /** Default diamond drill size in mm, 1-6. */
  drillSizeMm: number;
  /** Strands for skein estimates; 'auto' uses the fabric's usual number. */
  strands: 'auto' | 1 | 2 | 3;
  /** Stitching pace for time estimates, 1-1000. */
  stitchesPerHour: number;
  /** Shop region for "where to buy" links ('US', 'UK', 'EU', 'Worldwide'), or 'auto'. */
  shopRegion: string;
}

/** Settings as saved on the account, with when they last changed (ISO time). */
export interface SavedSettings {
  settings: SyncedSettings;
  updatedAt: string;
}
