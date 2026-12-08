import { InjectionToken } from '@angular/core';

/** A pattern save that couldn't reach the server, waiting to be sent. */
export interface PendingSave<T = unknown> {
  /** One entry per pattern: a newer save replaces the older one. */
  patternId: string;
  /** Who made it, so it is only ever sent with that person's session. */
  userId: string | null;
  /** The PATCH body, exactly as it would have been sent. */
  body: T;
  /** ms since epoch. */
  savedAt: number;
}

/** Where pending saves are kept between visits. */
export interface PendingSaveStore {
  put(save: PendingSave): Promise<void>;
  get(patternId: string): Promise<PendingSave | undefined>;
  all(): Promise<PendingSave[]>;
  delete(patternId: string): Promise<void>;
}

/** Used when IndexedDB isn't available (tests, blocked site data): lasts until the tab closes. */
export class MemoryPendingSaveStore implements PendingSaveStore {
  private readonly saves = new Map<string, PendingSave>();

  async put(save: PendingSave): Promise<void> {
    this.saves.set(save.patternId, save);
  }

  async get(patternId: string): Promise<PendingSave | undefined> {
    return this.saves.get(patternId);
  }

  async all(): Promise<PendingSave[]> {
    return [...this.saves.values()];
  }

  async delete(patternId: string): Promise<void> {
    this.saves.delete(patternId);
  }
}

const DB_NAME = 'hobbygrid-offline';
const STORE = 'pattern-saves';

function promisify<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Pending saves in IndexedDB, so progress marked offline survives closing the app. */
export class IndexedDbPendingSaveStore implements PendingSaveStore {
  private db: Promise<IDBDatabase> | null = null;

  constructor(private readonly idb: IDBFactory) {}

  async put(save: PendingSave): Promise<void> {
    await this.run('readwrite', (store) => store.put(save));
  }

  async get(patternId: string): Promise<PendingSave | undefined> {
    return this.run('readonly', (store) => store.get(patternId) as IDBRequest<PendingSave>);
  }

  async all(): Promise<PendingSave[]> {
    return this.run('readonly', (store) => store.getAll() as IDBRequest<PendingSave[]>);
  }

  async delete(patternId: string): Promise<void> {
    await this.run('readwrite', (store) => store.delete(patternId));
  }

  private open(): Promise<IDBDatabase> {
    this.db ??= new Promise((resolve, reject) => {
      const request = this.idb.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(STORE, { keyPath: 'patternId' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        this.db = null;
        reject(request.error);
      };
    });
    return this.db;
  }

  private async run<T>(
    mode: IDBTransactionMode,
    action: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> {
    const db = await this.open();
    return promisify(action(db.transaction(STORE, mode).objectStore(STORE)));
  }
}

export const PENDING_SAVE_STORE = new InjectionToken<PendingSaveStore>('PENDING_SAVE_STORE', {
  providedIn: 'root',
  factory: () =>
    globalThis.indexedDB
      ? new IndexedDbPendingSaveStore(globalThis.indexedDB)
      : new MemoryPendingSaveStore(),
});
