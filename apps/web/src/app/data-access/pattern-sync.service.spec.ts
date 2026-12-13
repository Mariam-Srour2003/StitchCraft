import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import type { Pattern } from '@hobbygrid/types';
import { encodeGrid } from '@hobbygrid/types';

import { rememberSessionUser } from '@app/core/auth/session-user';
import { MemoryPendingSaveStore, PENDING_SAVE_STORE } from '@app/core/offline/pending-saves';

import {
  applyPendingSave,
  isNetworkFailure,
  PatternSyncService,
  shouldRetry,
} from './pattern-sync.service';
import { PatternsApiService } from './patterns-api.service';

const pattern: Pattern = {
  id: 'p1',
  projectId: 'proj',
  name: 'Roses',
  type: 'cross_stitch',
  width: 2,
  height: 1,
  palette: [],
  grid: encodeGrid([[0, 0]]),
  meta: { createdFrom: 'blank', fabricCount: 14 },
  createdAt: '',
  updatedAt: '',
};

const offline = () => throwError(() => new HttpErrorResponse({ status: 0 }));
const httpError = (status: number) => throwError(() => new HttpErrorResponse({ status }));
const progressBody = { meta: { progress: encodeGrid([[1, null]]) } };

describe('pattern sync rules', () => {
  it('recognises an unreachable server', () => {
    expect(isNetworkFailure(new HttpErrorResponse({ status: 0 }))).toBe(true);
    expect(isNetworkFailure(new HttpErrorResponse({ status: 500 }))).toBe(false);
    expect(isNetworkFailure(new Error('x'))).toBe(false);
  });

  it('retries what may clear up and drops what never will', () => {
    for (const status of [0, 401, 408, 429, 500, 503]) {
      expect(shouldRetry(new HttpErrorResponse({ status }))).toBe(true);
    }
    for (const status of [400, 403, 404, 422]) {
      expect(shouldRetry(new HttpErrorResponse({ status }))).toBe(false);
    }
  });

  it('overlays a pending save on the loaded pattern, keeping other meta', () => {
    const merged = applyPendingSave(pattern, progressBody);
    expect(merged.meta.progress).toEqual(progressBody.meta.progress);
    expect(merged.meta.fabricCount).toBe(14);
    expect(merged.name).toBe('Roses');
  });
});

