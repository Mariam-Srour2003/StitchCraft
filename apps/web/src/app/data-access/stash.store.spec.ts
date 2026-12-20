import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { AuthStore } from '@app/core/auth/auth.store';

import type { StashEntry } from '@hobbygrid/types';

import { FakeStashApi } from './stash-api.fake';
import { StashApiService } from './stash-api.service';
import { compareDmcCodes, parseThreadList, StashStore } from './stash.store';

describe('parseThreadList', () => {
  it('reads codes with optional quantities in several formats', () => {
    expect(parseThreadList('310, 321 x2\n666:3; B5200 1.5\nwhite')).toEqual([
      { code: '310', skeins: 1 },
      { code: '321', skeins: 2 },
      { code: '666', skeins: 3 },
      { code: 'B5200', skeins: 1.5 },
      { code: 'white', skeins: 1 },
    ]);
  });
});

describe('compareDmcCodes', () => {
  it('sorts numerically, then named codes', () => {
    expect(['White', '3865', '310', 'B5200', '26'].sort(compareDmcCodes)).toEqual([
      '26',
      '310',
      '3865',
      'B5200',
      'White',
    ]);
  });
});

describe('StashStore', () => {
  const user = signal<{ id: string } | null>(null);
  let api: FakeStashApi;

  const create = async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthStore, useValue: { currentUser: user } },
        { provide: StashApiService, useValue: api },
      ],
    });
    const store = TestBed.inject(StashStore);
    TestBed.flushEffects();
    await settle();
    return store;
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  const beads = (quantity: number): StashEntry => ({
    kind: 'bead',
    key: 'Hama Midi H18',
    label: 'Hama Midi H18 Black',
    hex: '#000000',
    quantity,
  });

  beforeEach(() => {
    localStorage.clear();
    api = new FakeStashApi();
    user.set(null);
  });

  describe('as a guest', () => {
    it('adds threads, accumulates skeins and keeps them in this browser', async () => {
      const store = await create();
      expect(store.add('310')).toBe(true);
      store.add('310', 2);
      expect(store.quantity('310')).toBe(3);
      expect((await create()).quantity('310')).toBe(3);
      expect(api.calls).toEqual([]);
    });

    it('rejects unknown codes and normalizes case', async () => {
      const store = await create();
      expect(store.add('99999')).toBe(false);
      expect(store.add('white')).toBe(true);
      expect(store.codes()).toEqual(['White']);
    });

    it('imports a pasted list and reports unknown codes', async () => {
      const store = await create();
      const result = store.importText('310 x2, 321, nope');
      expect(result).toEqual({ added: 2, unknown: ['nope'] });
      expect(store.totalSkeins()).toBe(3);
    });

    it('sets, removes and exports every material as CSV', async () => {
      const store = await create();
      store.set('321', 1.3); // rounds to the nearest half skein
      expect(store.quantity('321')).toBe(1.5);
      store.addEntries([beads(2)]);
      expect(store.owned('bead', 'Hama Midi H18')).toBe(2);
      const csv = store.toCsv();
      expect(csv).toContain('thread,"321","321 Red",');
      expect(csv).toContain('bead,"Hama Midi H18","Hama Midi H18 Black",#000000,2,');
      store.remove('321');
      expect(store.items()).toEqual([]);
      store.setEntry(beads(0));
      expect(store.entries()).toEqual([]);
    });

    it('reads the first stash format (code to skeins) once', async () => {
      localStorage.setItem('hobbygrid.stash.v1.guest', JSON.stringify({ '310': 2, nope: 1 }));
      const store = await create();
      expect(store.quantity('310')).toBe(2);
      store.clear();
      expect((await create()).quantity('310')).toBe(0);
    });
  });

  describe('signed in', () => {
    beforeEach(() => user.set({ id: 'u1' }));

    it('loads the account stash and saves each change to it', async () => {
      api.saved.set('bead|Hama Midi H18', beads(3));
      const store = await create();
      expect(store.owned('bead', 'Hama Midi H18')).toBe(3);

      store.add('310', 2);
      await settle();
      expect(api.saved.get('thread|310')?.quantity).toBe(2);
      expect(store.syncState()).toBe('synced');

      store.removeEntry('bead', 'Hama Midi H18');
      await settle();
      expect(api.saved.has('bead|Hama Midi H18')).toBe(false);
    });

    it('adds a guest stash and the first-format stash to the account once', async () => {
      localStorage.setItem(
        'hobbygrid.stash.v2.guest',
        JSON.stringify([{ ...beads(1), kind: 'bead' }]),
      );
      localStorage.setItem('hobbygrid.stash.v1.u1', JSON.stringify({ '321': 1 }));
      api.saved.set('bead|Hama Midi H18', beads(2));

      const store = await create();
      expect(store.owned('bead', 'Hama Midi H18')).toBe(3);
      expect(store.quantity('321')).toBe(1);

      // Signing in again doesn't add them twice.
      const again = await create();
      expect(again.owned('bead', 'Hama Midi H18')).toBe(3);
    });

    it('keeps changes made offline and sends them next time', async () => {
      const store = await create();
      api.offline = true;
      store.set('310', 4);
      await settle();
      expect(store.syncState()).toBe('offline');
      expect(store.quantity('310')).toBe(4);
      expect(api.saved.size).toBe(0);

      api.offline = false;
      const later = await create();
      expect(api.saved.get('thread|310')?.quantity).toBe(4);
      expect(later.quantity('310')).toBe(4);
      expect(later.syncState()).toBe('synced');
    });

    it('keeps one account apart from another', async () => {
      const store = await create();
      store.add('310', 1);
      await settle();
      user.set({ id: 'u2' });
      api = new FakeStashApi();
      expect((await create()).quantity('310')).toBe(0);
    });
  });
});
