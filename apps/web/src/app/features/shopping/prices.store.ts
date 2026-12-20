import { computed, inject, Injectable, signal } from '@angular/core';

import { readJson, writeJson } from '@app/core/browser/browser-storage';
import { SettingsStore } from '@app/core/settings/settings.store';
import { defaultCurrency, validCurrency } from './shopping-cost';

interface SavedPrices {
  currency?: string;
  prices?: Record<string, number>;
}

const STORAGE_KEY = 'hobbygrid.prices.v1';

/**
 * What a skein, a bag, a pack... costs where the user shops, for the
 * shopping list's cost estimate. Kept in this browser, like the other
 * estimating settings.
 */
@Injectable({ providedIn: 'root' })
export class PricesStore {
  private readonly settings = inject(SettingsStore);
  private readonly saved = signal<SavedPrices>(readJson<SavedPrices>(STORAGE_KEY, {}));

  readonly prices = computed<Record<string, number>>(() => this.saved().prices ?? {});
  readonly currency = computed(
    () => this.saved().currency ?? defaultCurrency(this.settings.shopRegion()),
  );

  /** Sets one unit price; empty or negative clears it. */
  setPrice(key: string, value: number | null): void {
    const prices = { ...this.prices() };
    if (value === null || !Number.isFinite(value) || value < 0) delete prices[key];
    else prices[key] = Math.round(value * 100) / 100;
    this.save({ ...this.saved(), prices });
  }

  /** Sets the currency; returns false (and keeps the old one) for a code that isn't one. */
  setCurrency(code: string): boolean {
    const valid = validCurrency(code);
    if (!valid) return false;
    this.save({ ...this.saved(), currency: valid });
    return true;
  }

  private save(next: SavedPrices): void {
    this.saved.set(next);
    writeJson(STORAGE_KEY, next);
  }
}