describe('PatternSyncService', () => {
  let api: { update: jest.Mock };
  let store: MemoryPendingSaveStore;
  let sync: PatternSyncService;

  beforeEach(() => {
    localStorage.clear();
    api = { update: jest.fn() };
    store = new MemoryPendingSaveStore();
    TestBed.configureTestingModule({
      providers: [
        { provide: PatternsApiService, useValue: api },
        { provide: PENDING_SAVE_STORE, useValue: store },
      ],
    });
    sync = TestBed.inject(PatternSyncService);
  });

  it('saves straight to the server when online', async () => {
    api.update.mockReturnValueOnce(of(pattern));
    const result = await sync.save('p1', progressBody);
    expect(result).toEqual({ queued: false, pattern });
    expect(await store.all()).toEqual([]);
  });

  it('keeps the save on the device when the server is unreachable', async () => {
    rememberSessionUser({ id: 'u1', email: 'a@b.c', name: 'A', createdAt: '' });
    api.update.mockReturnValueOnce(offline());
    const result = await sync.save('p1', progressBody);
    expect(result).toEqual({ queued: true });
    expect(await store.get('p1')).toMatchObject({
      patternId: 'p1',
      userId: 'u1',
      body: progressBody,
    });
    expect(sync.pendingCount()).toBe(1);
  });

  it('passes real errors on instead of queueing them', async () => {
    api.update.mockReturnValueOnce(httpError(422));
    await expect(sync.save('p1', progressBody)).rejects.toBeInstanceOf(HttpErrorResponse);
    expect(await store.all()).toEqual([]);
  });

  it('keeps only the newest offline save per pattern', async () => {
    api.update.mockReturnValue(offline());
    await sync.save('p1', { name: 'first' });
    await sync.save('p1', { name: 'second' });
    expect(await store.all()).toHaveLength(1);
    expect((await store.get('p1'))?.body).toEqual({ name: 'second' });
  });

  it('a later online save supersedes the offline one', async () => {
    api.update.mockReturnValueOnce(offline()).mockReturnValueOnce(of(pattern));
    await sync.save('p1', { name: 'offline' });
    await sync.save('p1', { name: 'online' });
    expect(await store.all()).toEqual([]);
    expect(sync.pendingCount()).toBe(0);
  });

  it('shows pending changes when the pattern is opened again', async () => {
    api.update.mockReturnValueOnce(offline());
    await sync.save('p1', progressBody);
    const reopened = await sync.withPendingChanges(pattern);
    expect(reopened.meta.progress).toEqual(progressBody.meta.progress);
    expect(await sync.withPendingChanges({ ...pattern, id: 'other' })).toEqual({
      ...pattern,
      id: 'other',
    });
  });

  it('sends waiting saves when the connection comes back', async () => {
    api.update.mockReturnValueOnce(offline());
    await sync.save('p1', progressBody);
    api.update.mockReturnValueOnce(of(pattern));
    sync.start();
    window.dispatchEvent(new Event('online'));
    await sync.replay();
    expect(api.update).toHaveBeenLastCalledWith('p1', progressBody);
    expect(await store.all()).toEqual([]);
    expect(sync.pendingCount()).toBe(0);
  });

  it('stops and keeps everything if still offline', async () => {
    await store.put({ patternId: 'a', userId: null, body: {}, savedAt: 1 });
    await store.put({ patternId: 'b', userId: null, body: {}, savedAt: 2 });
    api.update.mockReturnValue(offline());
    await sync.replay();
    expect(api.update).toHaveBeenCalledTimes(1);
    expect(await store.all()).toHaveLength(2);
  });

  it('drops a save the server will never accept, keeps one that may succeed later', async () => {
    await store.put({ patternId: 'deleted', userId: null, body: {}, savedAt: 1 });
    await store.put({ patternId: 'server-down', userId: null, body: {}, savedAt: 2 });
    api.update.mockReturnValueOnce(httpError(404)).mockReturnValueOnce(httpError(503));
    await sync.replay();
    expect((await store.all()).map((s) => s.patternId)).toEqual(['server-down']);
  });

  it("only sends the signed-in person's saves", async () => {
    rememberSessionUser({ id: 'u2', email: 'b@b.c', name: 'B', createdAt: '' });
    await store.put({ patternId: 'mine', userId: 'u2', body: {}, savedAt: 1 });
    await store.put({ patternId: 'theirs', userId: 'u1', body: {}, savedAt: 2 });
    api.update.mockReturnValue(of(pattern));
    await sync.replay();
    expect(api.update).toHaveBeenCalledTimes(1);
    expect(api.update).toHaveBeenCalledWith('mine', {});
    expect((await store.all()).map((s) => s.patternId)).toEqual(['theirs']);
  });

  it('runs one replay at a time', async () => {
    await store.put({ patternId: 'p1', userId: null, body: {}, savedAt: 1 });
    api.update.mockReturnValue(of(pattern));
    await Promise.all([sync.replay(), sync.replay()]);
    expect(api.update).toHaveBeenCalledTimes(1);
  });

  it('does not lose a newer save made while an older one was being sent', async () => {
    await store.put({ patternId: 'p1', userId: null, body: { name: 'old' }, savedAt: 1 });
    api.update.mockImplementationOnce(() => {
      void store.put({ patternId: 'p1', userId: null, body: { name: 'new' }, savedAt: 2 });
      return of(pattern);
    });
    await sync.replay();
    expect((await store.get('p1'))?.body).toEqual({ name: 'new' });
  });

  it('keeps working when the device store fails', async () => {
    jest.spyOn(store, 'get').mockRejectedValue(new Error('blocked'));
    expect(await sync.withPendingChanges(pattern)).toBe(pattern);
  });
});
