import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { DMC_COLORS, findDmcByCode } from '@hobbygrid/color';
import type { DmcColor, StashEntry, StashKind } from '@hobbygrid/types';
import { normalizeStashQuantity, STASH_KIND_VALUES, stashId } from '@hobbygrid/types';

import { AuthStore } from '@app/core/auth/auth.store';
import { readJson, writeJson } from '@app/core/browser/browser-storage';

import { StashApiService } from './stash-api.service';

/** A DMC thread in the stash, as the threads table shows it. */
export interface StashItem {
  color: DmcColor;
  skeins: number;
}

/** The first stash format: DMC code → skeins, per user. Read once and moved over. */
const LEGACY_KEY_PREFIX = 'hobbygrid.stash.v1.';
/** Every kind of material, as StashEntry[], per user ("guest" when signed out). */
const KEY_PREFIX = 'hobbygrid.stash.v2.';
/** Changes made while signed in that the server hasn't confirmed yet. */
const PENDING_PREFIX = 'hobbygrid.stash.pending.';

/** "310", "B5200" and "white" all match regardless of case. */
function normalizeCode(code: string): string | null {
  const trimmed = code.trim();
  if (!trimmed) return null;
  if (findDmcByCode(trimmed)) return trimmed;
  const match = DMC_COLORS.find((c) => c.code.toLowerCase() === trimmed.toLowerCase());
  return match?.code ?? null;
}

/** Numeric DMC codes in numeric order, then named ones (White, B5200, Ecru...). */
export function compareDmcCodes(a: string, b: string): number {
  const na = Number(a);
  const nb = Number(b);
  if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
  if (Number.isFinite(na)) return -1;
  if (Number.isFinite(nb)) return 1;
  return a.localeCompare(b);
}

export interface ImportResult {
  added: number;
  unknown: string[];
}

/**
 * Parses a pasted thread list: codes separated by commas, spaces or new
 * lines, each optionally followed by a quantity ("310 x2", "321:3",
 * "666 1.5"). Quantity defaults to 1.
 */
export function parseThreadList(text: string): { code: string; skeins: number }[] {
  const items: { code: string; skeins: number }[] = [];
  for (const raw of text.split(/[\n,;]+/)) {
    const line = raw.trim();
    if (!line) continue;
    const match = /^([A-Za-z]*\d*[A-Za-z]*)\s*(?:[x×:*]\s*|\s+)?(\d+(?:\.\d+)?)?$/.exec(line);
    if (match && match[1]) {
      items.push({ code: match[1], skeins: match[2] ? Number(match[2]) : 1 });
    } else {
      for (const token of line.split(/\s+/)) items.push({ code: token, skeins: 1 });
    }
  }
  return items;
}

/** A stash entry for a DMC thread. */
export function threadEntry(color: DmcColor, quantity: number): StashEntry {
  return {
    kind: 'thread',
    key: color.code,
    label: `${color.code} ${color.name}`,
    hex: color.hex.toUpperCase(),
    quantity,
  };
}

/** Reads the first stash format (code → skeins) as entries. */
function legacyEntries(quantities: Record<string, number>): StashEntry[] {
  return Object.entries(quantities).flatMap(([code, skeins]) => {
    const color = findDmcByCode(code);
    const quantity = normalizeStashQuantity(skeins);
    return color && quantity > 0 ? [threadEntry(color, quantity)] : [];
  });
}

function isEntry(value: unknown): value is StashEntry {
  const e = value as StashEntry;
  return (
    !!e &&
    STASH_KIND_VALUES.includes(e.kind) &&
    typeof e.key === 'string' &&
    typeof e.label === 'string' &&
    typeof e.hex === 'string' &&
    typeof e.quantity === 'number'
  );
}

export type StashSyncState = 'local' | 'loading' | 'synced' | 'offline';

/**
 * What you already own, for every craft (#62): floss, drills, fuse beads,
 * seed beads, yarn by the yard or pack, mosaic pieces and quilt fabric.
 *
 * Signed out, it is kept in this browser. Signed in, it is saved to your
 * account: the browser's copy (and anything kept as a guest) is added to it
 * once, and every change is sent to the server as it happens. A change the
 * server doesn't get (offline) is kept here and sent next time.
 */
@Injectable({ providedIn: 'root' })
export class StashStore {
  private readonly auth = inject(AuthStore);
  private readonly api = inject(StashApiService);
  private readonly entriesById = signal<ReadonlyMap<string, StashEntry>>(new Map());
  private userId: string | null = null;
  private loadGeneration = 0;

  /** Where the stash lives right now, for the page to say so. */
  readonly syncState = signal<StashSyncState>('local');

