import { computed, Injectable, signal } from '@angular/core';

import { regionFromLocale, SHOP_REGIONS, type ShopRegion } from '@hobbygrid/color';
import type { SyncedSettings } from '@hobbygrid/types';

import { readJson, writeJson } from '@app/core/browser/browser-storage';

export type CanvasThemePreference = 'auto' | 'light' | 'dark';

export interface UserSettings {
  /** Default Aida count for new cross-stitch patterns and calculators. */
  fabricCount: number;
  /** Default drill size for new diamond patterns. */
  drillSizeMm: number;
  /** Strands used for skein estimates; 'auto' picks the usual number for the fabric. */
  strands: 'auto' | 1 | 2 | 3;
  /** Personal stitching speed, for time estimates. */
  stitchesPerHour: number;
  canvasTheme: CanvasThemePreference;
  /** Which shops "where to buy" links search; 'auto' guesses from the browser's locale. */
  shopRegion: ShopRegion | 'auto';
}

export const DEFAULT_SETTINGS: UserSettings = {
  fabricCount: 14,
  drillSizeMm: 2.8,
  strands: 'auto',
  stitchesPerHour: 80,
  canvasTheme: 'auto',
  shopRegion: 'auto',
};

/** The browser's locale, e.g. "en-GB"; undefined outside a browser. */
export function browserLocale(): string | undefined {
  return globalThis.navigator?.languages?.[0] ?? globalThis.navigator?.language;
}

const STORAGE_KEY = 'hobbygrid.settings.v1';
/** True while this browser has changes the account hasn't saved yet. */
const UNSYNCED_KEY = 'hobbygrid.settings.unsynced';

/**
 * Preferences. Saved in the browser; the stitching defaults (see
 * `SyncedSettings`) also follow a signed-in user between devices, through
 * `SettingsSyncService`. The canvas theme stays with each browser.
 */
@Injectable({ providedIn: 'root' })
export class SettingsStore {
  private readonly state = signal<UserSettings>({
    ...DEFAULT_SETTINGS,
    ...readJson<Partial<UserSettings>>(STORAGE_KEY, {}),
  });

  private readonly unsyncedState = signal(readJson<boolean>(UNSYNCED_KEY, false));
  /** Counts changes made here, so the sync service can send each one. */
  private readonly revisionState = signal(0);

  readonly settings = this.state.asReadonly();
  /** Changed on this device since the account last saved them. */
  readonly unsynced = this.unsyncedState.asReadonly();
  readonly revision = this.revisionState.asReadonly();
  readonly fabricCount = computed(() => this.state().fabricCount);
  readonly drillSizeMm = computed(() => this.state().drillSizeMm);
  readonly stitchesPerHour = computed(() => this.state().stitchesPerHour);
  readonly canvasTheme = computed(() => this.state().canvasTheme);
  /** Region guessed from the browser, used while the setting is 'auto'. */
  readonly detectedShopRegion = regionFromLocale(browserLocale());
  /** The region "where to buy" links are for. */
  readonly shopRegion = computed<ShopRegion>(() => {
    const region = this.state().shopRegion;
    return region === 'auto' ? this.detectedShopRegion : region;
  });
  /** Strands to pass to estimators: undefined means "use the fabric's usual default". */
  readonly strands = computed(() => {
    const strands = this.state().strands;
    return strands === 'auto' ? undefined : strands;
  });

  update(patch: Partial<UserSettings>): void {
    const before = JSON.stringify(this.synced());
    this.state.update((current) => sanitize({ ...current, ...patch }));
    this.changedHere(before);
  }

  reset(): void {
    const before = JSON.stringify(this.synced());
    this.state.set({ ...DEFAULT_SETTINGS });
    this.changedHere(before);
  }

  /** The part that follows the user between devices. */
  synced(): SyncedSettings {
    const { fabricCount, drillSizeMm, strands, stitchesPerHour, shopRegion } = this.state();
    return { fabricCount, drillSizeMm, strands, stitchesPerHour, shopRegion };
  }

  /** Takes the account's settings; this browser's display choices stay. */
  applySaved(saved: SyncedSettings): void {
    this.state.update((current) =>
      sanitize({
        ...current,
        ...saved,
        shopRegion: saved.shopRegion as UserSettings['shopRegion'],
      }),
    );
    writeJson(STORAGE_KEY, this.state());
    this.markSynced();
  }

  /** The account now has this browser's settings. */
  markSynced(): void {
    this.unsyncedState.set(false);
    writeJson(UNSYNCED_KEY, false);
  }

  /** Saves locally; marks a change for the account only if a synced setting moved. */
  private changedHere(syncedBefore: string): void {
    writeJson(STORAGE_KEY, this.state());
    if (JSON.stringify(this.synced()) === syncedBefore) return;
    this.unsyncedState.set(true);
    writeJson(UNSYNCED_KEY, true);
    this.revisionState.update((n) => n + 1);
  }
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function sanitize(settings: UserSettings): UserSettings {
  const strandsOk = settings.strands === 'auto' || [1, 2, 3].includes(Number(settings.strands));
  return {
    fabricCount: clampNumber(settings.fabricCount, 6, 40, DEFAULT_SETTINGS.fabricCount),
    drillSizeMm: clampNumber(settings.drillSizeMm, 1, 6, DEFAULT_SETTINGS.drillSizeMm),
    strands: strandsOk
      ? settings.strands === 'auto'
        ? 'auto'
        : (Number(settings.strands) as 1 | 2 | 3)
      : 'auto',
    stitchesPerHour: clampNumber(
      settings.stitchesPerHour,
      1,
      1000,
      DEFAULT_SETTINGS.stitchesPerHour,
    ),
    canvasTheme: ['auto', 'light', 'dark'].includes(settings.canvasTheme)
      ? settings.canvasTheme
      : 'auto',
    shopRegion: SHOP_REGIONS.includes(settings.shopRegion as ShopRegion)
      ? settings.shopRegion
      : 'auto',
  };
}
