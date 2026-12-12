import { TestBed } from '@angular/core/testing';

import { MemoryPendingSaveStore, PENDING_SAVE_STORE } from './pending-saves';

describe('MemoryPendingSaveStore', () => {
  it('keeps one save per pattern', async () => {
    const store = new MemoryPendingSaveStore();
    await store.put({ patternId: 'p1', userId: null, body: 1, savedAt: 1 });
    await store.put({ patternId: 'p1', userId: null, body: 2, savedAt: 2 });
    await store.put({ patternId: 'p2', userId: null, body: 3, savedAt: 3 });
    expect((await store.get('p1'))?.body).toBe(2);
    expect(await store.all()).toHaveLength(2);
    await store.delete('p1');
    expect(await store.get('p1')).toBeUndefined();
  });

  it('is what the app falls back to without IndexedDB', () => {
    expect(TestBed.inject(PENDING_SAVE_STORE)).toBeInstanceOf(MemoryPendingSaveStore);
  });
});