  /** Every entry, by kind then label. */
  readonly entries = computed<StashEntry[]>(() =>
    [...this.entriesById().values()].sort(
      (a, b) =>
        STASH_KIND_VALUES.indexOf(a.kind) - STASH_KIND_VALUES.indexOf(b.kind) ||
        (a.kind === 'thread'
          ? compareDmcCodes(a.key, b.key)
          : a.label.localeCompare(b.label, undefined, { numeric: true })),
    ),
  );

  /** DMC threads, as the threads table shows them. */
  readonly items = computed<StashItem[]>(() =>
    this.entries()
      .filter((e) => e.kind === 'thread')
      .map((e) => ({ color: findDmcByCode(e.key), skeins: e.quantity }))
      .filter((item): item is StashItem => !!item.color),
  );
  readonly codes = computed(() => this.items().map((item) => item.color.code));
  readonly totalSkeins = computed(() => this.items().reduce((sum, item) => sum + item.skeins, 0));

  constructor() {
    effect(() => {
      const userId = this.auth.currentUser()?.id ?? null;
      untracked(() => void this.load(userId));
    });
  }

  /** How much of an item is owned, in its shopping-list unit. */
  owned(kind: StashKind, key: string): number {
    return this.entriesById().get(stashId(kind, key))?.quantity ?? 0;
  }

  /** Skeins of a DMC thread. */
  quantity(code: string): number {
    return this.owned('thread', code);
  }

  /** Sets how much of an item is owned; 0 removes it. */
  setEntry(entry: StashEntry): void {
    const quantity = normalizeStashQuantity(entry.quantity);
    const next = { ...entry, quantity };
    this.apply([next]);
    this.send(next);
  }

  /** Adds to what's owned: new items are created. */
  addEntries(entries: readonly StashEntry[]): void {
    if (entries.length === 0) return;
    const updated = entries.map((e) => ({
      ...e,
      quantity: normalizeStashQuantity(this.owned(e.kind, e.key) + e.quantity),
    }));
    this.apply(updated);
    if (this.userId) {
      const userId = this.userId;
      this.queuePending(updated);
      firstValueFrom(this.api.merge(entries.filter((e) => e.quantity > 0)))
        .then((saved) => {
          if (this.userId !== userId) return;
          this.clearPending(updated);
          this.replaceWithServer(saved);
          this.syncState.set('synced');
        })
        .catch(() => this.syncState.set('offline'));
    } else {
      this.persistLocal();
    }
  }

  removeEntry(kind: StashKind, key: string): void {
    const existing = this.entriesById().get(stashId(kind, key));
    if (!existing) return;
    this.setEntry({ ...existing, quantity: 0 });
  }

  set(code: string, skeins: number): void {
    const normalized = normalizeCode(code);
    const color = normalized ? findDmcByCode(normalized) : null;
    if (!color) return;
    this.setEntry(threadEntry(color, skeins));
  }

  /** Adds skeins to a thread (adding it if new). Returns false for an unknown code. */
  add(code: string, skeins = 1): boolean {
    const normalized = normalizeCode(code);
    const color = normalized ? findDmcByCode(normalized) : null;
    if (!color) return false;
    this.addEntries([threadEntry(color, skeins)]);
    return true;
  }

  remove(code: string): void {
    this.removeEntry('thread', code);
  }

  /** Empties the stash, everywhere it is kept. */
  clear(): void {
    this.entriesById.set(new Map());
    if (this.userId) {
      writeJson(PENDING_PREFIX + this.userId, []);
      firstValueFrom(this.api.clear()).catch(() => this.syncState.set('offline'));
    }
    this.persistLocal();
  }

  importText(text: string): ImportResult {
    const unknown: string[] = [];
    const found: StashEntry[] = [];
    for (const item of parseThreadList(text)) {
      const normalized = normalizeCode(item.code);
      const color = normalized ? findDmcByCode(normalized) : null;
      if (color) found.push(threadEntry(color, item.skeins));
      else unknown.push(item.code);
    }
    this.addEntries(found);
    return { added: found.length, unknown };
  }

  toCsv(): string {
    const quote = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const rows = this.entries().map((e) =>
      [e.kind, quote(e.key), quote(e.label), e.hex, e.quantity, quote(e.unit ?? '')].join(','),
    );
    return ['Kind,Key,Name,Hex,Quantity,Unit', ...rows].join('\r\n') + '\r\n';
  }

  // --- loading and saving ----------------------------------------------------

