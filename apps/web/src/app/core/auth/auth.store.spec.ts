import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import type { User } from '@hobbygrid/types';

import { ApiClient } from '@app/core/api/api-client.service';
import { API_CACHE_NAME } from '@app/core/pwa/sw/sw-core';

import { AuthStore } from './auth.store';
import { sessionUser } from './session-user';
import { TokenStorageService } from './token-storage.service';

const user: User = { id: 'u1', email: 'a@b.c', name: 'Ada', createdAt: '' };

describe('AuthStore offline behaviour', () => {
  let api: { get: jest.Mock; post: jest.Mock };
  let store: AuthStore;
  const cachesBefore = (globalThis as { caches?: unknown }).caches;

  beforeEach(() => {
    localStorage.clear();
    api = { get: jest.fn(), post: jest.fn() };
    TestBed.configureTestingModule({ providers: [{ provide: ApiClient, useValue: api }] });
    store = TestBed.inject(AuthStore);
    TestBed.inject(TokenStorageService).save({ accessToken: 'a', refreshToken: 'r' });
  });

  afterEach(() => {
    (globalThis as { caches?: unknown }).caches = cachesBefore;
  });

  it('remembers who signed in', async () => {
    api.get.mockReturnValueOnce(of(user));
    await store.loadCurrentUser();
    expect(store.currentUser()).toEqual(user);
    expect(sessionUser()).toEqual(user);
  });

  it('stays signed in as the last known user when the app starts offline', async () => {
    api.get.mockReturnValueOnce(of(user));
    await store.loadCurrentUser();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: ApiClient, useValue: api }] });
    const restarted = TestBed.inject(AuthStore);
    api.get.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
    await restarted.loadCurrentUser();

    expect(restarted.isAuthenticated()).toBe(true);
    expect(restarted.currentUser()?.id).toBe('u1');
    expect(TestBed.inject(TokenStorageService).getAccessToken()).toBe('a');
  });

  it('keeps the token (but no user) when offline with nobody remembered', async () => {
    api.get.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
    await store.loadCurrentUser();
    expect(store.isAuthenticated()).toBe(false);
    expect(TestBed.inject(TokenStorageService).getAccessToken()).toBe('a');
  });

  it('still signs out when the server rejects the session', async () => {
    api.get.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 401 })));
    await store.loadCurrentUser();
    expect(store.isAuthenticated()).toBe(false);
    expect(TestBed.inject(TokenStorageService).getAccessToken()).toBeNull();
  });

  it('forgets the user and deletes offline copies of their patterns on sign-out', async () => {
    const remove = jest.fn().mockResolvedValue(true);
    (globalThis as { caches?: unknown }).caches = { delete: remove };
    api.get.mockReturnValueOnce(of(user));
    await store.loadCurrentUser();

    store.logout();
    expect(sessionUser()).toBeNull();
    expect(remove).toHaveBeenCalledWith(API_CACHE_NAME);
  });
});
