import type { Observable } from 'rxjs';
import { of, throwError } from 'rxjs';

import type { StashEntry, StashKind } from '@hobbygrid/types';
import { normalizeStashQuantity, stashId } from '@hobbygrid/types';

import type { StashApiService } from './stash-api.service';

/**
 * An in-memory stand-in for the stash API, behaving like the server: for
 * specs, and nothing else imports it. Set `offline` to make every call fail.
 */
export class FakeStashApi implements Pick<
  StashApiService,
  'list' | 'upsert' | 'merge' | 'remove' | 'clear'
> {
  readonly saved = new Map<string, StashEntry>();
  offline = false;
  calls: string[] = [];

  list(): Observable<StashEntry[]> {
    return this.answer('list', () => [...this.saved.values()]);
  }

  upsert(entry: StashEntry): Observable<StashEntry | null> {
    return this.answer('upsert', () => {
      const quantity = normalizeStashQuantity(entry.quantity);
      const id = stashId(entry.kind, entry.key);
      if (quantity === 0) {
        this.saved.delete(id);
        return null;
      }
      const next = { ...entry, quantity, unit: entry.unit ?? null };
      this.saved.set(id, next);
      return next;
    });
  }

  merge(entries: readonly StashEntry[]): Observable<StashEntry[]> {
    return this.answer('merge', () => {
      for (const e of entries) {
        const id = stashId(e.kind, e.key);
        const quantity = normalizeStashQuantity((this.saved.get(id)?.quantity ?? 0) + e.quantity);
        if (quantity > 0) this.saved.set(id, { ...e, quantity, unit: e.unit ?? null });
      }
      return [...this.saved.values()];
    });
  }

  remove(kind: StashKind, key: string): Observable<void> {
    return this.answer('remove', () => {
      this.saved.delete(stashId(kind, key));
    });
  }

  clear(): Observable<void> {
    return this.answer('clear', () => this.saved.clear());
  }

  private answer<T>(call: string, run: () => T): Observable<T> {
    this.calls.push(call);
    if (this.offline) return throwError(() => new Error('offline'));
    return of(run());
  }
}