  private async load(userId: string | null): Promise<void> {
    const generation = ++this.loadGeneration;
    this.userId = userId;
    const local = this.readLocal(userId ?? 'guest');
    this.replace(local);
    if (!userId) {
      this.syncState.set('local');
      return;
    }
    this.syncState.set('loading');
    try {
      // What this browser kept as a guest or before accounts held stashes is
      // added to the account once; changes the server missed are resent.
      const guest = this.readLocal('guest');
      const legacy = legacyEntries(
        readJson<Record<string, number>>(LEGACY_KEY_PREFIX + userId, {}),
      );
      const toMerge = [...guest, ...legacy];
      const pending = readJson<unknown[]>(PENDING_PREFIX + userId, []).filter(isEntry);
      for (const entry of pending) await firstValueFrom(this.api.upsert(entry));
      const saved = toMerge.length
        ? await firstValueFrom(this.api.merge(toMerge))
        : await firstValueFrom(this.api.list());
      if (generation !== this.loadGeneration) return;
      // Resent above; anything still queued was changed while this loaded.
      this.clearPending(pending);
      if (guest.length) writeJson(KEY_PREFIX + 'guest', []);
      if (legacy.length) writeJson(LEGACY_KEY_PREFIX + userId, {});
      this.replaceWithServer(saved);
      this.persistLocal();
      this.syncState.set('synced');
    } catch {
      if (generation === this.loadGeneration) this.syncState.set('offline');
    }
  }

  /** Sends one change to the server, keeping it here if that fails. */
  private send(entry: StashEntry): void {
    if (!this.userId) {
      this.persistLocal();
      return;
    }
    const userId = this.userId;
    this.queuePending([entry]);
    this.persistLocal();
    const request: Promise<unknown> =
      entry.quantity > 0
        ? firstValueFrom(this.api.upsert(entry))
        : firstValueFrom(this.api.remove(entry.kind, entry.key));
    request
      .then(() => {
        if (this.userId !== userId) return;
        this.clearPending([entry]);
        this.syncState.set('synced');
      })
      .catch(() => this.syncState.set('offline'));
  }

  private apply(entries: readonly StashEntry[]): void {
    this.entriesById.update((current) => {
      const next = new Map(current);
      for (const e of entries) {
        const id = stashId(e.kind, e.key);
        if (e.quantity > 0) next.set(id, e);
        else next.delete(id);
      }
      return next;
    });
  }

  private replace(entries: readonly StashEntry[]): void {
    this.entriesById.set(new Map(entries.map((e) => [stashId(e.kind, e.key), e])));
  }

  /**
   * Takes the server's copy, with changes it hasn't confirmed yet laid on
   * top: an edit made while a load or merge was on its way isn't lost.
   */
  private replaceWithServer(saved: readonly StashEntry[]): void {
    this.replace(saved);
    if (this.userId) {
      this.apply(readJson<unknown[]>(PENDING_PREFIX + this.userId, []).filter(isEntry));
    }
    this.persistLocal();
  }

  private readLocal(owner: string): StashEntry[] {
    const saved = readJson<unknown[]>(KEY_PREFIX + owner, []);
    const entries = Array.isArray(saved) ? saved.filter(isEntry) : [];
    if (owner !== 'guest' || entries.length) return entries;
    // A guest's first-format stash moves over the first time it is read.
    const legacy = legacyEntries(readJson<Record<string, number>>(LEGACY_KEY_PREFIX + 'guest', {}));
    if (legacy.length) {
      writeJson(KEY_PREFIX + 'guest', legacy);
      writeJson(LEGACY_KEY_PREFIX + 'guest', {});
    }
    return legacy;
  }

  private persistLocal(): void {
    writeJson(KEY_PREFIX + (this.userId ?? 'guest'), this.entries());
  }

  private queuePending(entries: readonly StashEntry[]): void {
    if (!this.userId) return;
    const key = PENDING_PREFIX + this.userId;
    const pending = new Map(
      readJson<unknown[]>(key, [])
        .filter(isEntry)
        .map((e) => [stashId(e.kind, e.key), e]),
    );
    for (const e of entries) pending.set(stashId(e.kind, e.key), e);
    writeJson(key, [...pending.values()]);
  }

  private clearPending(entries: readonly StashEntry[]): void {
    if (!this.userId) return;
    const key = PENDING_PREFIX + this.userId;
    // Only what was confirmed: a newer change to the same item stays queued.
    const done = new Map(entries.map((e) => [stashId(e.kind, e.key), e.quantity]));
    writeJson(
      key,
      readJson<unknown[]>(key, [])
        .filter(isEntry)
        .filter((e) => done.get(stashId(e.kind, e.key)) !== e.quantity),
    );
  }
}
