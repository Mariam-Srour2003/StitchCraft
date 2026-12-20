import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import type { MergeStashRequest, StashEntry, StashKind } from '@hobbygrid/types';

import { ApiClient } from '@app/core/api/api-client.service';

/** The signed-in user's stash on the server (#62). */
@Injectable({ providedIn: 'root' })
export class StashApiService {
  private readonly api = inject(ApiClient);

  list(): Observable<StashEntry[]> {
    return this.api.get<StashEntry[]>('/stash');
  }

  /** Sets one item; a quantity of 0 removes it. */
  upsert(entry: StashEntry): Observable<StashEntry | null> {
    return this.api.put<StashEntry | null>('/stash/entries', entry);
  }

  /** Adds quantities to the saved stash; answers all of it. */
  merge(entries: readonly StashEntry[]): Observable<StashEntry[]> {
    return this.api.post<StashEntry[]>('/stash/merge', {
      entries: [...entries],
    } satisfies MergeStashRequest);
  }

  remove(kind: StashKind, key: string): Observable<void> {
    const query = new URLSearchParams({ kind, key }).toString();
    return this.api.delete<void>(`/stash/entries?${query}`);
  }

  clear(): Observable<void> {
    return this.api.delete<void>('/stash');
  }
}
